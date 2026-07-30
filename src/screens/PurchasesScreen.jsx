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
import { parseCleanNumber } from "../utils/excelImporter";
import { UNITS } from "../utils/unitConverter";
import AppModal from "../components/AppModal";

export default function PurchasesScreen() {
  const { inventory, purchases, addPurchase, addPurchaseOrder, updatePurchaseOrder, deletePurchaseOrder, deleteAllPurchaseOrders } = useInventory();
  const { role } = useAuth();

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

  const showConfirm = (title, message, onConfirm, type = "warning") => {
    setFeedbackModal({
      visible: true,
      title,
      message,
      type,
      confirmText: "Sí, Confirmar",
      cancelText: "Cancelar",
      onConfirm: () => {
        closeModal();
        onConfirm();
      },
      onCancel: closeModal,
    });
  };

  const showAppAlert = showAlert;
  const showAppConfirm = showConfirm;

  // Estado local para manejar las órdenes de compra de la vista
  
  const [modalVisible, setModalVisible] = useState(false);
  const [receiveModalVisible, setReceiveModalVisible] = useState(false);
  const [activePurchase, setActivePurchase] = useState(null);
  
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState(null);
  const [deleteAllModalVisible, setDeleteAllModalVisible] = useState(false);

  // Formulario para nueva orden
  const [newOrder, setNewOrder] = useState({
    supplier: "",
    items: [],
  });

  const [selectedIngredient, setSelectedIngredient] = useState("");
  const [selectedUnit, setSelectedUnit] = useState("");
  const [selectedQty, setSelectedQty] = useState("");
  const [selectedCost, setSelectedCost] = useState("");

  // Estado para las recepciones parciales (cantidades ingresadas en el modal)
  const [receiveData, setReceiveData] = useState({});
  const [receiveNotes, setReceiveNotes] = useState("");
  const [hasIncidence, setHasIncidence] = useState(false);

  const handleAddItemToOrder = () => {
    if (!selectedIngredient) {
      showAppAlert("Insumo Requerido", "Por favor seleccione un insumo de la lista.");
      return;
    }

    const cleanQty = parseCleanNumber(selectedQty);
    if (!selectedQty || cleanQty <= 0) {
      showAppAlert("Cantidad Inválida", "Ingrese una cantidad válida mayor a 0.");
      return;
    }

    const finalCost = role === 'super_admin' ? selectedCost : (selectedCost || "0");
    const cleanCost = parseCleanNumber(finalCost);
    if (role === 'super_admin' && (!selectedCost || cleanCost < 0)) {
      showAppAlert("Costo Inválido", "Ingrese un costo total válido para el insumo.");
      return;
    }

    const ing = inventory.find((i) => String(i.id) === String(selectedIngredient));
    if (!ing) {
      showAppAlert("Insumo No Encontrado", `No se encontró el insumo con ID ${selectedIngredient} en el inventario.`);
      return;
    }

    setNewOrder((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: Math.random().toString(),
          ingredientId: ing.id,
          name: ing.name,
          orderedQty: cleanQty,
          receivedQty: 0,
          unit: selectedUnit || ing.unit,
          cost: cleanCost,
        },
      ],
    }));

    // Resetear form de item
    setSelectedIngredient("");
    setSelectedUnit("");
    setSelectedQty("");
    setSelectedCost("");
  };

  const handleCreateOrder = () => {
    if (!newOrder.supplier.trim()) {
      showAppAlert("Proveedor Requerido", "Debe ingresar el nombre del proveedor.");
      return;
    }
    if (newOrder.items.length === 0) {
      showAppAlert("Sin Insumos", "Debe agregar al menos un insumo a la orden de compra.");
      return;
    }

    const order = {
      id: `PO-${Date.now()}`,
      supplier: newOrder.supplier,
      date: new Date().toISOString(),
      status: "Pendiente", // Estados: Pendiente, Parcial, Completado, Cancelado
      items: newOrder.items,
    };

    addPurchaseOrder(order);
    setModalVisible(false);
    setNewOrder({ supplier: "", items: [] });
  };

  const openReceiveModal = (order) => {
    setActivePurchase(order);
    setReceiveNotes(order.notes || "");
    setHasIncidence(order.status === "Recibido con Incidencia");

    // Pre-poblar el modal con las cantidades faltantes por defecto
    const initialReceiveData = {};
    order.items.forEach((item) => {
      const remaining = item.orderedQty - item.receivedQty;
      if (remaining > 0) {
        initialReceiveData[item.id] = String(remaining);
      }
    });

    setReceiveData(initialReceiveData);
    setReceiveModalVisible(true);
  };

  const handleReceiveItems = () => {
    const parseNumber = (val) => {
      if (!val) return 0;
      const clean = String(val).replace(',', '.');
      const parsed = parseFloat(clean);
      return isNaN(parsed) ? 0 : parsed;
    };

    // Validar sobre-recepción
    for (const item of activePurchase.items) {
      const receivingNow = parseNumber(receiveData[item.id]);
      const remaining = item.orderedQty - item.receivedQty;
      if (receivingNow > remaining + 0.0001) {
        showAlert(
          "Exceso de Recepción",
          `La cantidad a recibir de ${item.name} (${receivingNow}) supera la cantidad pendiente (${remaining.toFixed(2)} ${item.unit}).`,
          "warning"
        );
        return;
      }
    }

    let anyReceived = false;
    let updatedItems;

    try {
      updatedItems = activePurchase.items.map((item) => {
        const receivingNow = parseNumber(receiveData[item.id]);

        if (receivingNow > 0) {
          anyReceived = true;
          // Costo proporcional a la cantidad recibida
          const proportionalCost = (item.cost / item.orderedQty) * receivingNow;

          // Ejecutamos la suma al inventario global a través del Contexto
          const currentUserName = role === 'super_admin' ? 'Eduardo Abad' : 'Staff';
          addPurchase(
            {
              ingredientId: item.ingredientId,
              amount: receivingNow,
              unit: item.unit,
              totalCost: proportionalCost,
              supplier: activePurchase.supplier,
            },
            currentUserName
          );
        }

        return {
          ...item,
          receivedQty: item.receivedQty + receivingNow,
        };
      });
    } catch (e) {
      showAlert("Error al recibir insumos", e.message || "Ocurrió un error en la conversión de unidades.", "danger");
      return;
    }

    if (!anyReceived && !hasIncidence && !receiveNotes.trim()) {
      showAlert("Atención", "No se ingresó ninguna cantidad ni observación de incidencia.", "warning");
      return;
    }

    // Calcular nuevo estado de la orden
    const isFullyReceived = updatedItems.every(
      (item) => item.receivedQty >= item.orderedQty,
    );
    const isPartiallyReceived = updatedItems.some(
      (item) => item.receivedQty > 0,
    );

    let finalStatus;
    if (hasIncidence) {
      finalStatus = "Recibido con Incidencia";
    } else {
      finalStatus = isFullyReceived
        ? "Completado"
        : isPartiallyReceived
          ? "Parcial"
          : "Pendiente";
    }

    const trimmedNotes = receiveNotes.trim();

    const updatedOrder = {
      ...activePurchase,
      items: updatedItems,
      status: finalStatus,
      notes: trimmedNotes,
    };

    updatePurchaseOrder(updatedOrder.id, updatedOrder.status, updatedOrder.items, trimmedNotes);
    setReceiveModalVisible(false);
    showAlert(
      hasIncidence ? "Recibido con Incidencia" : "Stock actualizado exitosamente",
      hasIncidence
        ? "Recepción registrada con incidencia y observaciones guardadas."
        : "El inventario ha sido actualizado con las cantidades recibidas.",
      hasIncidence ? "warning" : "success"
    );
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "Completado":
        return styles.statusCompletado;
      case "Parcial":
        return styles.statusParcial;
      case "Recibido con Incidencia":
      case "Incidencia":
        return styles.statusIncidencia;
      case "Cancelado":
        return styles.statusCancelado;
      default:
        return styles.statusPendiente;
    }
  };

  const handleDeleteOrder = (orderId) => {
    setOrderToDelete(orderId);
    setDeleteModalVisible(true);
  };

  const confirmDelete = async () => {
    if (!orderToDelete) return;
    try {
      const res = await deletePurchaseOrder(orderToDelete);
      if (res) {
        showAppAlert("Pedido Eliminado", "La orden de compra ha sido eliminada.");
      }
    } catch (err) {
      showAppAlert("Error al Eliminar", err.message || "No se pudo eliminar el pedido.");
    }
    setDeleteModalVisible(false);
    setOrderToDelete(null);
  };

  const confirmDeleteAll = async () => {
    try {
      const res = await deleteAllPurchaseOrders();
      if (res) {
        showAppAlert("Pedidos Eliminados", "Se han vaciado todos los pedidos de compra.");
      }
    } catch (err) {
      showAppAlert("Error al Vaciar", err.message || "No se pudieron vaciar los pedidos.");
    }
    setDeleteAllModalVisible(false);
  };

  const renderOrder = ({ item }) => {
    const displayId = item.id.includes('-') ? item.id.split('-').pop().slice(-6) : item.id.slice(-6);
    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={{ flexDirection: "row", alignItems: "center", flex: 1, marginRight: 10 }}>
            <Text style={[styles.orderId, { flexShrink: 1 }]} numberOfLines={1} ellipsizeMode="tail">
              Orden #{displayId}
            </Text>
            <View style={[styles.badge, getStatusColor(item.status), { marginLeft: 8, flexShrink: 0 }]}>
              <Text style={styles.badgeText}>{item.status.toUpperCase()}</Text>
            </View>
          </View>
{role !== 'bodega' && (
          <TouchableOpacity
            style={styles.deleteBtnIcon}
            onPress={() => handleDeleteOrder(item.id)}
          >
            <Text style={styles.deleteBtnIconText}>Eliminar</Text>
          </TouchableOpacity>
          )}
        </View>
        <Text style={styles.supplierText}>Proveedor: {item.supplier}</Text>

      <View style={styles.itemsContainer}>
        {item.items.map((i) => {
          const isComplete = i.receivedQty >= i.orderedQty;
          return (
            <View key={i.id} style={styles.itemRow}>
              <Text
                style={[styles.itemName, isComplete && styles.itemCompleteText]}
              >
                • {i.name}: {i.receivedQty} / {i.orderedQty} {i.unit}
              </Text>
            </View>
          );
        })}
      </View>

      {item.notes ? (
        <View style={styles.notesContainer}>
          <Text style={styles.notesTitle}>⚠️ Observación / Incidencia:</Text>
          <Text style={styles.notesText}>{item.notes}</Text>
        </View>
      ) : null}

      {role !== 'bodega' && (item.status === "Pendiente" || item.status === "Parcial" || item.status === "Recibido con Incidencia") && (
        <TouchableOpacity
          style={styles.receiveBtn}
          onPress={() => openReceiveModal(item)}
        >
          <Text style={styles.receiveBtnText}>Registrar Recepción</Text>
        </TouchableOpacity>
      )}
    </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Pedidos de Compra</Text>
{role !== 'bodega' && (
        <TouchableOpacity
          style={styles.deleteAllBtn}
          onPress={() => setDeleteAllModalVisible(true)}
        >
          <Text style={styles.deleteAllBtnText}>Vaciar Todo</Text>
        </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={purchases}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            No hay pedidos de compra activos.
          </Text>
        }
        renderItem={renderOrder}
      />

{role !== 'bodega' && (
      <TouchableOpacity
        style={styles.fab}
        onPress={() => setModalVisible(true)}
      >
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>
      )}

      {/* MODAL: NUEVA ORDEN DE COMPRA */}
      <Modal visible={modalVisible} animationType="slide" transparent={true}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Nuevo Pedido de Compra</Text>
            
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 20 }}>
              <Text style={styles.label}>Proveedor</Text>
              <TextInput
                style={styles.input}
                value={newOrder.supplier}
                onChangeText={(t) => setNewOrder({ ...newOrder, supplier: t })}
                placeholder="Nombre del proveedor"
              />

              <View style={styles.addItemBox}>
                <Text style={styles.labelDark}>Agregar Insumo al Pedido</Text>

                {/* Selector de ingredientes */}
                {Platform.OS === 'web' && (
                  <select
                    value={selectedIngredient}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedIngredient(id);
                      const ing = inventory.find(i => String(i.id) === String(id));
                      if (ing) {
                        setSelectedUnit(ing.unit);
                      } else {
                        setSelectedUnit("");
                      }
                    }}
                    style={{
                      backgroundColor: "#ffffff",
                      borderWidth: 1,
                      borderColor: "#d1d5db",
                      borderRadius: 10,
                      padding: 12,
                      fontSize: 14,
                      color: "#111827",
                      marginBottom: 12,
                      width: '100%',
                      outline: 'none',
                    }}
                  >
                    <option value="">Seleccione un insumo...</option>
                    {inventory.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                )}

                <View style={styles.row}>
                  <View style={styles.flex1}>
                    <TextInput
                      style={styles.inputWhite}
                      placeholder="Cant."
                      keyboardType="numeric"
                      value={selectedQty}
                      onChangeText={setSelectedQty}
                    />
                  </View>
                  <View style={{ width: 8 }} />
                  <View style={styles.flex1}>
                    {Platform.OS === 'web' && (
                      <select
                        value={selectedUnit}
                        onChange={(e) => setSelectedUnit(e.target.value)}
                        style={{
                          backgroundColor: "#ffffff",
                          borderWidth: 1,
                          borderColor: "#d1d5db",
                          borderRadius: 10,
                          padding: 11,
                          fontSize: 14,
                          color: "#111827",
                          width: '100%',
                          outline: 'none',
                        }}
                      >
                        {Object.keys(UNITS).map(u => (
                          <option key={u} value={u}>{UNITS[u].name} ({UNITS[u].symbol || u})</option>
                        ))}
                      </select>
                    )}
                  </View>
                  <View style={styles.spacer} />
                  {role === 'super_admin' && (
                    <View style={styles.flex1}>
                      <TextInput
                        style={styles.inputWhite}
                        placeholder="Costo ($)"
                        keyboardType="numeric"
                        value={selectedCost}
                        onChangeText={setSelectedCost}
                      />
                    </View>
                  )}
                </View>

                <TouchableOpacity
                  style={styles.addIngBtn}
                  onPress={handleAddItemToOrder}
                >
                  <Text style={styles.addIngBtnText}>Añadir Insumo</Text>
                </TouchableOpacity>
              </View>

              {newOrder.items.length > 0 && (
                <View style={styles.orderSummary}>
                  <Text style={styles.label}>Resumen del Pedido</Text>
                  <FlatList
                    data={newOrder.items}
                    keyExtractor={(i) => i.id}
                    style={{ maxHeight: 120 }}
                    renderItem={({ item }) => (
                      <Text style={styles.orderListItem}>
                        • {item.orderedQty} {item.unit} de {item.name}
                        {role === 'super_admin' && ` ($${item.cost})`}
                      </Text>
                    )}
                  />
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setModalVisible(false)}
                >
                  <Text style={styles.cancelBtnText}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleCreateOrder}
                >
                  <Text style={styles.saveBtnText}>Crear Pedido</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL: RECEPCIÓN DE PEDIDO PARCIAL/COMPLETA */}
      <Modal
        visible={receiveModalVisible}
        animationType="fade"
        transparent={true}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlayCenter}
        >
          <View style={styles.receiveModalContent}>
            <Text style={styles.modalTitle}>Recepción de Mercadería</Text>
            {activePurchase && (
              <>
                <Text style={styles.receiveSubtitle}>
                  Ingrese la cantidad REAL recibida en este momento. Estas
                  cantidades se sumarán automáticamente al inventario.
                </Text>

                <FlatList
                  data={activePurchase.items.filter(
                    (i) => i.receivedQty < i.orderedQty,
                  )}
                  keyExtractor={(i) => i.id}
                  style={{ maxHeight: 220, marginBottom: 15 }}
                  showsVerticalScrollIndicator={false}
                  renderItem={({ item }) => (
                    <View style={styles.receiveRow}>
                      <View style={styles.flex1}>
                        <Text style={styles.receiveItemName}>{item.name}</Text>
                        <Text style={styles.receiveItemSub}>
                          Pedido: {item.orderedQty} {item.unit} | Faltan:{" "}
                          {item.orderedQty - item.receivedQty} {item.unit}
                        </Text>
                      </View>
                      <TextInput
                        style={styles.receiveInput}
                        keyboardType="numeric"
                        placeholder="0"
                        value={receiveData[item.id]}
                        onChangeText={(t) =>
                          setReceiveData((prev) => ({ ...prev, [item.id]: t }))
                        }
                      />
                    </View>
                  )}
                />

                <View style={styles.incidenceSection}>
                  <Text style={styles.incidenceLabel}>Observaciones / Incidencia (opcional)</Text>
                  <TextInput
                    style={styles.incidenceInput}
                    multiline
                    numberOfLines={2}
                    placeholder="Ej. Mercadería dañada, faltante de caja, error de proveedor..."
                    value={receiveNotes}
                    onChangeText={setReceiveNotes}
                  />

                  <TouchableOpacity
                    style={[
                      styles.incidenceToggleBtn,
                      hasIncidence && styles.incidenceToggleBtnActive,
                    ]}
                    onPress={() => setHasIncidence(!hasIncidence)}
                  >
                    <Text
                      style={[
                        styles.incidenceToggleBtnText,
                        hasIncidence && styles.incidenceToggleBtnTextActive,
                      ]}
                    >
                      {hasIncidence
                        ? "✓ Estado: Recibido con Incidencia"
                        : "⚠️ Marcar como Recibido con Incidencia"}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setReceiveModalVisible(false)}
                  >
                    <Text style={styles.cancelBtnText}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.saveBtn}
                    onPress={handleReceiveItems}
                  >
                    <Text style={styles.saveBtnText}>Confirmar Recepción</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL: CONFIRMAR ELIMINACIÓN */}
      <Modal visible={deleteModalVisible} animationType="fade" transparent={true}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.confirmModalContent}>
            <Text style={styles.modalTitle}>Eliminar Pedido</Text>
            <Text style={styles.confirmSubtitle}>
              ¿Desea eliminar este pedido de compra de forma permanente? Esta acción no se puede deshacer.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setDeleteModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtnConfirm}
                onPress={confirmDelete}
              >
                <Text style={styles.deleteBtnConfirmText}>Sí, Eliminar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL: CONFIRMAR VACIAR TODO */}
      <Modal visible={deleteAllModalVisible} animationType="fade" transparent={true}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.confirmModalContent}>
            <Text style={styles.modalTitle}>Vaciar Todos los Pedidos</Text>
            <Text style={styles.confirmSubtitle}>
              ¿Desea eliminar TODOS los pedidos de compra de forma permanente? Esta acción no se puede deshacer.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setDeleteAllModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtnConfirm}
                onPress={confirmDeleteAll}
              >
                <Text style={styles.deleteBtnConfirmText}>Sí, Vaciar Todo</Text>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
    backgroundColor: '#f8fafc',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1e293b',
  },
  deleteAllBtn: {
    backgroundColor: '#fee2e2',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  deleteAllBtnText: {
    color: '#ef4444',
    fontSize: 13,
    fontWeight: 'bold',
  },
  deleteBtnIcon: {
    padding: 6,
    backgroundColor: '#fee2e2',
    borderRadius: 6,
  },
  deleteBtnIconText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: 'bold',
  },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  listContainer: { padding: 16, paddingBottom: 100 },
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    marginTop: 40,
    fontSize: 15,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  orderId: { fontSize: 16, fontWeight: "bold", color: "#111827" },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeText: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#fff",
    letterSpacing: 0.5,
  },
  statusPendiente: { backgroundColor: "#f59e0b" },
  statusParcial: { backgroundColor: "#0038A8" },
  statusCompletado: { backgroundColor: "#10b981" },
  statusIncidencia: { backgroundColor: "#dc2626" },
  statusCancelado: { backgroundColor: "#ef4444" },
  notesContainer: {
    backgroundColor: "#fff7ed",
    borderColor: "#fed7aa",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  notesTitle: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#c2410c",
    marginBottom: 2,
  },
  notesText: {
    fontSize: 13,
    color: "#9a3412",
  },
  incidenceSection: {
    marginBottom: 16,
    width: "100%",
  },
  incidenceLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#374151",
    marginBottom: 6,
  },
  incidenceInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    color: "#111827",
    minHeight: 50,
    marginBottom: 8,
    textAlignVertical: "top",
  },
  incidenceToggleBtn: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fca5a5",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  incidenceToggleBtnActive: {
    backgroundColor: "#dc2626",
    borderColor: "#b91c1c",
  },
  incidenceToggleBtnText: {
    color: "#dc2626",
    fontSize: 12,
    fontWeight: "bold",
  },
  incidenceToggleBtnTextActive: {
    color: "#ffffff",
  },
  supplierText: {
    fontSize: 14,
    color: "#4b5563",
    marginBottom: 16,
    fontWeight: "500",
  },
  itemsContainer: {
    backgroundColor: "#f8fafc",
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  itemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  itemName: { fontSize: 13, color: "#334155", fontWeight: "500" },
  itemCompleteText: { textDecorationLine: "line-through", color: "#94a3b8" },
  itemQty: { fontSize: 13, fontWeight: "700", color: "#1e293b" },
  receiveBtn: {
    backgroundColor: "#eef2ff",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e6f0ff",
  },
  receiveBtnText: { color: "#0038A8", fontWeight: "bold", fontSize: 14 },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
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
  modalOverlayCenter: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 16,
  },
  modalContent: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: "90%",
    flexShrink: 1,
  },
  receiveModalContent: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 24,
    maxHeight: "80%",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#111827",
    marginBottom: 20,
    textAlign: "center",
  },
  label: { fontSize: 13, fontWeight: "600", color: "#4b5563", marginBottom: 8 },
  labelDark: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1f2937",
    marginBottom: 12,
  },
  input: {
    backgroundColor: "#f9fafb",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: "#111827",
    marginBottom: 16,
  },
  inputWhite: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#111827",
  },
  addItemBox: {
    backgroundColor: "#f1f5f9",
    padding: 16,
    borderRadius: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  row: { flexDirection: "row", marginBottom: 12 },
  flex1: { flex: 1 },
  spacer: { width: 12 },
  ingChip: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  ingChipSelected: { backgroundColor: "#e6f0ff", borderColor: "#0038A8" },
  ingChipText: { fontSize: 13, color: "#475569", fontWeight: "500" },
  ingChipTextSelected: { color: "#0038A8", fontWeight: "700" },
  addIngBtn: {
    backgroundColor: "#334155",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  addIngBtnText: { color: "#ffffff", fontWeight: "bold", fontSize: 13 },
  orderSummary: {
    marginBottom: 20,
    backgroundColor: "#f9fafb",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#f8fafc",
  },
  orderListItem: {
    fontSize: 13,
    color: "#475569",
    marginBottom: 6,
    fontWeight: "500",
  },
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
  deleteBtnConfirm: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#ef4444",
    alignItems: "center",
  },
  deleteBtnConfirmText: { color: "#ffffff", fontWeight: "bold", fontSize: 15 },
  confirmModalContent: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 400,
  },
  confirmSubtitle: {
    fontSize: 15,
    color: "#4b5563",
    marginBottom: 24,
    textAlign: "center",
    lineHeight: 22,
  },
  receiveSubtitle: {
    fontSize: 13,
    color: "#64748b",
    marginBottom: 20,
    lineHeight: 18,
  },
  receiveRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  receiveItemName: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 4,
  },
  receiveItemSub: { fontSize: 12, color: "#64748b", fontWeight: "500" },
  receiveInput: {
    width: 90,
    backgroundColor: "#f8fafc",
    borderWidth: 2,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: "800",
    color: "#1e293b",
    textAlign: "center",
  },
});
