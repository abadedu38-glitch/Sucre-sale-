import React, { useState, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { useInventory } from "../context/InventoryContext";
import { useAuth } from "../context/AuthContext";
import { getSupportedUnits } from "../utils/unitConverter";
import { processInventoryExcel, parseCleanNumber } from "../utils/excelImporter";
import AppModal from "../components/AppModal";
import { db } from "../lib/firebase";
import { writeBatch, doc } from "firebase/firestore";
import { getXLSX } from "../utils/excelImporter";
import { SlidersHorizontal, RotateCcw } from "lucide-react";
import ManageIngredientsScreen from "./ManageIngredientsScreen";
import { normalizeText } from "../utils/shoppingListParser";


export default function InventoryScreen() {
  const { inventory, addIngredient, updateIngredient, deleteIngredient, resetSystemData } =
    useInventory();
  const { role, user } = useAuth();
  const userRole = (role || "").toLowerCase();
  const isBodega = userRole === "bodega";
  const isAdmin = userRole === "admin" || userRole === "super_admin";
  const isSuperAdmin = userRole === "super_admin";
  const isEduardo = (user?.email || "").toLowerCase().trim() === "abadedu38@gmail.com";

  const [showManageIngredients, setShowManageIngredients] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetInputText, setResetInputText] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmDeleteIng, setConfirmDeleteIng] = useState(false);
  const fileInputRef = useRef(null);

  const POPULAR_SUPPLIERS = [
    "MERCADO",
    "SUPERMAXI",
    "ITALDELI",
    "TUTI",
    "CUATRERO",
    "SANTA MARIA",
    "LA ESPAÑOLA",
    "DISTRIBUIDORA",
  ];

  const existingSuppliers = useMemo(() => {
    const set = new Set((inventory || []).map((i) => (i.supplier || "").trim().toUpperCase()).filter(Boolean));
    return Array.from(set).sort();
  }, [inventory]);

  const allSupplierSuggestions = useMemo(() => {
    const set = new Set([...existingSuppliers, ...POPULAR_SUPPLIERS]);
    return Array.from(set).sort();
  }, [existingSuppliers]);

  // Modal de feedback
  const [feedbackModal, setFeedbackModal] = useState({
    visible: false,
    title: "",
    message: "",
    type: "info",
    confirmText: "Aceptar",
    cancelText: null,
    onConfirm: null,
    onCancel: null,
  });

  const closeModal = () =>
    setFeedbackModal((prev) => ({ ...prev, visible: false }));

  const showAlert = (title, message, type = "info") => {
    setFeedbackModal({
      visible: true,
      title,
      message,
      type,
      confirmText: "Aceptar",
      onConfirm: closeModal,
    });
  };

  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setFeedbackModal({
      visible: true,
      title: "Importando...",
      message: "Procesando archivo Excel, por favor espere.",
      type: "info",
      confirmText: "Cargando...",
      onConfirm: () => {}
    });

    try {
      const xlsxLib = await getXLSX();
      const data = await file.arrayBuffer();
      const workbook = xlsxLib.read(data, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const rows = xlsxLib.utils.sheet_to_json(worksheet, { defval: "" });

      if (rows.length === 0) {
        throw new Error("El archivo está vacío");
      }

      let count = 0;
      let batch = writeBatch(db);
      let batchSize = 0;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        
        const getVal = (keys) => {
          const foundKey = Object.keys(row).find(k => keys.some(search => k.toLowerCase().includes(search)));
          return foundKey ? String(row[foundKey]).trim() : "";
        };

        const proveedor = getVal(["proveedor", "supplier"]);
        const producto = getVal(["producto", "nombre", "item", "insumo"]);
        const unidad = getVal(["unidad", "unit", "um", "medida"]) || "kg";
        const stockMin = parseCleanNumber(getVal(["stock min", "minimo", "mínimo"])) || 10;
        const stockMax = parseCleanNumber(getVal(["stock max", "maximo", "máximo"])) || 50;

        if (!producto || !proveedor) {
            // Ignore completely empty lines, but if partially empty we could throw
            if (Object.values(row).some(v => String(v).trim())) {
                throw new Error(`Fila ${i + 2}: Falta Proveedor o Producto.`);
            }
            continue;
        }

        const existing = inventory.find(ing => 
          ing.name.toLowerCase() === producto.toLowerCase() && 
          (ing.supplier || "").toLowerCase() === proveedor.toLowerCase()
        );

        let docRef;
        let docData = {};

        if (existing) {
          docRef = doc(db, "inventory", existing.id);
          docData = {
            unit: unidad,
            minStock: stockMin,
            maxStock: stockMax,
            supplier: proveedor,
          };
        } else {
          const newId = `ing_${Date.now()}_${Math.random().toString(36).substring(2,6)}`;
          docRef = doc(db, "inventory", newId);
          docData = {
            id: newId,
            name: producto,
            category: "General",
            supplier: proveedor,
            unit: unidad,
            currentStock: 0,
            unitCost: 0,
            minStock: stockMin,
            maxStock: stockMax,
            status: "active",
            createdAt: new Date().toISOString()
          };
        }

        batch.set(docRef, docData, { merge: true });

        count++;
        batchSize++;

        if (batchSize === 400) {
          await batch.commit();
          batch = writeBatch(db);
          batchSize = 0;
        }
      }

      if (batchSize > 0) {
        await batch.commit();
      }

      showAlert("Importación Exitosa", `✅ ${count} productos importados correctamente.`);
      
    } catch (err) {
      console.error("Error al subir archivo Excel:", err);
      showAlert("Error de Importación", err.message);
    } finally {
      if (e.target) e.target.value = "";
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const [formData, setFormData] = useState({
    name: "",
    category: "",
    unit: "kg",
    currentStock: "0",
    minStock: "0",
    unitCost: "0",
    supplier: "",
    pieceWeight: "",
    purchasePackageSize: "",
  });

  // Obtenemos las unidades dinámicamente del conversor
  const supportedUnits = useMemo(() => getSupportedUnits(), []);

  const handleOpenModal = (ingredient = null) => {
    if (ingredient) {
      setEditingId(ingredient.id);
      setFormData({
        name: ingredient.name,
        category: ingredient.category,
        unit: ingredient.unit,
        currentStock: String(ingredient.currentStock),
        minStock: String(ingredient.minStock || 0),
        unitCost: String(ingredient.unitCost || 0),
        supplier: ingredient.supplier || "",
        pieceWeight: ingredient.pieceWeight ? String(ingredient.pieceWeight) : "",
        purchasePackageSize: ingredient.purchasePackageSize ? String(ingredient.purchasePackageSize) : "",
      });
    } else {
      setEditingId(null);
      setFormData({
        name: "",
        category: "",
        unit: "kg",
        currentStock: "0",
        minStock: "0",
        unitCost: "0",
        supplier: "",
        pieceWeight: "",
        purchasePackageSize: "",
      });
    }
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!formData.name.trim() || !formData.category.trim()) {
      showAlert("Error", "Nombre y categoría son obligatorios", "warning");
      return;
    }

    const currentStock = parseCleanNumber(formData.currentStock);
    const minStock = parseCleanNumber(formData.minStock);
    const unitCost = parseCleanNumber(formData.unitCost);
    const pieceWeight = formData.pieceWeight.trim() ? parseCleanNumber(formData.pieceWeight) : undefined;
    const purchasePackageSize = formData.purchasePackageSize.trim() ? parseCleanNumber(formData.purchasePackageSize) : undefined;

    if (isNaN(currentStock) || isNaN(minStock) || isNaN(unitCost) || (pieceWeight !== undefined && isNaN(pieceWeight)) || (purchasePackageSize !== undefined && isNaN(purchasePackageSize))) {
      showAlert("Error", "Las cantidades y factores deben ser numéricos", "warning");
      return;
    }

    const payload = {
      name: formData.name,
      category: formData.category,
      unit: formData.unit,
      currentStock,
      minStock,
      unitCost,
      supplier: formData.supplier,
      pieceWeight: pieceWeight && pieceWeight > 0 ? pieceWeight : undefined,
      purchasePackageSize: purchasePackageSize && purchasePackageSize > 0 ? purchasePackageSize : undefined,
    };

    try {
      if (editingId) {
        await updateIngredient(editingId, payload);
        showAlert("¡Actualizado!", "El insumo se ha actualizado correctamente.", "success");
      } else {
        // Validación preventiva de duplicados por nombre y proveedor
        const normName = normalizeText(payload.name);
        const normSupplier = normalizeText(payload.supplier);
        const existingMatch = inventory.find(
          (i) =>
            i.status !== "deleted" &&
            normalizeText(i.name) === normName &&
            normalizeText(i.supplier) === normSupplier
        );

        if (existingMatch) {
          showAlert(
            "Insumo ya existe",
            `Ya existe un insumo registrado con este nombre y proveedor:\n"${existingMatch.name}" (${existingMatch.supplier || "Sin proveedor"}) — ID: ${existingMatch.id}.\nPor favor edita el insumo existente en lugar de registrar un duplicado.`,
            "warning"
          );
          return;
        }

        await addIngredient(payload);
        showAlert("¡Guardado!", "El insumo se ha guardado correctamente.", "success");
      }
      setModalVisible(false);
    } catch (e) {
      showAlert("Error", "Hubo un problema al guardar el insumo.", "danger");
    }
  };

  const renderItem = ({ item }) => {
    const isLowStock = item.currentStock <= (item.minStock || 0);

    return (
      <View
        style={styles.card}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.itemName}>{item.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View
              style={[
                styles.statusBadge,
                isLowStock ? styles.statusLow : styles.statusOk,
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  isLowStock ? styles.statusTextLow : styles.statusTextOk,
                ]}
              >
                {isLowStock ? "Bajo Stock" : "Normal"}
              </Text>
            </View>
            <TouchableOpacity 
              style={{ backgroundColor: '#f1f5f9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: '#cbd5e1' }}
              onPress={() => handleOpenModal(item)}
            >
              <Text style={{ color: '#0038A8', fontWeight: 'bold', fontSize: 12 }}>Editar</Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.itemCategory}>
          {item.category} {item.supplier ? `• Proveedor: ${item.supplier}` : ""} {item.pieceWeight ? `• Peso/Pieza: ${item.pieceWeight}g` : ""}
        </Text>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Stock Actual</Text>
            <Text style={styles.statValue}>
              {item.currentStock} {item.unit}
            </Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Stock Mínimo</Text>
            <Text style={styles.statValue}>
              {item.minStock || 0} {item.unit}
            </Text>
          </View>
          {isSuperAdmin && (
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Costo ({item.unit})</Text>
              <Text style={styles.statValue}>
                ${(item.unitCost || 0).toFixed(2)}
              </Text>
            </View>
          )}
        </View>
      </View>
    );
  };

  if (showManageIngredients && isEduardo) {
    return <ManageIngredientsScreen onBack={() => setShowManageIngredients(false)} />;
  }

  return (
    <View style={styles.container}>
      {!isBodega && (
        <View style={styles.headerActionBar}>
          {isEduardo && (
            <TouchableOpacity
              style={styles.discreteAdminIconBtn}
              onPress={() => setShowManageIngredients(true)}
              title="Administrar Insumos (Auditoría)"
              accessibilityLabel="Administrar Insumos"
            >
              <SlidersHorizontal size={18} color="#0038A8" />
            </TouchableOpacity>
          )}
          {isEduardo && (
            <TouchableOpacity
              style={styles.discreteResetIconBtn}
              onPress={() => {
                setResetInputText("");
                setShowResetModal(true);
              }}
              title="Restablecer Datos del Sistema (Super Admin)"
              accessibilityLabel="Restablecer Datos del Sistema"
            >
              <RotateCcw size={18} color="#dc2626" />
            </TouchableOpacity>
          )}
          {isAdmin && (
            <label
              style={{
                flex: 1,
                minWidth: 200,
                backgroundColor: "#1e293b",
                paddingTop: 12,
                paddingBottom: 12,
                paddingLeft: 16,
                paddingRight: 16,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                display: "flex",
                userSelect: "none",
              }}
            >
              <span style={{ color: "#ffffff", fontWeight: "bold", fontSize: 13, textAlign: "center" }}>
                📥 Importar Excel / Lista Proveedores
              </span>
              <input
                type="file"
                ref={fileInputRef}
                accept=".xlsx, .xls, .csv"
                style={{ display: "none" }}
                onChange={handleExcelUpload}
              />
            </label>
          )}
          <TouchableOpacity
            style={styles.newBtn}
            onPress={() => handleOpenModal()}
          >
            <Text style={styles.newBtnText}>+ Nuevo Insumo</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={inventory}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
      />

      {!isBodega && (
        <TouchableOpacity style={styles.fab} onPress={() => handleOpenModal()}>
          <Text style={styles.fabIcon}>+</Text>
        </TouchableOpacity>
      )}

      <Modal visible={modalVisible} animationType="slide" transparent={true}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {isBodega ? "Detalle del Insumo (Solo Lectura)" : editingId ? "Editar Ingrediente" : "Nuevo Ingrediente"}
            </Text>
            <ScrollView
              style={styles.modalScroll}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.label}>Nombre del Insumo</Text>
              <TextInput
                style={styles.input}
                editable={!isBodega}
                value={formData.name}
                onChangeText={(text) =>
                  setFormData({ ...formData, name: text })
                }
                placeholder="Ej. Harina de Trigo"
              />

              <Text style={styles.label}>Categoría</Text>
              <TextInput
                style={styles.input}
                editable={!isBodega}
                value={formData.category}
                onChangeText={(text) =>
                  setFormData({ ...formData, category: text })
                }
                placeholder="Ej. Secos, Lácteos, Carnes"
              />

              <Text style={styles.label}>Unidad de Medida</Text>
              <View style={styles.unitsContainer}>
                {Object.values(supportedUnits)
                  .flat()
                  .map((u) => (
                    <TouchableOpacity
                      key={u.key}
                      disabled={isBodega}
                      style={[
                        styles.unitChip,
                        formData.unit === u.key && styles.unitChipSelected,
                      ]}
                      onPress={() => setFormData({ ...formData, unit: u.key })}
                    >
                      <Text
                        style={[
                          styles.unitChipText,
                          formData.unit === u.key &&
                            styles.unitChipTextSelected,
                        ]}
                      >
                        {u.key} ({u.name})
                      </Text>
                    </TouchableOpacity>
                  ))}
              </View>

              <View style={styles.row}>
                <View style={styles.flex1}>
                  <Text style={styles.label}>Stock Actual</Text>
                  <TextInput
                    style={styles.input}
                    editable={!isBodega}
                    keyboardType="numeric"
                    value={formData.currentStock}
                    onChangeText={(text) =>
                      setFormData({ ...formData, currentStock: text })
                    }
                  />
                </View>
                <View style={styles.spacer} />
                <View style={styles.flex1}>
                  <Text style={styles.label}>Stock Mínimo</Text>
                  <TextInput
                    style={styles.input}
                    editable={!isBodega}
                    keyboardType="numeric"
                    value={formData.minStock}
                    onChangeText={(text) =>
                      setFormData({ ...formData, minStock: text })
                    }
                  />
                </View>
              </View>

              <View style={styles.row}>
                {isSuperAdmin && (
                  <View style={styles.flex1}>
                    <Text style={styles.label}>Costo Unitario ($)</Text>
                    <TextInput
                      style={styles.input}
                      editable={!isBodega}
                      keyboardType="numeric"
                      value={formData.unitCost}
                      onChangeText={(text) =>
                        setFormData({ ...formData, unitCost: text })
                      }
                    />
                  </View>
                )}
                <View style={styles.spacer} />
                <View style={styles.flex1}>
                  <Text style={styles.label}>Proveedor</Text>
                  {Platform.OS === "web" ? (
                    <>
                      <input
                        list="suppliers-list"
                        style={{
                          backgroundColor: "#f8fafc",
                          borderWidth: 1,
                          borderColor: "#cbd5e1",
                          borderRadius: 8,
                          padding: "10px 14px",
                          fontSize: 15,
                          color: "#1e293b",
                          width: "100%",
                          outline: "none"
                        }}
                        value={formData.supplier}
                        onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                        placeholder="Escribe o selecciona..."
                        disabled={isBodega}
                      />
                      <datalist id="suppliers-list">
                        {allSupplierSuggestions.map((sup) => (
                          <option key={sup} value={sup} />
                        ))}
                      </datalist>
                    </>
                  ) : (
                    <TextInput
                      style={styles.input}
                      editable={!isBodega}
                      value={formData.supplier}
                      onChangeText={(text) =>
                        setFormData({ ...formData, supplier: text })
                      }
                      placeholder="Escribe o selecciona..."
                    />
                  )}
                </View>
              </View>

              <View style={styles.row}>
                <View style={styles.flex1}>
                  <Text style={styles.label}>Peso por Unidad / Pieza (g)</Text>
                  <TextInput
                    style={styles.input}
                    editable={!isBodega}
                    keyboardType="numeric"
                    value={formData.pieceWeight}
                    onChangeText={(text) =>
                      setFormData({ ...formData, pieceWeight: text })
                    }
                    placeholder="Opcional (ej: 50 para 50g/unidad)"
                  />
                </View>
                <View style={[styles.flex1, { marginLeft: 12 }]}>
                  <Text style={styles.label}>Unidades por Empaque/Cubeta</Text>
                  <TextInput
                    style={styles.input}
                    editable={!isBodega}
                    keyboardType="numeric"
                    value={formData.purchasePackageSize}
                    onChangeText={(text) =>
                      setFormData({ ...formData, purchasePackageSize: text })
                    }
                    placeholder="Opcional (ej: 30 u/cubeta)"
                  />
                </View>
              </View>
            </ScrollView>

            <View style={styles.modalActions}>
              {isBodega ? (
                <TouchableOpacity
                  style={[styles.cancelBtn, { backgroundColor: '#0038A8' }]}
                  onPress={() => setModalVisible(false)}
                >
                  <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 14 }}>Cerrar</Text>
                </TouchableOpacity>
              ) : (
                <>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setModalVisible(false)}
                  >
                    <Text style={styles.cancelBtnText}>Cancelar</Text>
                  </TouchableOpacity>
                  {editingId && isAdmin && (
                    <TouchableOpacity
                      style={[styles.cancelBtn, { backgroundColor: "#fef2f2" }]}
                      onPress={() => setConfirmDeleteIng(true)}
                    >
                      <Text style={{ color: "#dc2626", fontWeight: "bold", fontSize: 14 }}>Eliminar</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity 
                    style={styles.saveBtn} 
                    onPress={handleSave}
                  >
                    <Text style={styles.saveBtnText}>Guardar</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL: CONFIRMAR ELIMINAR INSUMO */}
      <Modal visible={confirmDeleteIng} animationType="fade" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxWidth: 400 }]}>
            <Text style={[styles.modalTitle, { color: "#dc2626", marginBottom: 12 }]}>Eliminar Insumo</Text>
            <Text style={{ fontSize: 14, color: "#475569", marginBottom: 20 }}>
              ¿Está seguro de eliminar este insumo del inventario? Esta acción no se puede deshacer.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setConfirmDeleteIng(false)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: "#dc2626" }]}
                onPress={() => {
                  if (editingId) {
                    deleteIngredient(editingId);
                    setConfirmDeleteIng(false);
                    setModalVisible(false);
                  }
                }}
              >
                <Text style={styles.saveBtnText}>Eliminar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <AppModal
        visible={feedbackModal.visible}
        title={feedbackModal.title}
        message={feedbackModal.message}
        type={feedbackModal.type}
        confirmText={feedbackModal.confirmText}
        cancelText={feedbackModal.cancelText}
        onConfirm={feedbackModal.onConfirm || closeModal}
        onCancel={feedbackModal.onCancel || closeModal}
      />

      {/* Modal de Confirmación Reforzada para Restablecer Base de Datos */}
      <Modal
        visible={showResetModal && isEduardo}
        transparent={true}
        animationType="fade"
        onRequestClose={() => {
          if (!isResetting) {
            setShowResetModal(false);
            setResetInputText("");
          }
        }}
      >
        <View style={styles.resetModalOverlay}>
          <View style={styles.resetModalContainer}>
            <View style={styles.resetModalHeader}>
              <View style={styles.resetWarningIconCircle}>
                <RotateCcw size={22} color="#dc2626" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.resetModalTitle}>Restablecer Base de Datos</Text>
                <Text style={styles.resetModalSubtitle}>Operación Crítica del Sistema</Text>
              </View>
            </View>

            <View style={styles.resetModalNoticeBox}>
              <Text style={styles.resetNoticeTitle}>⚠️ CONSECUENCIAS IRREVERSIBLES:</Text>
              <Text style={styles.resetNoticeItem}>• Se eliminarán todas las compras, pedidos, recepciones y novedades de inventario.</Text>
              <Text style={styles.resetNoticeItem}>• Se eliminarán todos los lotes de producción y recetas procesadas.</Text>
              <Text style={styles.resetNoticeItem}>• Se eliminará todo el historial de ventas y registros de caja.</Text>
              <Text style={styles.resetNoticeItem}>• Se eliminará todo el kardex y la trazabilidad histórica de movimientos.</Text>
              <Text style={styles.resetNoticeItem}>• Se restablecerá el stock actual (currentStock = 0) de todos los insumos.</Text>
              <Text style={styles.resetNoticeFooter}>Los catálogos de insumos y recetas se conservan, pero sus existencias volverán a cero.</Text>
            </View>

            <View style={styles.resetInputSection}>
              <Text style={styles.resetInputLabel}>
                Para continuar, escribe manualmente la palabra <Text style={{ fontWeight: "bold", color: "#dc2626" }}>RESETEAR</Text> exactamente en mayúsculas:
              </Text>
              <TextInput
                style={styles.resetTextInput}
                placeholder="Escribe RESETEAR para habilitar"
                placeholderTextColor="#94a3b8"
                value={resetInputText}
                onChangeText={setResetInputText}
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!isResetting}
              />
            </View>

            <View style={styles.resetModalActions}>
              <TouchableOpacity
                style={styles.resetCancelBtn}
                onPress={() => {
                  setShowResetModal(false);
                  setResetInputText("");
                }}
                disabled={isResetting}
              >
                <Text style={styles.resetCancelBtnText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.resetConfirmBtn,
                  resetInputText.trim() !== "RESETEAR" || isResetting ? styles.resetConfirmBtnDisabled : null,
                ]}
                disabled={resetInputText.trim() !== "RESETEAR" || isResetting}
                onPress={async () => {
                  if (resetInputText.trim() !== "RESETEAR") return;
                  setIsResetting(true);
                  try {
                    const res = await resetSystemData();
                    if (res && res.success) {
                      setShowResetModal(false);
                      setResetInputText("");
                      showAlert("Restablecimiento Exitoso", "La base de datos fue restablecida correctamente.", "success");
                    } else {
                      showAlert("Error", res?.error || "Error al restablecer la base de datos.", "danger");
                    }
                  } catch (err) {
                    showAlert("Error", err.message || "Error al restablecer la base de datos.", "danger");
                  } finally {
                    setIsResetting(false);
                  }
                }}
              >
                {isResetting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.resetConfirmBtnText}>Confirmar Restablecimiento</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  headerActionBar: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
    flexWrap: "wrap",
    alignItems: "center",
  },
  discreteAdminIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  discreteResetIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  importBtn: {
    flex: 1,
    minWidth: 200,
    backgroundColor: "#1e293b",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  importBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  newBtn: {
    backgroundColor: "#0038A8",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  newBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  listContainer: { padding: 16, paddingBottom: 100 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  itemName: { fontSize: 16, fontWeight: "bold", color: "#1f2937", flex: 1 },
  itemCategory: { fontSize: 13, color: "#6b7280", marginBottom: 12 },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginLeft: 8,
  },
  statusOk: { backgroundColor: "#d1fae5" },
  statusLow: { backgroundColor: "#fee2e2" },
  statusText: { fontSize: 11, fontWeight: "bold" },
  statusTextOk: { color: "#0038A8" },
  statusTextLow: { color: "#dc2626" },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#f8fafc",
    paddingTop: 12,
  },
  statBox: { alignItems: "center", flex: 1 },
  statLabel: { fontSize: 11, color: "#9ca3af", marginBottom: 2 },
  statValue: { fontSize: 13, fontWeight: "600", color: "#374151" },
  fab: {
    position: "absolute",
    bottom: 20,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#0038A8",
    justifyContent: "center",
    alignItems: "center",
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  fabIcon: { fontSize: 32, color: "#fff", lineHeight: 36, marginTop: -2 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: "85%",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#1f2937",
    marginBottom: 20,
    textAlign: "center",
  },
  modalScroll: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: "600", color: "#4b5563", marginBottom: 8 },
  input: {
    backgroundColor: "#f9fafb",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: "#1f2937",
    marginBottom: 16,
  },
  row: { flexDirection: "row" },
  flex1: { flex: 1 },
  spacer: { width: 12 },
  unitsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  unitChip: {
    backgroundColor: "#f8fafc",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  unitChipSelected: { backgroundColor: "#e6f0ff", borderColor: "#0038A8" },
  unitChipText: { fontSize: 12, color: "#4b5563" },
  unitChipTextSelected: { color: "#0038A8", fontWeight: "bold" },
  modalActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingTop: 8,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  cancelBtnText: { color: "#4b5563", fontWeight: "bold", fontSize: 14 },
  saveBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#0038A8",
    alignItems: "center",
  },
  saveBtnText: { color: "#fff", fontWeight: "bold", fontSize: 14 },
  resetModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.75)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  resetModalContainer: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    width: "100%",
    maxWidth: 520,
    padding: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  resetModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  resetWarningIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#fee2e2",
    alignItems: "center",
    justifyContent: "center",
  },
  resetModalTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#991b1b",
  },
  resetModalSubtitle: {
    fontSize: 12,
    color: "#64748b",
  },
  resetModalNoticeBox: {
    backgroundColor: "#fff1f2",
    borderColor: "#fecdd3",
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
  },
  resetNoticeTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#be123c",
    marginBottom: 8,
  },
  resetNoticeItem: {
    fontSize: 12,
    color: "#881337",
    lineHeight: 18,
    marginBottom: 4,
  },
  resetNoticeFooter: {
    fontSize: 12,
    fontWeight: "600",
    color: "#9f1239",
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#fecdd3",
    paddingTop: 6,
  },
  resetInputSection: {
    marginBottom: 20,
  },
  resetInputLabel: {
    fontSize: 13,
    color: "#334155",
    marginBottom: 8,
    lineHeight: 18,
  },
  resetTextInput: {
    borderWidth: 1.5,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "bold",
    color: "#0f172a",
    backgroundColor: "#f8fafc",
  },
  resetModalActions: {
    flexDirection: "row",
    gap: 12,
    justifyContent: "flex-end",
  },
  resetCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  resetCancelBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#475569",
  },
  resetConfirmBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: "#dc2626",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  resetConfirmBtnDisabled: {
    backgroundColor: "#fca5a5",
    cursor: "not-allowed",
    opacity: 0.6,
  },
  resetConfirmBtnText: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#ffffff",
  },
});
