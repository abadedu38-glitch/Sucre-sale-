import React, { useState } from "react";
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
import AppModal from "../components/AppModal";
import {
  canUserChooseOrderArea,
  getInitialSelectableArea,
  normalizeOperationalArea,
  resolveExplicitUserArea,
} from "../utils/roleUtils";

export default function SalesScreen({ selectedArea = null } = {}) {
  const { role, user, usersList } = useAuth();
  const currentUserData = React.useMemo(() => {
    const emailLower = (user?.email || "").toLowerCase().trim();
    return (usersList || []).find((u) => (u?.email || "").toLowerCase().trim() === emailLower) || null;
  }, [usersList, user?.email]);
  const {
    recipes,
    sales,
    salesHistory = sales,
    addSale,
    cancelSale,
    getDeductedIngredientsForSale,
    clearSalesHistory,
    addPurchaseOrder,
  } = useInventory();

  // Pestaña activa: "new" (Nueva Jornada) o "history" (Historial de Ventas)
  const [activeTab, setActiveTab] = useState("new");

  // Elementos de la venta actual (Jornada)
  const [currentSale, setCurrentSale] = useState([]);

  // Modal para agregar un plato a la venta
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedRecipeId, setSelectedRecipeId] = useState("");
  const [sellQty, setSellQty] = useState("");

  // Estado para acordeón de auditoría en historial
  const [expandedSaleId, setExpandedSaleId] = useState(null);

  // Modal de feedback de la aplicación
  const [feedbackModal, setFeedbackModal] = useState({
    visible: false,
    title: "",
    message: "",
    type: "info",
    confirmText: "Aceptar",
    cancelText: null,
    onConfirm: null,
    onCancel: null,
    missingIngredients: null,
    actionText: null,
    onAction: null,
  });

  const [areaPrompt, setAreaPrompt] = useState({
    visible: false,
    missingIngredients: [],
    selectedOrderArea: "",
    error: "",
  });
  const [isSubmittingPurchase, setIsSubmittingPurchase] = useState(false);
  const purchaseLockRef = React.useRef(false);
  const purchaseAttemptIdRef = React.useRef(null);

  const closeModal = () =>
    setFeedbackModal((prev) => ({ ...prev, visible: false }));

  if ((role || "").toLowerCase() === "bodega") {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 20, backgroundColor: "#f8fafc" }}>
        <Text style={{ fontSize: 18, fontWeight: "bold", color: "#dc2626", marginBottom: 8, textAlign: "center" }}>
          Acceso Denegado
        </Text>
        <Text style={{ fontSize: 14, color: "#475569", textAlign: "center" }}>
          El usuario de Bodega no tiene acceso al módulo de Ventas.
        </Text>
      </View>
    );
  }

  const handleAddSaleItem = () => {
    if (
      !selectedRecipeId ||
      !sellQty ||
      isNaN(sellQty) ||
      Number(sellQty) <= 0
    ) {
      setFeedbackModal({
        visible: true,
        title: "Datos Inválidos",
        message: "Seleccione un plato y una cantidad válida mayor a 0.",
        type: "warning",
        confirmText: "Entendido",
        onConfirm: closeModal,
      });
      return;
    }

    const recipe = recipes.find((r) => r.id === selectedRecipeId);
    if (!recipe) return;

    const existingIndex = currentSale.findIndex(
      (item) => item.recipeId === selectedRecipeId
    );

    if (existingIndex >= 0) {
      const updatedSale = [...currentSale];
      updatedSale[existingIndex].quantity += Number(sellQty);
      setCurrentSale(updatedSale);
    } else {
      setCurrentSale([
        ...currentSale,
        {
          recipeId: selectedRecipeId,
          name: recipe.name,
          quantity: Number(sellQty),
        },
      ]);
    }

    setModalVisible(false);
    setSelectedRecipeId("");
    setSellQty("");
  };

  const handleRemoveSaleItem = (recipeId) => {
    setCurrentSale(currentSale.filter((item) => item.recipeId !== recipeId));
  };

  const handleConfirmSale = () => {
    if (currentSale.length === 0) {
      setFeedbackModal({
        visible: true,
        title: "Venta Vacía",
        message: "Agregue al menos un plato a la jornada.",
        type: "warning",
        confirmText: "Entendido",
        onConfirm: closeModal,
      });
      return;
    }

    const res = addSale(currentSale);

    const deductedCount = res.deductedIngredients
      ? res.deductedIngredients.length
      : 0;
    const saleIdStr = res.saleId || "ID Registrado";

    if (res.missingIngredients && res.missingIngredients.length > 0) {
      setFeedbackModal({
        visible: true,
        title: `Jornada Registrada con Alertas [${saleIdStr}]`,
        message: `La venta fue procesada exitosamente (${deductedCount} insumos descontados). Sin embargo, algunos insumos superaron el stock disponible y quedaron en negativo.`,
        type: "warning",
        missingIngredients: res.missingIngredients,
        confirmText: "Entendido",
        actionText: "Generar Lista de Compras",
        onAction: () => {
          closeModal();
          handleAddToPurchases(res.missingIngredients);
        },
        onConfirm: closeModal,
      });
      setCurrentSale([]);
    } else {
      setFeedbackModal({
        visible: true,
        title: "Jornada Registrada Exitosamente",
        message: `Venta ${saleIdStr} procesada correctamente. Se descontaron ${deductedCount} insumos del inventario con auditoría atómica.`,
        type: "success",
        confirmText: "Aceptar",
        onConfirm: closeModal,
      });
      setCurrentSale([]);
    }
  };

  const submitMissingToPurchases = async (missingIngredients, targetArea) => {
    if (purchaseLockRef.current || isSubmittingPurchase) return;
    const normalizedArea = normalizeOperationalArea(targetArea);
    if (!normalizedArea) {
      setAreaPrompt((prev) => ({
        ...prev,
        error: "Seleccione explícitamente Cocina o Barra antes de enviar a Compras.",
      }));
      return;
    }
    if (!Array.isArray(missingIngredients) || missingIngredients.length === 0) return;

    if (!purchaseAttemptIdRef.current) {
      purchaseAttemptIdRef.current = `sales_missing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }

    purchaseLockRef.current = true;
    setIsSubmittingPurchase(true);
    setAreaPrompt((prev) => ({ ...prev, error: "" }));

    try {
      const items = missingIngredients.map((ing) => ({
        ingredientId: ing.ingredientId,
        name: ing.ingredientName || ing.name,
        orderedQty: Number(Math.max(0.01, (ing.missingAmount || 1) * 1.5).toFixed(2)),
        unit: ing.currentStockUnit || ing.unit || "u",
        cost: 0,
        area: normalizedArea,
      }));

      await addPurchaseOrder({
        supplier: "Faltantes de Venta",
        area: normalizedArea,
        submissionId: purchaseAttemptIdRef.current,
        createdBy: user?.email || "unknown",
        createdByRole: role || "unknown",
        createdByName: currentUserData?.name || user?.displayName || user?.email || "Usuario",
        items,
      });

      purchaseAttemptIdRef.current = null;
      setAreaPrompt({ visible: false, missingIngredients: [], selectedOrderArea: "", error: "" });
      setFeedbackModal({
        visible: true,
        title: "Enviado a Compras",
        message: `Los insumos faltantes (${normalizedArea.toUpperCase()}) han sido añadidos a los Pedidos Pendientes.`,
        type: "success",
        confirmText: "Aceptar",
        onConfirm: closeModal,
      });
    } catch (err) {
      const msg =
        err?.message ||
        "No se pudo confirmar el pedido en Firestore. Los insumos faltantes se conservan para reintentar.";
      setAreaPrompt({
        visible: true,
        missingIngredients,
        selectedOrderArea: normalizedArea,
        error: msg,
      });
    } finally {
      purchaseLockRef.current = false;
      setIsSubmittingPurchase(false);
    }
  };

  const handleAddToPurchases = (missingIngredients) => {
    if (!Array.isArray(missingIngredients) || missingIngredients.length === 0) return;
    purchaseAttemptIdRef.current = `sales_missing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const explicitArea = resolveExplicitUserArea({ selectedArea, role, userData: currentUserData });
    const canChoose = canUserChooseOrderArea({ role, userData: currentUserData });

    if (explicitArea && !canChoose) {
      submitMissingToPurchases(missingIngredients, explicitArea);
      return;
    }

    setAreaPrompt({
      visible: true,
      missingIngredients,
      selectedOrderArea: getInitialSelectableArea({ selectedArea, role, userData: currentUserData }),
      error: "",
    });
  };

  const handleCancelSale = (saleId) => {
    setFeedbackModal({
      visible: true,
      title: "Anular Registro de Venta",
      message: `¿Está seguro de anular la venta ${saleId}? Esta acción devolverá automáticamente todos los insumos descontados al inventario actual.`,
      type: "warning",
      confirmText: "Sí, Anular y Revertir",
      cancelText: "Cancelar",
      onConfirm: () => {
        closeModal();
        const res = cancelSale(saleId);
        if (res.success) {
          setFeedbackModal({
            visible: true,
            title: "Venta Anulada",
            message: res.message,
            type: "success",
            confirmText: "Aceptar",
            onConfirm: closeModal,
          });
        } else {
          setFeedbackModal({
            visible: true,
            title: "Error al Anular",
            message: res.message,
            type: "danger",
            confirmText: "Aceptar",
            onConfirm: closeModal,
          });
        }
      },
      onCancel: closeModal,
    });
  };

  const handleClearHistory = () => {
    setFeedbackModal({
      visible: true,
      title: "Limpiar Registros de Prueba",
      message:
        "¿Desea eliminar todos los registros anteriores del historial de ventas para empezar con un registro limpio?",
      type: "warning",
      confirmText: "Sí, Limpiar Registros",
      cancelText: "Cancelar",
      onConfirm: async () => {
        closeModal();
        if (clearSalesHistory) {
          await clearSalesHistory();
          setFeedbackModal({
            visible: true,
            title: "Historial Limpiado",
            message: "Se han eliminado los registros de ventas de prueba.",
            type: "success",
            confirmText: "Aceptar",
            onConfirm: closeModal,
          });
        }
      },
      onCancel: closeModal,
    });
  };

  const renderCurrentSaleItem = ({ item }) => (
    <View style={styles.saleItemCard}>
      <View style={styles.saleItemInfo}>
        <Text style={styles.saleItemName}>{item.name}</Text>
        <Text style={styles.saleItemQty}>
          Cantidad vendida: {item.quantity}
        </Text>
      </View>
      <TouchableOpacity
        style={styles.removeBtn}
        onPress={() => handleRemoveSaleItem(item.recipeId)}
      >
        <Text style={styles.removeBtnText}>Eliminar</Text>
      </TouchableOpacity>
    </View>
  );

  const renderHistorySaleItem = ({ item: sale }) => {
    const isExpanded = expandedSaleId === sale.id;
    const isAnulada = sale.status === "ANULADA";
    const deductedItems = getDeductedIngredientsForSale(sale);
    const saleDishes = sale.items || sale.dishes || [];
    const formattedDate = sale.timestamp
      ? new Date(sale.timestamp).toLocaleString("es-EC", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Fecha desconocida";

    return (
      <View
        style={[
          styles.historyCard,
          isAnulada && styles.historyCardAnulada,
        ]}
      >
        <View style={styles.historyCardHeader}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={styles.historyCardTitle}>
              Venta / Jornada del {formattedDate}
            </Text>
            <Text style={styles.historyCardSubId}>
              Ref: {sale.id} • Cajero: {sale.user || "Mesero"}
            </Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              isAnulada ? styles.badgeAnulada : styles.badgeProcesada,
            ]}
          >
            <Text
              style={[
                styles.statusBadgeText,
                isAnulada ? styles.badgeTextAnulada : styles.badgeTextProcesada,
              ]}
            >
              {isAnulada ? "ANULADA" : "PROCESADA"}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <Text style={styles.sectionSubTitle}>Platos Vendidos:</Text>
        <View style={styles.dishesList}>
          {saleDishes && saleDishes.length > 0 ? (
            saleDishes.map((prod, idx) => (
              <View key={idx} style={styles.dishTag}>
                <Text style={styles.dishTagText}>
                  • {prod.quantity}x {prod.name || prod.recipeName || prod.recipe_name || "Plato"}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptySubText}>Sin detalle de platos</Text>
          )}
        </View>

        {/* Acordeón de Auditoría de Insumos */}
        <TouchableOpacity
          style={styles.accordionToggle}
          onPress={() =>
            setExpandedSaleId(isExpanded ? null : sale.id)
          }
        >
          <Text style={styles.accordionToggleText}>
            {isExpanded
              ? "▲ Ocultar Auditoría de Insumos"
              : `▼ Ver Insumos Descontados (${deductedItems.length})`}
          </Text>
        </TouchableOpacity>

        {isExpanded && (
          <View style={styles.auditContainer}>
            <Text style={styles.auditTitle}>
              Desglose Exacto de Deducciones:
            </Text>
            {deductedItems.length > 0 ? (
              deductedItems.map((ing, idx) => (
                <View key={idx} style={styles.auditRow}>
                  <Text style={styles.auditName}>• {ing.name}</Text>
                  <Text style={styles.auditAmount}>
                    -{ing.deductedAmount} {ing.unit}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptySubText}>
                No hay desglose de insumos registrado.
              </Text>
            )}
          </View>
        )}

        {/* Botón de Anulación de Transacción */}
        {!isAnulada && (
          <TouchableOpacity
            style={styles.voidBtn}
            onPress={() => handleCancelSale(sale.id)}
          >
            <Text style={styles.voidBtnText}>
              Anular Registro / Revertir Venta
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Cierre de Jornada y Auditoría</Text>
        <Text style={styles.headerSubtitle}>
          Registre las ventas diarias o inspeccione y revierta transacciones
          pasadas.
        </Text>

        {/* Pestañas / Segmented Control */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "new" && styles.tabBtnActive,
            ]}
            onPress={() => setActiveTab("new")}
          >
            <Text
              style={[
                styles.tabBtnText,
                activeTab === "new" && styles.tabBtnTextActive,
              ]}
            >
              Nueva Jornada ({currentSale.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "history" && styles.tabBtnActive,
            ]}
            onPress={() => setActiveTab("history")}
          >
            <Text
              style={[
                styles.tabBtnText,
                activeTab === "history" && styles.tabBtnTextActive,
              ]}
            >
              Historial de Ventas ({salesHistory ? salesHistory.length : 0})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeTab === "new" ? (
        <>
          <FlatList
            data={currentSale}
            keyExtractor={(item) => item.recipeId}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                No hay platos agregados a la jornada actual.
              </Text>
            }
            renderItem={renderCurrentSaleItem}
          />

          {currentSale.length > 0 && (
            <View style={styles.footer}>
              <TouchableOpacity
                style={[
                  styles.confirmBtn,
                  { backgroundColor: "#ef4444", marginBottom: 10 },
                ]}
                onPress={() => {
                  setFeedbackModal({
                    visible: true,
                    title: "Vaciar Jornada",
                    message:
                      "¿Seguro que desea vaciar todos los platos de la jornada actual?",
                    type: "warning",
                    confirmText: "Sí, Vaciar",
                    cancelText: "Cancelar",
                    onConfirm: () => {
                      setCurrentSale([]);
                      closeModal();
                    },
                    onCancel: closeModal,
                  });
                }}
              >
                <Text style={styles.confirmBtnText}>Vaciar Jornada</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmBtn}
                onPress={handleConfirmSale}
              >
                <Text style={styles.confirmBtnText}>
                  Confirmar y Descontar Inventario
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            style={styles.fab}
            onPress={() => setModalVisible(true)}
          >
            <Text style={styles.fabIcon}>+</Text>
          </TouchableOpacity>
        </>
      ) : (
        <View style={{ flex: 1 }}>
          {salesHistory && salesHistory.length > 0 && (
            <View style={styles.clearHistoryHeader}>
              <Text style={styles.clearHistoryText}>
                {salesHistory.length} registros en historial
              </Text>
              <TouchableOpacity
                style={styles.clearHistoryBtn}
                onPress={handleClearHistory}
              >
                <Text style={styles.clearHistoryBtnText}>
                  Limpiar Registros de Prueba
                </Text>
              </TouchableOpacity>
            </View>
          )}
          <FlatList
            data={salesHistory}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                No hay historial de ventas registradas.
              </Text>
            }
            renderItem={renderHistorySaleItem}
          />
        </View>
      )}

      {/* MODAL: AGREGAR PLATO VENDIDO */}
      <Modal visible={modalVisible} animationType="slide" transparent={true}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Agregar Plato Vendido</Text>

            <Text style={styles.label}>Seleccionar Plato / Receta</Text>
            <FlatList
              horizontal
              data={recipes}
              showsHorizontalScrollIndicator={false}
              keyExtractor={(i) => i.id}
              style={styles.horizontalList}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.chip,
                    selectedRecipeId === item.id && styles.chipSelected,
                  ]}
                  onPress={() => setSelectedRecipeId(item.id)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selectedRecipeId === item.id && styles.chipTextSelected,
                    ]}
                  >
                    {item.name}
                  </Text>
                </TouchableOpacity>
              )}
            />

            <Text style={styles.label}>Cantidad Vendida</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={sellQty}
              onChangeText={setSellQty}
              placeholder="Ej. 25"
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleAddSaleItem}
              >
                <Text style={styles.saveBtnText}>Agregar a la Venta</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL: SELECCIÓN DE ÁREA PARA FALTANTES */}
      <Modal visible={areaPrompt.visible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Área para Pedido de Faltantes</Text>
            <Text style={{ fontSize: 13, color: "#475569", marginBottom: 14, textAlign: "center" }}>
              Seleccione explícitamente el área operativa responsable de estos {areaPrompt.missingIngredients.length} insumo(s) antes de enviar a Compras.
            </Text>

            <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
              {[
                { id: "cocina", label: "🍳 Cocina" },
                { id: "barra", label: "☕ Barra" },
              ].map((opt) => {
                const active = areaPrompt.selectedOrderArea === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    style={{
                      flex: 1,
                      paddingVertical: 12,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: active ? "#0038A8" : "#cbd5e1",
                      backgroundColor: active ? "#eff6ff" : "#f8fafc",
                      alignItems: "center",
                    }}
                    onPress={() =>
                      setAreaPrompt((prev) => ({
                        ...prev,
                        selectedOrderArea: opt.id,
                        error: "",
                      }))
                    }
                    disabled={isSubmittingPurchase}
                  >
                    <Text style={{ fontSize: 14, fontWeight: "700", color: active ? "#0038A8" : "#475569" }}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {areaPrompt.error ? (
              <View style={{ backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fecaca", borderRadius: 8, padding: 10, marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: "#b91c1c" }}>{areaPrompt.error}</Text>
              </View>
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => {
                  purchaseAttemptIdRef.current = null;
                  setAreaPrompt({ visible: false, missingIngredients: [], selectedOrderArea: "", error: "" });
                }}
                disabled={isSubmittingPurchase}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, isSubmittingPurchase && { opacity: 0.6 }]}
                onPress={() => submitMissingToPurchases(areaPrompt.missingIngredients, areaPrompt.selectedOrderArea)}
                disabled={isSubmittingPurchase}
              >
                <Text style={styles.saveBtnText}>
                  {isSubmittingPurchase ? "Enviando..." : "Confirmar Pedido"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL DE FEEDBACK / ALERTAS */}
      <AppModal
        visible={feedbackModal.visible}
        title={feedbackModal.title}
        message={feedbackModal.message}
        type={feedbackModal.type}
        confirmText={feedbackModal.confirmText}
        cancelText={feedbackModal.cancelText}
        onConfirm={feedbackModal.onConfirm || closeModal}
        onCancel={feedbackModal.onCancel || closeModal}
        missingIngredients={feedbackModal.missingIngredients}
        actionText={feedbackModal.actionText}
        onAction={feedbackModal.onAction}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    padding: 16,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 4,
  },
  headerSubtitle: { fontSize: 13, color: "#64748b", lineHeight: 18, marginBottom: 12 },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    padding: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 8,
  },
  tabBtnActive: {
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 2,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748b",
  },
  tabBtnTextActive: {
    color: "#0038A8",
    fontWeight: "bold",
  },
  listContainer: { padding: 16, paddingBottom: 120 },
  emptyText: {
    textAlign: "center",
    color: "#64748b",
    marginTop: 40,
    fontSize: 15,
  },
  saleItemCard: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    alignItems: "center",
    justifyContent: "space-between",
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  saleItemInfo: { flex: 1 },
  saleItemName: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 4,
  },
  saleItemQty: { fontSize: 14, color: "#475569", fontWeight: "500" },
  removeBtn: {
    backgroundColor: "#fee2e2",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  removeBtnText: { color: "#ef4444", fontWeight: "bold", fontSize: 13 },
  historyCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  historyCardAnulada: {
    backgroundColor: "#fef2f2",
    borderColor: "#fca5a5",
  },
  historyCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  historyCardTitle: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#0f172a",
  },
  historyCardSubId: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 2,
  },
  clearHistoryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  clearHistoryText: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "600",
  },
  clearHistoryBtn: {
    backgroundColor: "#fee2e2",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fca5a5",
  },
  clearHistoryBtnText: {
    fontSize: 12,
    color: "#b91c1c",
    fontWeight: "700",
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeProcesada: {
    backgroundColor: "#dcfce7",
  },
  badgeAnulada: {
    backgroundColor: "#fee2e2",
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  badgeTextProcesada: {
    color: "#15803d",
  },
  badgeTextAnulada: {
    color: "#b91c1c",
  },
  divider: {
    height: 1,
    backgroundColor: "#e2e8f0",
    marginVertical: 12,
  },
  sectionSubTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
    marginBottom: 6,
    textTransform: "uppercase",
  },
  dishesList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 10,
  },
  dishTag: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  dishTagText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1e293b",
  },
  emptySubText: {
    fontSize: 12,
    color: "#94a3b8",
    fontStyle: "italic",
  },
  accordionToggle: {
    backgroundColor: "#f8fafc",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    marginTop: 4,
  },
  accordionToggleText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0038A8",
  },
  auditContainer: {
    marginTop: 10,
    padding: 12,
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  auditTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
    marginBottom: 8,
  },
  auditRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
  },
  auditName: {
    fontSize: 13,
    color: "#334155",
  },
  auditAmount: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#dc2626",
  },
  voidBtn: {
    marginTop: 12,
    backgroundColor: "#ef4444",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  voidBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#fff",
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: -4 },
    shadowRadius: 10,
  },
  confirmBtn: {
    backgroundColor: "#10b981",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  confirmBtnText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  fab: {
    position: "absolute",
    bottom: 90,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#0038A8",
    justifyContent: "center",
    alignItems: "center",
    elevation: 5,
    shadowColor: "#0038A8",
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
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
    maxHeight: "80%",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1e293b",
    textAlign: "center",
    marginBottom: 20,
  },
  label: { fontSize: 13, fontWeight: "700", color: "#334155", marginBottom: 8 },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: "#1e293b",
    marginBottom: 20,
  },
  horizontalList: { marginBottom: 20, maxHeight: 45 },
  chip: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginRight: 8,
    justifyContent: "center",
  },
  chipText: { fontSize: 14, color: "#475569", fontWeight: "500" },
  chipSelected: { backgroundColor: "#e6f0ff", borderColor: "#0038A8" },
  chipTextSelected: { color: "#0038A8", fontWeight: "700" },
  modalActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
  },
  cancelBtnText: { color: "#475569", fontWeight: "bold", fontSize: 15 },
  saveBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#0038A8",
    alignItems: "center",
  },
  saveBtnText: { color: "#ffffff", fontWeight: "bold", fontSize: 15 },
});
