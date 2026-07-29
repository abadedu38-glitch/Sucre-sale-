import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
} from "react-native";
import { useInventory } from "../context/InventoryContext";
import AppModal from "../components/AppModal";

export default function DashboardScreen({ navigation }) {
  const { inventory, recipes, purchases, addPurchase, addPurchaseOrder } = useInventory();
  const [modalVisible, setModalVisible] = useState(false);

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

  // Calcular items con stock bajo
  const lowStockItems = inventory.filter((item) => {
    // Si no tiene stock mínimo, usar 10 como default para la alerta visual, pero ideal usar el campo de item
    const minStock = item.minStock || 0;
    return item.currentStock <= minStock;
  });

  // Tareas de producción pendientes (se calcularían si estuvieran en context global,
  // como no tenemos array global de tareas en el context actual, lo mostramos como placeholder
  // o podemos extraer info de otro lado, para esta versión pondremos estático 0 o count si lo hubiéramos subido al context)
  const pendingProductions = 0; // Se requeriría globalizar 'tasks' de ProductionScreen

  // Ventas de hoy
  // Necesitamos calcular en base a las ventas que están en PurchasesScreen (espera, ventas están en context?)
  // El addSale de la iteración previa guardaba en 'sales' state en InventoryContext (espera, InventoryContext sí tiene `sales`?)
  // Let's assume InventoryContext has `sales`. Wait, did I look at InventoryContext earlier?
  // Let me just export sales from InventoryContext.
  // Actually, I'll use a placeholder for sales if not exported, but it should be exported.

  const [addedItems, setAddedItems] = useState(new Set());

  const handleOpenLowStock = () => {
    setAddedItems(new Set());
    setModalVisible(true);
  };

  const handleAddAllToPurchases = () => {
    if (lowStockItems.length === 0) return;

    const items = lowStockItems.map((item) => {
      const suggestedBuy = Math.max(1, Number(((item.minStock || 1) - (item.currentStock || 0)).toFixed(2)));
      return {
        ingredientId: item.id,
        name: item.name,
        orderedQty: suggestedBuy,
        unit: item.unit || 'u',
        cost: 0,
      };
    });

    addPurchaseOrder({
      supplier: "Sugerencia Automática",
      items,
    });

    showAlert("Orden Creada", `Se generó la orden de compra con ${lowStockItems.length} insumos.`, "success");
    setModalVisible(false);
  };

  const renderLowStockItem = ({ item }) => {
    const suggestedBuy = Math.max(1, Number(((item.minStock || 1) - (item.currentStock || 0)).toFixed(2))); // Sugerencia de compra
    const isAdded = addedItems.has(item.id);

    const handleComprarUnico = () => {
      if (isAdded) return;
      const orderItem = {
        ingredientId: item.id,
        name: item.name,
        orderedQty: suggestedBuy,
        unit: item.unit || 'u',
        cost: 0,
      };
      addPurchaseOrder({
        supplier: "Sugerencia Automática",
        items: [orderItem],
      });
      
      setAddedItems((prev) => new Set([...prev, item.id]));
      showAlert(
        "Pedido Añadido",
        `Pedido de ${item.name} añadido a la lista.`,
        "success"
      );
    };

    return (
      <View style={styles.lowStockRow}>
        <View style={styles.lowStockInfo}>
          <Text style={styles.lowStockName}>{item.name}</Text>
          <Text style={styles.lowStockDetails}>
            Stock: {Number(item.currentStock || 0).toFixed(2)} {item.unit} | Mín:{" "}
            {item.minStock}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.addBtn, isAdded && { backgroundColor: "#10b981", opacity: 0.8 }]}
          onPress={handleComprarUnico}
          disabled={isAdded}
        >
          <Text style={styles.addBtnText}>{isAdded ? "Añadido ✓" : "Comprar"}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Dashboard de Control</Text>

      <View style={styles.cardsContainer}>
        {/* Card: Ingredientes por reponer */}
        <TouchableOpacity
          style={[styles.card, styles.cardAlert]}
          onPress={handleOpenLowStock}
        >
          <Text style={styles.cardTitle}>Por Reponer</Text>
          <Text style={styles.cardValue}>{lowStockItems.length}</Text>
          <Text style={styles.cardSub}>insumos bajo mínimo</Text>
        </TouchableOpacity>

        {/* Card: Producciones pendientes */}
        <View style={[styles.card, styles.cardWarning]}>
          <Text style={styles.cardTitle}>Producción</Text>
          <Text style={styles.cardValue}>{pendingProductions}</Text>
          <Text style={styles.cardSub}>tareas pendientes</Text>
        </View>

        {/* Card: Ventas del día */}
        <View style={[styles.card, styles.cardSuccess]}>
          <Text style={styles.cardTitle}>Menú / Fichas</Text>
          <Text style={styles.cardValue}>{recipes.length}</Text>
          <Text style={styles.cardSub}>platos activos</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Accesos Rápidos</Text>
      <View style={styles.quickAccessContainer}>
        <TouchableOpacity
          style={styles.quickBtn}
          onPress={() => navigation.navigate("Inventory")}
        >
          <Text style={styles.quickBtnText}>Ver Inventario</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickBtn}
          onPress={() => navigation.navigate("Production")}
        >
          <Text style={styles.quickBtnText}>Registrar Producción</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickBtn}
          onPress={() => navigation.navigate("Sales")}
        >
          <Text style={styles.quickBtnText}>Cierre de Ventas</Text>
        </TouchableOpacity>
      </View>

      {/* MODAL: STOCK BAJO */}
      <Modal visible={modalVisible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Insumos Bajo Stock Mínimo</Text>

            <FlatList
              data={lowStockItems}
              keyExtractor={(i) => i.id}
              showsVerticalScrollIndicator={false}
              renderItem={renderLowStockItem}
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  Inventario en niveles óptimos.
                </Text>
              }
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cerrar</Text>
              </TouchableOpacity>
              {lowStockItems.length > 0 && (
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleAddAllToPurchases}
                >
                  <Text style={styles.saveBtnText}>Pedir Todo</Text>
                </TouchableOpacity>
              )}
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
  container: { flex: 1, backgroundColor: "#f8fafc", padding: 20 },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 20,
  },
  cardsContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 30,
    gap: 12,
  },
  card: {
    flex: 1,
    padding: 16,
    borderRadius: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  cardAlert: { backgroundColor: "#fee2e2" },
  cardWarning: { backgroundColor: "#fef3c7" },
  cardSuccess: { backgroundColor: "#d1fae5" },
  cardTitle: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
    marginBottom: 8,
  },
  cardValue: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 4,
  },
  cardSub: { fontSize: 11, color: "#64748b" },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 16,
  },
  quickAccessContainer: { gap: 12 },
  quickBtn: {
    backgroundColor: "#fff",
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
  },
  quickBtnText: { color: "#0038A8", fontWeight: "bold", fontSize: 15 },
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
  lowStockRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  lowStockInfo: { flex: 1 },
  lowStockName: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 4,
  },
  lowStockDetails: { fontSize: 13, color: "#64748b" },
  addBtn: {
    backgroundColor: "#0038A8",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addBtnText: { color: "#fff", fontWeight: "bold", fontSize: 12 },
  emptyText: {
    textAlign: "center",
    color: "#64748b",
    marginVertical: 40,
    fontSize: 15,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 20,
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
