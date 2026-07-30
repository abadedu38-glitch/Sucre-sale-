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
} from "react-native";
import { useInventory } from "../context/InventoryContext";
import { useAuth } from "../context/AuthContext";
import { getSupportedUnits } from "../utils/unitConverter";
import { processInventoryExcel, parseCleanNumber } from "../utils/excelImporter";
import AppModal from "../components/AppModal";

export default function InventoryScreen() {
  const { inventory, addIngredient, updateIngredient, deleteIngredient } =
    useInventory();
  const { role } = useAuth();
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmDeleteIng, setConfirmDeleteIng] = useState(false);
  const fileInputRef = useRef(null);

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

    try {
      await processInventoryExcel(
        file,
        inventory,
        addIngredient,
        updateIngredient
      );
    } catch (err) {
      console.error("Error al subir archivo Excel:", err);
    } finally {
      if (e.target) {
        e.target.value = "";
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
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

  const handleSave = () => {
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

    if (editingId) {
      updateIngredient(editingId, payload);
    } else {
      addIngredient(payload);
    }

    setModalVisible(false);
  };

  const renderItem = ({ item }) => {
    const isLowStock = item.currentStock <= (item.minStock || 0);

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => handleOpenModal(item)}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.itemName}>{item.name}</Text>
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
          {role === 'super_admin' && (
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Costo ({item.unit})</Text>
              <Text style={styles.statValue}>
                ${(item.unitCost || 0).toFixed(2)}
              </Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerActionBar}>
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
        <TouchableOpacity
          style={styles.newBtn}
          onPress={() => handleOpenModal()}
        >
          <Text style={styles.newBtnText}>+ Nuevo Insumo</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={inventory}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
      />

{role !== 'bodega' && (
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
              {editingId ? "Editar Ingrediente" : "Nuevo Ingrediente"}
            </Text>
            <ScrollView
              style={styles.modalScroll}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.label}>Nombre del Insumo</Text>
              <TextInput
                style={styles.input}
                value={formData.name}
                onChangeText={(text) =>
                  setFormData({ ...formData, name: text })
                }
                placeholder="Ej. Harina de Trigo"
              />

              <Text style={styles.label}>Categoría</Text>
              <TextInput
                style={styles.input}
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
                    keyboardType="numeric"
                    value={formData.minStock}
                    onChangeText={(text) =>
                      setFormData({ ...formData, minStock: text })
                    }
                  />
                </View>
              </View>

              <View style={styles.row}>
                {role === 'super_admin' && (
                  <View style={styles.flex1}>
                    <Text style={styles.label}>Costo Unitario ($)</Text>
                    <TextInput
                      style={styles.input}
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
                  <TextInput
                    style={styles.input}
                    value={formData.supplier}
                    onChangeText={(text) =>
                      setFormData({ ...formData, supplier: text })
                    }
                    placeholder="Opcional"
                  />
                </View>
              </View>

              <View style={styles.row}>
                <View style={styles.flex1}>
                  <Text style={styles.label}>Peso por Unidad / Pieza (g)</Text>
                  <TextInput
                    style={styles.input}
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
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              {editingId && (role === 'admin' || role === 'super_admin') && (
                <TouchableOpacity
                  style={[styles.cancelBtn, { backgroundColor: "#fef2f2" }]}
                  onPress={() => setConfirmDeleteIng(true)}
                >
                  <Text style={{ color: "#dc2626", fontWeight: "bold", fontSize: 14 }}>Eliminar</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
                <Text style={styles.saveBtnText}>Guardar</Text>
              </TouchableOpacity>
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
});
