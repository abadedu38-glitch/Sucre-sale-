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

export default function ProductionScreen({ selectedArea = null } = {}) {
  const { inventory, recipes, addProduction, deductStock, addPurchase, updateIngredient, logMovement, addPurchaseOrder } =
    useInventory();
  const { role, user, usersList } = useAuth();
  const currentUserData = React.useMemo(() => {
    const emailLower = (user?.email || "").toLowerCase().trim();
    return (usersList || []).find((u) => (u?.email || "").toLowerCase().trim() === emailLower) || null;
  }, [usersList, user?.email]);

  const [activeTab, setActiveTab] = useState("immediate"); // 'immediate' | 'tasks'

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

  // ==========================================
  // ESTADO: PRODUCCIÓN INMEDIATA (Transformación)
  // ==========================================
  const [consumedItems, setConsumedItems] = useState([
    { id: Date.now().toString(), consumedIngId: "", consumedAmount: "", consumedUnit: "kg" }
  ]);

  const [producedIngId, setProducedIngId] = useState("");
  const [producedAmount, setProducedAmount] = useState("");
  const [producedUnit, setProducedUnit] = useState("u");

  const [responsible, setResponsible] = useState("");
  const [obs, setObs] = useState("");

  const handleImmediateProduction = () => {
    if (
      consumedItems.some(i => !i.consumedIngId || !i.consumedAmount) ||
      !producedIngId ||
      !producedAmount
    ) {
      setFeedbackModal({
        visible: true,
        title: "Faltan Datos",
        message: "Complete los campos de insumo consumido y producto obtenido.",
        type: "warning",
        confirmText: "Entendido",
        onConfirm: closeModal,
      });
      return;
    }

    const actorName = responsible || currentUserData?.name || user?.displayName || user?.email || "Staff";
    let costTransferred = 0;

    // 1. Descontar cada insumo base del inventario
    for (const item of consumedItems) {
      const consumedIng = inventory.find((i) => String(i.id) === String(item.consumedIngId));
      if (!consumedIng) continue;

      const deductRes = deductStock(
        item.consumedIngId,
        item.consumedAmount,
        item.consumedUnit || consumedIng.unit,
          user?.email || actorName,
          "PRODUCCIÓN INMEDIATA (Consumo)",
        );

        if (deductRes.blocked) {
          let msg = deductRes.message || "Stock insuficiente.";
          if (deductRes.reason === "INSUFFICIENT_STOCK") {
            msg = `Falta insumo: ${deductRes.ingredientName || consumedIng.name}. Faltan ${deductRes.missingAmount} ${deductRes.currentStockUnit}.`;
          }
          setFeedbackModal({
            visible: true,
            title: "Producción Bloqueada",
            message: `Error con insumo ${consumedIng.name}: ${msg}`,
            type: "danger",
            confirmText: "Entendido",
            onConfirm: closeModal,
          });
          return;
        }

        costTransferred += (deductRes.deductedInStockUnit || 0) * (consumedIng.unitCost || 0);
      }

      // 2. Ingresar el producto terminado al inventario
      const targetProd = inventory.find((i) => String(i.id) === String(producedIngId));
      if (targetProd) {
        try {
          addPurchase(
            {
              ingredientId: producedIngId,
              amount: parseFloat(producedAmount),
              unit: producedUnit || targetProd.unit,
              totalCost: costTransferred,
              supplier: "Producción Interna",
            },
            actorName,
          );
      } catch (e) {
        // Fallback directo si falla la conversión de unidad en addPurchase
        const pQty = parseFloat(producedAmount);
        const oldStock = Number(targetProd.currentStock || 0);
        const newStock = Number((oldStock + pQty).toFixed(4));
        const prevValue = oldStock * (targetProd.unitCost || 0);
        const newTotalValue = prevValue + costTransferred;
        const newUnitCost = newStock > 0 ? Number((newTotalValue / newStock).toFixed(4)) : targetProd.unitCost;

        updateIngredient(producedIngId, {
          currentStock: newStock,
          unitCost: newUnitCost,
        });

        logMovement(
          actorName,
          "PRODUCCIÓN",
          targetProd.name,
          pQty,
          oldStock,
          newStock,
          targetProd.unit,
          "Transformación inmediata (Ingreso Producción)",
          producedIngId,
        );
      }
    }

    setFeedbackModal({
      visible: true,
      title: "Transformación Exitosa",
      message: "Materia prima descontada y producto ingresado al inventario correctamente.",
      type: "success",
      confirmText: "Aceptar",
      onConfirm: closeModal,
    });

    // Limpiar formulario
    setConsumedItems([{ id: Date.now().toString(), consumedIngId: "", consumedAmount: "", consumedUnit: "kg" }]);
    setProducedIngId("");
    setProducedAmount("");
    setObs("");
  };

  // ==========================================
  // ESTADO: TAREAS DE PRODUCCIÓN PENDIENTE
  // ==========================================
  const [tasks, setTasks] = useState([]);
  const [taskModalVisible, setTaskModalVisible] = useState(false);

  // Formulario Nueva Tarea
  const [taskRecipeId, setTaskRecipeId] = useState("");
  const [taskBatches, setTaskBatches] = useState("");
  const [taskResponsible, setTaskResponsible] = useState("");
  const [taskPriority, setTaskPriority] = useState("Media");

  const handleAddTask = () => {
    if (!taskRecipeId || !taskBatches || !taskResponsible) {
      setFeedbackModal({
        visible: true,
        title: "Error",
        message: "Complete todos los campos de la tarea.",
        type: "warning",
        confirmText: "Entendido",
        onConfirm: closeModal,
      });
      return;
    }

    const recipe = recipes.find((r) => r.id === taskRecipeId);
    if (!recipe) return;

    const newTask = {
      id: `task_${Date.now()}`,
      recipeId: taskRecipeId,
      recipeName: recipe.name,
      batches: parseFloat(taskBatches),
      yieldUnit: recipe.yieldUnit,
      responsible: taskResponsible,
      priority: taskPriority,
      status: "Pendiente", // Pendiente, En proceso, Completado
      date: new Date().toISOString(),
    };

    setTasks([newTask, ...tasks]);
    setTaskModalVisible(false);

    // Reset form
    setTaskRecipeId("");
    setTaskBatches("");
    setTaskResponsible("");
    setTaskPriority("Media");
  };

  const submitMissingToPurchases = async (missingIngredients, targetArea) => {
    if (purchaseLockRef.current || isSubmittingPurchase) return;
    const normalizedArea = normalizeOperationalArea(targetArea);
    if (!normalizedArea) {
      setAreaPrompt((prev) => ({
        ...prev,
        error: "Seleccione explícitamente Cocina o Barra antes de agregar a Compras.",
      }));
      return;
    }
    if (!Array.isArray(missingIngredients) || missingIngredients.length === 0) return;

    if (!purchaseAttemptIdRef.current) {
      purchaseAttemptIdRef.current = `prod_missing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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
        supplier: "Faltantes de Producción",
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

  const handleRequestPurchaseForMissing = (missingIngredients) => {
    if (!Array.isArray(missingIngredients) || missingIngredients.length === 0) return;
    purchaseAttemptIdRef.current = `prod_missing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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

  const handleCompleteTask = (taskId) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    // Ejecutamos la producción a nivel global (Descuenta ingredientes)
    const currentUserName = currentUserData?.name || user?.displayName || user?.email || 'Staff';
    const res = addProduction(task.recipeId, task.batches, task.responsible || currentUserName);

    if (res.blocked) {
      setFeedbackModal({
        visible: true,
        title: "Producción Bloqueada por Insumos",
        message: res.message || "Stock insuficiente para realizar esta producción.",
        type: "danger",
        missingIngredients: res.missingIngredients,
        confirmText: "Entendido",
        actionText: res.missingIngredients ? "Agregar a Compras" : null,
        onAction: res.missingIngredients
          ? () => {
              closeModal();
              handleRequestPurchaseForMissing(res.missingIngredients);
            }
          : null,
        onConfirm: closeModal,
      });
    } else {
      // Actualizamos estado de la tarea local
      setTasks(
        tasks.map((t) =>
          t.id === taskId ? { ...t, status: "Completado" } : t,
        ),
      );
      setFeedbackModal({
        visible: true,
        title: "Tarea Completada",
        message: `La producción de ${task.recipeName} ha impactado el inventario exitosamente.`,
        type: "success",
        confirmText: "Aceptar",
        onConfirm: closeModal,
      });
    }
  };

  const handleUpdateTaskStatus = (taskId, newStatus) => {
    setTasks(
      tasks.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t)),
    );
  };

  const handleDeleteTask = (taskId) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  // ==========================================
  // RENDERIZADOS
  // ==========================================
  const renderTask = ({ item }) => (
    <View style={styles.taskCard}>
      <View style={styles.taskHeader}>
        <Text style={styles.taskTitle}>{item.recipeName}</Text>
        <View
          style={[
            styles.statusBadge,
            item.status === "Completado"
              ? styles.statusBadgeComplete
              : item.status === "En proceso"
                ? styles.statusBadgeProcess
                : styles.statusBadgePending,
          ]}
        >
          <Text
            style={[
              styles.statusText,
              item.status === "Completado"
                ? styles.statusTextComplete
                : item.status === "En proceso"
                  ? styles.statusTextProcess
                  : styles.statusTextPending,
            ]}
          >
            {item.status.toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={styles.taskDetails}>
        <Text style={styles.taskDetailText}>
          • Cantidad a producir:{" "}
          <Text style={{ fontWeight: "bold" }}>{item.batches} lotes</Text>
        </Text>
        <Text style={styles.taskDetailText}>
          • Responsable: {item.responsible}
        </Text>
        <Text style={styles.taskDetailText}>• Prioridad: {item.priority}</Text>
      </View>

      <View style={styles.taskActions}>
        {item.status === "Pendiente" && (
          <TouchableOpacity
            style={styles.actionBtnProcess}
            onPress={() => handleUpdateTaskStatus(item.id, "En proceso")}
          >
            <Text style={styles.actionBtnTextProcess}>
              Iniciar Producción
            </Text>
          </TouchableOpacity>
        )}
        {item.status !== "Completado" && (
          <TouchableOpacity
            style={styles.actionBtnComplete}
            onPress={() => handleCompleteTask(item.id)}
          >
            <Text style={styles.actionBtnTextComplete}>
              Marcar Completado
            </Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.actionBtnProcess, { backgroundColor: "#fef2f2", borderColor: "#fca5a5" }]}
          onPress={() => handleDeleteTask(item.id)}
        >
          <Text style={{ color: "#dc2626", fontWeight: "bold", fontSize: 13 }}>
            Eliminar
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === "immediate" && styles.tabActive]}
          onPress={() => setActiveTab("immediate")}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === "immediate" && styles.tabTextActive,
            ]}
          >
            Producción Inmediata
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === "tasks" && styles.tabActive]}
          onPress={() => setActiveTab("tasks")}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === "tasks" && styles.tabTextActive,
            ]}
          >
            Tareas Pendientes
          </Text>
        </TouchableOpacity>
      </View>

      {/* CONTENIDO: PRODUCCIÓN INMEDIATA */}
      {activeTab === "immediate" && (
        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.infoBanner}>
            <Text style={styles.infoBannerText}>
              Transformación 1 a 1: Descuenta materia prima e ingresa
              automáticamente el producto final conservando el costo de
              producción.
            </Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>1. Materia Prima Consumida</Text>

            {consumedItems.map((cItem, index) => (
              <View key={`${cItem.id}-${index}`} style={{ marginBottom: 20, paddingBottom: 16, borderBottomWidth: consumedItems.length > 1 && index < consumedItems.length - 1 ? 1 : 0, borderBottomColor: '#e2e8f0' }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.label}>Insumo {index + 1}</Text>
                  {consumedItems.length > 1 && (
                    <TouchableOpacity onPress={() => setConsumedItems(consumedItems.filter(i => i.id !== cItem.id))}>
                      <Text style={{ color: '#ef4444', fontSize: 12, fontWeight: 'bold' }}>Eliminar</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <FlatList
                  horizontal
                  data={inventory}
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(i) => i.id}
                  style={{ marginBottom: 16 }}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={[
                        styles.chip,
                        cItem.consumedIngId === item.id && styles.chipSelectedSource,
                      ]}
                      onPress={() => {
                        const newItems = [...consumedItems];
                        newItems[index].consumedIngId = item.id;
                        newItems[index].consumedUnit = item.unit || "kg";
                        setConsumedItems(newItems);
                      }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          cItem.consumedIngId === item.id &&
                            styles.chipTextSelectedSource,
                        ]}
                      >
                        {item.name}
                      </Text>
                    </TouchableOpacity>
                  )}
                />
                <View style={styles.row}>
                  <View style={styles.flex1}>
                    <Text style={styles.label}>Cantidad a Descontar</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={cItem.consumedAmount}
                      onChangeText={(val) => {
                        const newItems = [...consumedItems];
                        newItems[index].consumedAmount = val;
                        setConsumedItems(newItems);
                      }}
                      placeholder="Ej. 10"
                    />
                  </View>
                  <View style={styles.spacer} />
                  <View style={styles.flex1}>
                    <Text style={styles.label}>Unidad</Text>
                    <TextInput
                      style={styles.input}
                      value={cItem.consumedUnit}
                      onChangeText={(val) => {
                        const newItems = [...consumedItems];
                        newItems[index].consumedUnit = val;
                        setConsumedItems(newItems);
                      }}
                      placeholder="Ej. kg"
                      autoCapitalize="none"
                    />
                  </View>
                </View>
              </View>
            ))}

            <TouchableOpacity 
              style={{ padding: 10, backgroundColor: '#f1f5f9', borderRadius: 8, alignItems: 'center', marginTop: -10 }}
              onPress={() => setConsumedItems([...consumedItems, { id: Date.now().toString(), consumedIngId: "", consumedAmount: "", consumedUnit: "kg" }])}
            >
              <Text style={{ color: '#0038A8', fontWeight: 'bold', fontSize: 13 }}>+ Agregar insumo</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              2. Producto Terminado Obtenido
            </Text>
            <Text style={styles.label}>Seleccionar Producto a Ingresar</Text>
            <FlatList
              horizontal
              data={inventory}
              showsHorizontalScrollIndicator={false}
              keyExtractor={(i) => i.id}
              style={{ marginBottom: 16 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.chip,
                    producedIngId === item.id && styles.chipSelectedDest,
                  ]}
                  onPress={() => {
                    setProducedIngId(item.id);
                    setProducedUnit(item.unit || "u");
                  }}
                >
                  <Text
                    style={[
                      styles.chipText,
                      producedIngId === item.id && styles.chipTextSelectedDest,
                    ]}
                  >
                    {item.name}
                  </Text>
                </TouchableOpacity>
              )}
            />
            <View style={styles.row}>
              <View style={styles.flex1}>
                <Text style={styles.label}>Cantidad Obtenida</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={producedAmount}
                  onChangeText={setProducedAmount}
                  placeholder="Ej. 40"
                />
              </View>
              <View style={styles.spacer} />
              <View style={styles.flex1}>
                <Text style={styles.label}>Unidad</Text>
                <TextInput
                  style={styles.input}
                  value={producedUnit}
                  onChangeText={setProducedUnit}
                  placeholder="Ej. pack"
                  autoCapitalize="none"
                />
              </View>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>3. Detalles Adicionales</Text>
            <Text style={styles.label}>Responsable</Text>
            <TextInput
              style={styles.input}
              value={responsible}
              onChangeText={setResponsible}
              placeholder="Nombre del usuario/chef"
            />

            <Text style={styles.label}>Observaciones (Opcional)</Text>
            <TextInput
              style={[styles.input, { height: 80 }]}
              value={obs}
              onChangeText={setObs}
              placeholder="Detalles de la producción..."
              multiline
            />
          </View>

          <TouchableOpacity
            style={styles.executeBtn}
            onPress={handleImmediateProduction}
          >
            <Text style={styles.executeBtnText}>Ejecutar Transformación</Text>
          </TouchableOpacity>
          <View style={{ height: 40 }} />
        </ScrollView>
      )}

      {/* CONTENIDO: TAREAS PENDIENTES */}
      {activeTab === "tasks" && (
        <View style={{ flex: 1 }}>
          <FlatList
            data={tasks}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                No hay tareas de producción programadas.
              </Text>
            }
            renderItem={renderTask}
          />

          <TouchableOpacity
            style={styles.fab}
            onPress={() => setTaskModalVisible(true)}
          >
            <Text style={styles.fabIcon}>+</Text>
          </TouchableOpacity>

          <Modal
            visible={taskModalVisible}
            animationType="slide"
            transparent={true}
          >
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalOverlay}
            >
              <View style={styles.modalContent}>
                <Text style={styles.modalTitle}>Programar Producción</Text>

                <Text style={styles.label}>
                  Seleccionar Receta / Ficha Técnica
                </Text>
                <FlatList
                  horizontal
                  data={recipes}
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(i) => i.id}
                  style={{ marginBottom: 16, maxHeight: 40 }}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={[
                        styles.chip,
                        taskRecipeId === item.id && styles.chipSelectedTask,
                      ]}
                      onPress={() => setTaskRecipeId(item.id)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          taskRecipeId === item.id &&
                            styles.chipTextSelectedTask,
                        ]}
                      >
                        {item.name}
                      </Text>
                    </TouchableOpacity>
                  )}
                />

                <Text style={styles.label}>Lotes (Batches) a Producir</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={taskBatches}
                  onChangeText={setTaskBatches}
                  placeholder="Ej. 2"
                />

                <Text style={styles.label}>Responsable</Text>
                <TextInput
                  style={styles.input}
                  value={taskResponsible}
                  onChangeText={setTaskResponsible}
                  placeholder="Nombre del usuario asignado"
                />

                <Text style={styles.label}>Prioridad</Text>
                <View style={[styles.row, { marginBottom: 20 }]}>
                  {["Alta", "Media", "Baja"].map((p) => (
                    <TouchableOpacity
                      key={p}
                      style={[
                        styles.priorityChip,
                        taskPriority === p && styles.priorityChipSelected,
                      ]}
                      onPress={() => setTaskPriority(p)}
                    >
                      <Text
                        style={[
                          styles.priorityText,
                          taskPriority === p && styles.priorityTextSelected,
                        ]}
                      >
                        {p}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setTaskModalVisible(false)}
                  >
                    <Text style={styles.cancelBtnText}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.saveBtn}
                    onPress={handleAddTask}
                  >
                    <Text style={styles.saveBtnText}>Agregar Tarea</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </KeyboardAvoidingView>
          </Modal>
        </View>
      )}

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
  tabContainer: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  tab: {
    flex: 1,
    paddingVertical: 16,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabActive: { borderBottomColor: "#0038A8" },
  tabText: { fontSize: 14, fontWeight: "600", color: "#64748b" },
  tabTextActive: { color: "#0038A8" },
  content: { padding: 16 },
  listContainer: { padding: 16, paddingBottom: 100 },
  infoBanner: {
    backgroundColor: "#f5f3ff",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#ede9fe",
    marginBottom: 20,
  },
  infoBannerText: {
    color: "#7c3aed",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
  section: {
    backgroundColor: "#fff",
    padding: 16,
    borderRadius: 16,
    marginBottom: 16,
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingBottom: 8,
  },
  label: { fontSize: 13, fontWeight: "600", color: "#475569", marginBottom: 8 },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: "#1e293b",
    marginBottom: 16,
  },
  row: { flexDirection: "row" },
  flex1: { flex: 1 },
  spacer: { width: 12 },
  chip: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginRight: 8,
  },
  chipText: { fontSize: 13, color: "#475569", fontWeight: "500" },
  chipSelectedSource: { backgroundColor: "#fff1f2", borderColor: "#f43f5e" },
  chipTextSelectedSource: { color: "#e11d48", fontWeight: "700" },
  chipSelectedDest: { backgroundColor: "#f0fdf4", borderColor: "#22c55e" },
  chipTextSelectedDest: { color: "#16a34a", fontWeight: "700" },
  chipSelectedTask: { backgroundColor: "#f5f3ff", borderColor: "#0038A8" },
  chipTextSelectedTask: { color: "#7c3aed", fontWeight: "700" },
  executeBtn: {
    backgroundColor: "#0038A8",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 8,
    elevation: 3,
    shadowColor: "#0038A8",
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  executeBtnText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
  emptyText: {
    textAlign: "center",
    color: "#64748b",
    marginTop: 40,
    fontSize: 15,
  },
  taskCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
  },
  taskHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  taskTitle: { fontSize: 16, fontWeight: "bold", color: "#1e293b", flex: 1 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusBadgePending: { backgroundColor: "#fef3c7" },
  statusBadgeProcess: { backgroundColor: "#dbeafe" },
  statusBadgeComplete: { backgroundColor: "#d1fae5" },
  statusText: { fontSize: 10, fontWeight: "bold" },
  statusTextPending: { color: "#d97706" },
  statusTextProcess: { color: "#0038A8" },
  statusTextComplete: { color: "#059669" },
  taskDetails: {
    backgroundColor: "#f8fafc",
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  taskDetailText: { fontSize: 13, color: "#475569", marginBottom: 4 },
  taskActions: { flexDirection: "column", gap: 8 },
  actionBtnProcess: {
    backgroundColor: "#f1f5f9",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  actionBtnTextProcess: { color: "#0038A8", fontWeight: "bold", fontSize: 13 },
  actionBtnComplete: {
    backgroundColor: "#0038A8",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  actionBtnTextComplete: { color: "#ffffff", fontWeight: "bold", fontSize: 13 },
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
  modalContent: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: "90%",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1e293b",
    textAlign: "center",
    marginBottom: 20,
  },
  priorityChip: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
    marginHorizontal: 4,
  },
  priorityChipSelected: { backgroundColor: "#475569" },
  priorityText: { fontSize: 13, fontWeight: "600", color: "#64748b" },
  priorityTextSelected: { color: "#fff" },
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
