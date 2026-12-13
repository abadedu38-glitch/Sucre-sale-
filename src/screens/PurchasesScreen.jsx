import React, { useState, useMemo, useEffect, useRef } from "react";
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
import { Timestamp } from "firebase/firestore";
import AppModal from "../components/AppModal";
import PasteShoppingListModal from "../components/PasteShoppingListModal";
import SharedCartModal from "../components/SharedCartModal";
import { useSharedCart } from "../hooks/useSharedCart";
import {
  getCorrectRole,
  normalizeOperationalArea,
  resolveExplicitUserArea,
  canUserChooseOrderArea,
  getInitialSelectableArea,
} from "../utils/roleUtils";
import { formatOperativeDateLabel } from "../utils/orderConsolidationUtils";

export default function PurchasesScreen({ route, selectedArea = null }) {
  const { inventory, purchases, addPurchase, addPurchaseOrder, addPurchaseOrderMessage, addPurchaseOrderIssueMessage, resolvePurchaseOrderIssue, updatePurchaseOrder, receiveItemsInOrder, addPurchaseOrderIncident, deletePurchaseOrder, deleteAllPurchaseOrders } = useInventory();
  const { role, user, usersList } = useAuth();
  const userRole = (role || "").toLowerCase();
  const isBodega = userRole === "bodega";
  const isAdmin = userRole === "admin" || userRole === "super_admin";

  const currentUserData = useMemo(() => {
    if (!user || !Array.isArray(usersList)) return null;
    const emailTarget = String(user.email || "").toLowerCase().trim();
    return usersList.find((u) => String(u?.email || "").toLowerCase().trim() === emailTarget) || null;
  }, [user, usersList]);

  const canChooseOrderArea = useMemo(
    () => canUserChooseOrderArea({ role: userRole, userData: currentUserData }),
    [userRole, currentUserData]
  );

  const getItemArea = (item) => {
    const directArea = normalizeOperationalArea(item?.area);
    if (directArea) return directArea;
    const roleMeta = normalizeOperationalArea(item?.createdByRole);
    if (roleMeta) return roleMeta;
    const creatorEmail = String(item?.createdBy || "").toLowerCase().trim();
    if (creatorEmail && Array.isArray(usersList)) {
      const matched = usersList.find((u) => String(u?.email || "").toLowerCase().trim() === creatorEmail);
      const fromProfile = resolveExplicitUserArea({ role: matched?.role, userData: matched });
      if (fromProfile) return fromProfile;
    }
    return null;
  };

  const isItemVisibleForUser = (item) => {
    if (isAdmin) return true;
    const currentUserArea = resolveExplicitUserArea({
      selectedArea,
      role,
      userData: currentUserData,
    });
    if (!currentUserArea) return false;
    return (getItemArea(item) || "cocina") === currentUserArea;
  };


  React.useEffect(() => {
    if (route?.params?.highlightOrderId && purchases?.length > 0) {
      const order = purchases.find(p => p.id === route.params.highlightOrderId);
      if (order) {
        if (isBodega) {
          openIncidentModal(order);
        } else {
          openReceiveModal(order);
        }
        route.params.highlightOrderId = null;
      }
    }
  }, [route?.params?.highlightOrderId, purchases, isBodega]);

  const isSuperAdmin = userRole === "super_admin";
  const { cart, effectiveRole } = useSharedCart(undefined, selectedArea);
  const [cartModalVisible, setCartModalVisible] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchDebounced(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const filteredPurchases = useMemo(() => {
    const baseList = Array.isArray(purchases) ? purchases : [];
    if (!searchDebounced.trim()) {
      return baseList;
    }
    const search = searchDebounced.toLowerCase();
    return baseList.filter((pedido) =>
      pedido.items?.some(
        (item) =>
          (item.name && item.name.toLowerCase().includes(search)) ||
          (item.producto && item.producto.toLowerCase().includes(search))
      )
    );
  }, [purchases, searchDebounced]);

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
  const [pasteModalVisible, setPasteModalVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [receiveModalVisible, setReceiveModalVisible] = useState(false);
  const receptionIdRef = useRef(null);
  const [isReceiving, setIsReceiving] = useState(false);
  const [activePurchase, setActivePurchase] = useState(null);
  
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState(null);
  const [deleteAllModalVisible, setDeleteAllModalVisible] = useState(false);
  const [messagesModalVisible, setMessagesModalVisible] = useState(false);

  const [optionsModalVisible, setOptionsModalVisible] = useState(false);
  const [activeOptionsOrder, setActiveOptionsOrder] = useState(null);
  const [activeIssueReply, setActiveIssueReply] = useState({ orderId: null, itemId: null, itemName: null });
  const [issueReplyText, setIssueReplyText] = useState("");
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);
  const pendingMsgIdRef = React.useRef(null);

  // Estado para Novedades / Incidencias de Bodega
  const [incidentModalVisible, setIncidentModalVisible] = useState(false);
  const [activeIncidentOrder, setActiveIncidentOrder] = useState(null);
  const [incidentScope, setIncidentScope] = useState("all"); // "all" | "selected"
  const [selectedIncidentItemIds, setSelectedIncidentItemIds] = useState([]);
  const [incidentReasonPreset, setIncidentReasonPreset] = useState("No se compró: Proveedor sin stock / agotado");
  const [incidentCustomDetail, setIncidentCustomDetail] = useState("");
  const [isSavingIncident, setIsSavingIncident] = useState(false);

  const INCIDENT_PRESETS = [
    "No se compró: Proveedor sin stock / agotado",
    "No se compró: Proveedor cerrado",
    "No se compró: Precio excesivo / no autorizado",
    "No se compró: Calidad deficiente / producto dañado",
    "No se compró: Insumo descontinuado / no encontrado",
    "Otro motivo"
  ];

  const openIncidentModal = (order) => {
    if (!order) return;
    setActiveIncidentOrder(order);
    setIncidentScope("all");
    setSelectedIncidentItemIds((order.items || []).map(i => i.id));
    setIncidentReasonPreset("No se compró: Proveedor sin stock / agotado");
    setIncidentCustomDetail("");
    setIncidentModalVisible(true);
  };

  const toggleIncidentItemId = (id) => {
    setSelectedIncidentItemIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleSaveIncident = async () => {
    if (!activeIncidentOrder) return;
    
    if (incidentScope === "selected" && selectedIncidentItemIds.length === 0) {
      showAlert("Selección requerida", "Por favor selecciona al menos un insumo afectado por la novedad.", "warning");
      return;
    }

    if (incidentReasonPreset === "Otro motivo" && !incidentCustomDetail.trim()) {
      showAlert("Detalle requerido", "Por favor escribe el motivo o detalle de la novedad.", "warning");
      return;
    }

    setIsSavingIncident(true);
    try {
      const motivoFinal = incidentReasonPreset === "Otro motivo"
        ? (incidentCustomDetail.trim() || "No se compró por motivo no especificado")
        : incidentReasonPreset;

      await addPurchaseOrderIncident(activeIncidentOrder.id, {
        motivo: motivoFinal,
        detalle: incidentReasonPreset === "Otro motivo" ? "" : incidentCustomDetail.trim(),
        afectaTodoElPedido: incidentScope === "all",
        itemIdsAfectados: incidentScope === "all" ? (activeIncidentOrder.items || []).map(i => i.id) : selectedIncidentItemIds,
        usuario: user?.displayName || user?.name || user?.email || "Usuario Bodega",
        rol: userRole || "bodega"
      });

      setIncidentModalVisible(false);
      showAlert(
        "Novedad Registrada",
        "La novedad ha sido registrada exitosamente y se reflejará en las incidencias del Dashboard.",
        "success"
      );
    } catch (e) {
      console.error("Error guardando novedad:", e);
      showAlert("Error", "No se pudo registrar la novedad. Por favor intenta nuevamente.", "danger");
    } finally {
      setIsSavingIncident(false);
    }
  };

  const openOptionsModal = (order) => {
    setActiveOptionsOrder(order);
    setOptionsModalVisible(true);
  };

  const handleShareOrder = async (order) => {
    const grouped = {};
    order.items.forEach(i => {
      const invIng = inventory.find(inv => String(inv.id) === String(i.ingredientId));
      const supplierName = (invIng?.supplier || "SIN PROVEEDOR").toUpperCase();
      if (!grouped[supplierName]) grouped[supplierName] = [];
      grouped[supplierName].push(`${i.name}: ${i.orderedQty} ${i.unit}`);
    });

    let textToShare = "";
    Object.keys(grouped).forEach((supplier, index) => {
      if (index > 0) textToShare += "\n\n";
      textToShare += `${supplier}\n`;
      textToShare += grouped[supplier].join("\n");
    });

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Pedido',
          text: textToShare,
        });
      } catch (err) {
        console.log("Share failed", err);
      }
    } else {
      handleCopyOrder(order);
    }
  };

  const [activeMessageOrder, setActiveMessageOrder] = useState(null);
  const [newMessageText, setNewMessageText] = useState("");

  // Formulario para nueva orden
  const [newOrder, setNewOrder] = useState({
    supplier: "",
    items: [],
    notes: "",
  });
  const [orderArea, setOrderArea] = useState("");
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [orderSaveError, setOrderSaveError] = useState("");
  const savingOrderLockRef = useRef(false);
  const orderSubmissionIdRef = useRef(null);
  const draftHydratedRef = useRef(false);

  const orderDraftKey = useMemo(
    () => `sucre_sale_order_draft_${(user?.email || "anon").toLowerCase().trim()}`,
    [user?.email]
  );

  // Restaurar borrador de pedido tras recarga accidental
  useEffect(() => {
    if (draftHydratedRef.current) return;
    draftHydratedRef.current = true;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const raw = window.localStorage.getItem(orderDraftKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && ((parsed.items && parsed.items.length > 0) || (parsed.supplier && parsed.supplier.trim()))) {
            setNewOrder({
              supplier: parsed.supplier || "",
              items: Array.isArray(parsed.items) ? parsed.items : [],
              notes: parsed.notes || "",
            });
            setSearchProveedor(parsed.supplier || "");
            if (normalizeOperationalArea(parsed.orderArea)) {
              setOrderArea(normalizeOperationalArea(parsed.orderArea));
            }
            if (parsed.modalVisible) {
              setModalVisible(true);
            }
          }
        }
      }
    } catch (e) {
      console.warn("No se pudo restaurar borrador de pedido:", e);
    }
  }, [orderDraftKey]);

  // Persistir borrador mientras el usuario arma un pedido nuevo
  useEffect(() => {
    if (isEditing) return;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const hasContent =
          Boolean(newOrder.supplier && newOrder.supplier.trim()) ||
          (newOrder.items && newOrder.items.length > 0) ||
          Boolean(newOrder.notes && newOrder.notes.trim());
        if (hasContent) {
          window.localStorage.setItem(
            orderDraftKey,
            JSON.stringify({
              supplier: newOrder.supplier,
              items: newOrder.items,
              notes: newOrder.notes,
              orderArea,
              modalVisible,
              updatedAt: new Date().toISOString(),
            })
          );
        } else {
          window.localStorage.removeItem(orderDraftKey);
        }
      }
    } catch (e) {
      console.warn("No se pudo guardar borrador de pedido:", e);
    }
  }, [newOrder, orderArea, modalVisible, isEditing, orderDraftKey]);

  const uniqueSuppliers = useMemo(() => {
    const suppliers = inventory.map(i => i.supplier).filter(Boolean);
    return [...new Set(suppliers)].sort();
  }, [inventory]);

  const filteredInventoryForOrder = useMemo(() => {
    if (!newOrder.supplier) return [];
    return inventory.filter(i => i.supplier === newOrder.supplier);
  }, [inventory, newOrder.supplier]);

  const [selectedIngredient, setSelectedIngredient] = useState("");
  const [selectedUnit, setSelectedUnit] = useState("");
  const [selectedQty, setSelectedQty] = useState("");
  
  const [searchProveedor, setSearchProveedor] = useState("");
  const [showProveedorDropdown, setShowProveedorDropdown] = useState(false);

  const filteredProveedores = useMemo(() => {
    return uniqueSuppliers.filter(prov =>
      prov.toLowerCase().includes(searchProveedor.toLowerCase())
    );
  }, [uniqueSuppliers, searchProveedor]);

  // Sync search input when opening modal
  React.useEffect(() => {
    if (modalVisible) {
      setSearchProveedor(newOrder.supplier || "");
      setShowProveedorDropdown(false);
    }
  }, [modalVisible]);

  // Estado para las recepciones parciales (cantidades ingresadas en el modal)
  const [receiveData, setReceiveData] = useState({});
  const [receiveNotes, setReceiveNotes] = useState("");
  const [hasIncidence, setHasIncidence] = useState(false);

  
  const handleRemoveItemFromOrder = (id) => {
    orderSubmissionIdRef.current = null;
    setNewOrder((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== id),
    }));
  };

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

    const cleanCost = 0;

    const ing = inventory.find((i) => String(i.id) === String(selectedIngredient));
    if (!ing) {
      showAppAlert("Insumo No Encontrado", `No se encontró el insumo con ID ${selectedIngredient} en el inventario.`);
      return;
    }

    const itemArea = normalizeOperationalArea(orderArea) || resolveExplicitUserArea({
      selectedArea,
      role,
      userData: currentUserData,
    });
    orderSubmissionIdRef.current = null;
    setOrderSaveError("");

    setNewOrder((prev) => {
      const existingItemIndex = prev.items.findIndex(i => String(i.ingredientId) === String(ing.id));
      if (existingItemIndex >= 0) {
        const updatedItems = [...prev.items];
        updatedItems[existingItemIndex] = {
          ...updatedItems[existingItemIndex],
          orderedQty: updatedItems[existingItemIndex].orderedQty + cleanQty,
          ...(itemArea ? { area: updatedItems[existingItemIndex].area || itemArea } : {}),
        };
        return {
          ...prev,
          items: updatedItems
        };
      } else {
        return {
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
              ...(itemArea ? { area: itemArea } : {}),
            },
          ],
        };
      }
    });

    // Resetear form de item
    setSelectedIngredient("");
    setSelectedUnit("");
    setSelectedQty("");
  };

  const currentOrderInList = purchases.find((p) => p.id === activeMessageOrder?.id);
  const currentMessages = currentOrderInList?.messages || activeMessageOrder?.messages || [];

  const clearOrderDraftStorage = () => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(orderDraftKey);
      }
    } catch (_) {
      // ignore storage cleanup errors
    }
  };

  const openCreateModal = () => {
    setIsEditing(false);
    setEditingOrderId(null);
    setOrderSaveError("");
    orderSubmissionIdRef.current = null;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const raw = window.localStorage.getItem(orderDraftKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && ((parsed.items && parsed.items.length > 0) || (parsed.supplier && parsed.supplier.trim()))) {
            setNewOrder({
              supplier: parsed.supplier || "",
              items: Array.isArray(parsed.items) ? parsed.items : [],
              notes: parsed.notes || "",
            });
            setSearchProveedor(parsed.supplier || "");
            setOrderArea(
              normalizeOperationalArea(parsed.orderArea) ||
                getInitialSelectableArea({ selectedArea, role, userData: currentUserData })
            );
            setModalVisible(true);
            return;
          }
        }
      }
    } catch (_) {
      // Continuar con formulario limpio si el borrador es inválido
    }
    setSearchProveedor("");
    setNewOrder({ supplier: "", items: [], notes: "" });
    setOrderArea(getInitialSelectableArea({ selectedArea, role, userData: currentUserData }));
    setModalVisible(true);
  };

  const openEditModal = (order) => {
    setIsEditing(true);
    setEditingOrderId(order.id);
    setOrderSaveError("");
    orderSubmissionIdRef.current = null;
    setSearchProveedor(order.supplier || "");
    setNewOrder({ supplier: order.supplier, items: [...order.items], notes: order.notes || "" });
    const existingArea =
      normalizeOperationalArea(order.area) ||
      getInitialSelectableArea({ selectedArea, role, userData: currentUserData });
    setOrderArea(existingArea);
    setModalVisible(true);
  };

  const handleCancelOrderModal = () => {
    if (isSavingOrder) return;
    setOrderSaveError("");
    if (!isEditing) {
      clearOrderDraftStorage();
      setNewOrder({ supplier: "", items: [], notes: "" });
      setSearchProveedor("");
    }
    setModalVisible(false);
  };

  const handleSendMessage = () => {
    if (!newMessageText.trim() || !activeMessageOrder) return;
    const msg = {
      id: `${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      text: newMessageText.trim(),
      senderRole: role || "admin",
      senderEmail: user?.email || "Usuario",
      timestamp: new Date().toISOString(),
    };
    addPurchaseOrderMessage(activeMessageOrder.id, msg);
    setNewMessageText("");
  };

  const handleSaveOrder = async () => {
    if (isSavingOrder || savingOrderLockRef.current) return;

    if (!newOrder.supplier.trim()) {
      const msg = "Debe ingresar el nombre del proveedor.";
      setOrderSaveError(msg);
      showAppAlert("Proveedor Requerido", msg, "warning");
      return;
    }
    if (newOrder.items.length === 0) {
      const msg = "Debe agregar al menos un insumo a la orden de compra.";
      setOrderSaveError(msg);
      showAppAlert("Sin Insumos", msg, "warning");
      return;
    }

    const resolvedArea =
      normalizeOperationalArea(orderArea) ||
      resolveExplicitUserArea({ selectedArea, role, userData: currentUserData });

    const allItemsHaveArea = newOrder.items.every((i) =>
      Boolean(normalizeOperationalArea(i.area))
    );

    if (!resolvedArea && (!isEditing || !allItemsHaveArea)) {
      const msg = "Debe seleccionar explícitamente el área (Cocina o Barra) antes de guardar el pedido.";
      setOrderSaveError(msg);
      showAppAlert("Área Requerida", msg, "warning");
      return;
    }

    if (!orderSubmissionIdRef.current) {
      orderSubmissionIdRef.current = `po_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    }

    setOrderSaveError("");
    savingOrderLockRef.current = true;
    setIsSavingOrder(true);

    try {
      const preparedItems = newOrder.items.map((item) => ({
        ...item,
        area: normalizeOperationalArea(item.area) || resolvedArea,
      }));

      if (isEditing) {
        await updatePurchaseOrder(
          editingOrderId,
          "Pendiente",
          preparedItems,
          newOrder.notes,
          newOrder.supplier
        );
      } else {
        const order = {
          id: `PO-${Date.now()}`,
          submissionId: orderSubmissionIdRef.current,
          supplier: newOrder.supplier,
          date: new Date().toISOString(),
          status: "Pendiente",
          area: resolvedArea,
          items: preparedItems,
          notes: newOrder.notes || "",
          createdBy: user?.email || "unknown",
          createdByRole: role || "unknown",
          createdByName: user?.displayName || user?.email || "Usuario",
        };
        await addPurchaseOrder(order);
      }

      // Solo confirmar y limpiar cuando Firestore haya confirmado el guardado
      if (!isEditing) {
        clearOrderDraftStorage();
      }
      orderSubmissionIdRef.current = null;
      setModalVisible(false);
      setNewOrder({ supplier: "", items: [], notes: "" });
      setSearchProveedor("");
      showAppAlert(
        "Pedido Guardado",
        isEditing
          ? "Los cambios del pedido se guardaron correctamente."
          : `Pedido registrado y confirmado para ${(resolvedArea || "").toUpperCase()}.`,
        "success"
      );
    } catch (err) {
      console.error("Error guardando pedido:", err);
      const errMsg =
        err?.message ||
        "No se pudo guardar el pedido en Firestore. Sus productos se mantienen en el formulario para reintentar.";
      setOrderSaveError(errMsg);
      showAppAlert("Error al Guardar Pedido", errMsg, "danger");
    } finally {
      savingOrderLockRef.current = false;
      setIsSavingOrder(false);
    }
  };


  const openReceiveModal = (order) => {
    if (isBodega) {
      showAlert(
        "Acceso Restringido",
        "Los usuarios con rol Bodega no pueden registrar productos como recibidos. La recepción física en almacén debe ser registrada por Cocina, Barra o Administración.",
        "warning"
      );
      return;
    }
    setActivePurchase(order);
    setReceiveNotes(order.notes || "");
    setHasIncidence(order.status === "Recibido con Incidencia");

    // Pre-poblar el modal con las cantidades faltantes por defecto
    receptionIdRef.current = `rec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    const initialReceiveData = {};
    order.items.forEach((item) => {
      if (isItemVisibleForUser(item)) {
        const remaining = item.orderedQty - item.receivedQty;
        if (remaining > 0) {
          initialReceiveData[item.id] = String(remaining);
        }
      }
    });

    setReceiveData(initialReceiveData);
    setReceiveModalVisible(true);
  };

  const handleReceiveItems = async () => {
    if (isReceiving) return;
    if (isBodega) {
      showAlert("Acceso Restringido", "Los usuarios con rol Bodega no pueden registrar productos como recibidos.", "danger");
      return;
    }
    const parseNumber = (val) => {
      if (!val) return 0;
      const clean = String(val).replace(',', '.');
      const parsed = parseFloat(clean);
      return isNaN(parsed) ? 0 : parsed;
    };

    let anyReceived = false;
    const deltas = {};

    try {
      activePurchase.items.forEach((item) => {
        if (!isItemVisibleForUser(item)) return;
        const receivingNow = parseNumber(receiveData[item.id]);

        if (receivingNow > 0) {
          anyReceived = true;
          // Costo proporcional a la cantidad recibida
          const proportionalCost = (item.cost / item.orderedQty) * receivingNow;
          
          deltas[item.id] = {
            receivingNow,
            proportionalCost,
            ingredientId: item.ingredientId,
            unit: item.unit
          };
        }
      });
    } catch (e) {
      showAlert("Error al recibir insumos", e.message || "Ocurrió un error en la conversión de unidades.", "danger");
      return;
    }

    if (!anyReceived && !hasIncidence && !receiveNotes.trim()) {
      showAlert("Atención", "No se ingresó ninguna cantidad ni observación de incidencia.", "warning");
      return;
    }

    // Generar un ID único de recepción para garantizar la idempotencia del lado del servidor
    const receptionId = receptionIdRef.current;
    const trimmedNotes = receiveNotes.trim();

    const userDetails = {
      email: user?.email || "",
      name: user?.displayName || user?.email || (role === 'super_admin' ? 'Eduardo Abad' : 'Staff'),
      role: userRole
    };

    setIsReceiving(true);
    try {
      await receiveItemsInOrder(
        activePurchase.id, 
        deltas, 
        userDetails, 
        trimmedNotes, 
        hasIncidence, 
        receptionId
      );
      
      setReceiveModalVisible(false);
      showAlert(
        hasIncidence ? "Recibido con Incidencia" : "Stock actualizado exitosamente",
        hasIncidence
          ? "Recepción registrada con incidencia y observaciones guardadas."
          : "El inventario ha sido actualizado con las cantidades recibidas.",
        hasIncidence ? "warning" : "success"
      );
    } catch (e) {
      console.error("Error confirmando recepción:", e);
      showAlert("Error", "Ocurrió un error al guardar la recepción. Intente nuevamente.", "danger");
    } finally {
      setIsReceiving(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "Completado":
        return styles.statusCompletado;
      case "Parcial":
      case "Incompleto":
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

  const handleCopyOrder = async (order) => {
    const grouped = {};
    order.items.forEach(i => {
      const invIng = inventory.find(inv => String(inv.id) === String(i.ingredientId));
      const supplierName = (invIng?.supplier || "SIN PROVEEDOR").toUpperCase();
      if (!grouped[supplierName]) grouped[supplierName] = [];
      grouped[supplierName].push(`${i.name}: ${i.orderedQty} ${i.unit}`);
    });

    let textToCopy = "";
    Object.keys(grouped).forEach((supplier, index) => {
      if (index > 0) textToCopy += "\n\n";
      textToCopy += `${supplier}\n`;
      textToCopy += grouped[supplier].join("\n");
    });

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const textArea = document.createElement("textarea");
        textArea.value = textToCopy;
        textArea.style.position = "absolute";
        textArea.style.left = "-999999px";
        document.body.prepend(textArea);
        textArea.select();
        try {
          document.execCommand('copy');
        } catch (error) {
          console.error(error);
        } finally {
          textArea.remove();
        }
      }
      showAppAlert("Éxito", "Pedido copiado ✓", "success");
    } catch (err) {
      showAppAlert("Error", "No se pudo copiar el texto", "danger");
    }
  };

  const getRoleColor = (role) => {
    if (!role) return '#cccccc';
    const r = role.toLowerCase();
    if (r === 'cocina') return '#FF8C42';
    if (r === 'barra' || r === 'salon') return '#4472C4';
    return '#cccccc';
  };

  const renderOrder = ({ item }) => {
    const createdAt = new Date(item.date || item.timestamp || Date.now());
    const hora = createdAt.toLocaleTimeString('es-ES', { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
    const dateLabel = formatOperativeDateLabel(item.operativeDate || item.date || item.timestamp);
    
    // Agrupar items por rol
    // Agrupar items por área (Cocina o Barra)
    const itemsByRole = item.items.reduce((acc, i) => {
      let effectiveArea = normalizeOperationalArea(i.area);

      if (!effectiveArea) {
        effectiveArea =
          normalizeOperationalArea(i.createdByRole) ||
          getCorrectRole(i.createdByName, i.createdByRole);
      }

      if (effectiveArea !== "barra" && effectiveArea !== "cocina") {
        effectiveArea = "cocina";
      }

      if (!acc[effectiveArea]) acc[effectiveArea] = [];
      acc[effectiveArea].push(i);
      return acc;
    }, {});

    return (
      <View style={[styles.card, { borderLeftWidth: 6, borderLeftColor: '#d1d5db', paddingLeft: 12 }]}>
        <View style={styles.cardHeader}>
          <View style={{ flexDirection: "row", alignItems: "center", flex: 1, marginRight: 10, flexWrap: "wrap" }}>
            <Text style={[styles.orderId, { flexShrink: 1 }]} numberOfLines={1} ellipsizeMode="tail">
              Pedido {item.supplier} · {dateLabel} {hora} <Text style={{fontWeight: 'normal', fontSize: 13}}>   [{item.items.length} insumos]</Text>
            </Text>
            
            <View style={[styles.badge, getStatusColor(item.status), { marginLeft: 8, flexShrink: 0, marginBottom: 4, marginTop: 4 }]}>
              <Text style={styles.badgeText}>{item.status.toUpperCase()}</Text>
            </View>
          </View>
          <TouchableOpacity onPress={() => openOptionsModal(item)} style={{ padding: 8 }}>
            <Text style={{ fontSize: 22, color: '#6b7280', fontWeight: 'bold' }}>⋮</Text>
          </TouchableOpacity>
        </View>
        
        {item.receivedByName && item.receivedAt && (
          <Text style={styles.receivedInfoText}>
            📍 Recibido por: {item.receivedByName} a las {
              item.receivedAt?.toDate 
                ? item.receivedAt.toDate().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) 
                : new Date(item.receivedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
            }
          </Text>
        )}
        
      <View style={styles.itemsContainer}>
        {Object.entries(itemsByRole).map(([role, roleItems]) => {
          const roleCol = getRoleColor(role);
          return (
            <View key={role} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                <View style={{
                  backgroundColor: roleCol,
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  marginRight: 6
                }} />
                <Text style={{ fontWeight: 'bold', color: roleCol, textTransform: 'uppercase', fontSize: 12 }}>
                  {role}
                </Text>
              </View>
              {roleItems.map((i) => {
                const isComplete = i.receivedQty >= i.orderedQty;
                return (
                  <View key={i.id} style={styles.itemRow}>
                    <Text
                      style={[
                        styles.itemName, 
                        isComplete && styles.itemCompleteText, 
                        { paddingLeft: 18 },
                        i.isPreviousPending && !isComplete && { color: '#dc2626', fontWeight: 'bold' }
                      ]}
                    >
                      • {i.name}: {i.receivedQty} / {i.orderedQty} {i.unit}
                    </Text>
                    {i.isPreviousPending && !isComplete && (
                      <Text style={{ fontSize: 10, color: '#dc2626', paddingLeft: 24, marginTop: 2, fontWeight: 'bold' }}>
                        Pendiente compra anterior
                      </Text>
                    )}
                    
                    {/* Issues / Novedades para este item */}
                    {(() => {
                      const itemMessages = (item.issueMessages || []).filter(msg => msg.itemId === i.id && (!msg.type || msg.type !== 'resolved'));
                      const itemStatus = item.issueStatus?.[i.id] || (String(i.id).includes('.') ? (() => {
                        const parts = String(i.id).split('.');
                        let curr = item.issueStatus;
                        for (const part of parts) {
                          if (!curr) return null;
                          curr = curr[part];
                        }
                        return curr;
                      })() : null);
                      const isResolved = itemStatus?.status === 'resolved';
                      const isReplying = activeIssueReply.orderId === item.id && activeIssueReply.itemId === i.id;
                      
                      return (
                        <View style={{ paddingLeft: 12, marginTop: 4, marginBottom: 8, width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
                          {itemMessages.map(msg => (
                            <View key={msg.id} style={{ marginBottom: 6, width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
                              <View style={{ backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fef3c7', padding: 8, borderRadius: 8, width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
                                <Text style={{ fontSize: 10, color: '#92400e', fontWeight: 'bold', flexWrap: 'wrap', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
                                  {msg.createdByName} · {msg.createdByRole} · {new Date(msg.createdAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                                </Text>
                                <Text style={{ fontSize: 12, color: '#1f2937', marginTop: 3, lineHeight: 17, flexWrap: 'wrap', wordBreak: 'break-word', overflowWrap: 'anywhere', width: '100%', maxWidth: '100%' }}>
                                  "{msg.texto}"
                                </Text>
                              </View>
                            </View>
                          ))}
                          
                          {isResolved && (
                            <Text style={{ color: '#16a34a', fontWeight: 'bold', fontSize: 11, marginTop: 4 }}>🟢 RESUELTO</Text>
                          )}
                          
                          {!isResolved && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                              {!isReplying ? (
                                <>
                                  <TouchableOpacity 
                                    onPress={() => {
                                      pendingMsgIdRef.current = {
                                        id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6),
                                        createdAt: new Date().toISOString()
                                      };
                                      setActiveIssueReply({ orderId: item.id, itemId: i.id, itemName: i.name });
                                    }}
                                    style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff3cd', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, marginRight: 8, borderWidth: 1, borderColor: '#ffe69c' }}
                                  >
                                    <Text style={{ fontSize: 11, color: '#856404', fontWeight: 'bold' }}>⚠️ Novedad</Text>
                                  </TouchableOpacity>
                                  {itemMessages.length > 0 && !isBodega && (
                                    <TouchableOpacity 
                                      onPress={async () => {
                                        if (isSubmittingIssue || isBodega) return;
                                        setIsSubmittingIssue(true);
                                        try {
                                          await resolvePurchaseOrderIssue(item.id, i.id);
                                        } catch (err) {
                                          showAlert("Acceso Restringido", err.message || "Los usuarios con rol Bodega no pueden marcar novedades como resueltas.", "warning");
                                        } finally {
                                          setIsSubmittingIssue(false);
                                        }
                                      }}
                                      disabled={isSubmittingIssue}
                                      style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#d1fae5', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: '#a7f3d0', opacity: isSubmittingIssue ? 0.5 : 1 }}
                                    >
                                      <Text style={{ fontSize: 11, color: '#065f46', fontWeight: 'bold' }}>✓ Resolver</Text>
                                    </TouchableOpacity>
                                  )}
                                </>
                              ) : (
                                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                                  <TextInput
                                    style={{ flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d1d5db', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12 }}
                                    placeholder="Escribe el problema o respuesta..."
                                    value={issueReplyText}
                                    onChangeText={setIssueReplyText}
                                    autoFocus
                                    editable={!isSubmittingIssue}
                                  />
                                  <TouchableOpacity 
                                    onPress={async () => {
                                      if (issueReplyText.trim() && !isSubmittingIssue) {
                                        setIsSubmittingIssue(true);
                                        try {
                                          if (!pendingMsgIdRef.current) {
                                            pendingMsgIdRef.current = {
                                              id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6),
                                              createdAt: new Date().toISOString()
                                            };
                                          }
                                          const msgId = pendingMsgIdRef.current.id;
                                          const createdAt = pendingMsgIdRef.current.createdAt;
                                          await addPurchaseOrderIssueMessage(msgId, createdAt, item.id, i.id, i.name, issueReplyText.trim(), role);
                                          
                                          // Only clear on absolute success
                                          pendingMsgIdRef.current = null;
                                          setIssueReplyText("");
                                          setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                        } catch (e) {
                                          console.error("Failed to send issue message:", e);
                                        } finally {
                                          setIsSubmittingIssue(false);
                                        }
                                      }
                                    }}
                                    disabled={isSubmittingIssue}
                                    style={{ marginLeft: 6, backgroundColor: '#3b82f6', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4, opacity: isSubmittingIssue ? 0.5 : 1 }}
                                  >
                                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>Enviar</Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity 
                                    onPress={() => {
                                      if (!isSubmittingIssue) {
                                        pendingMsgIdRef.current = null;
                                        setIssueReplyText("");
                                        setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                      }
                                    }}
                                    disabled={isSubmittingIssue}
                                    style={{ marginLeft: 6, backgroundColor: '#e5e7eb', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4, opacity: isSubmittingIssue ? 0.5 : 1 }}
                                  >
                                    <Text style={{ color: '#4b5563', fontSize: 11, fontWeight: 'bold' }}>X</Text>
                                  </TouchableOpacity>
                                </View>
                              )}
                            </View>
                          )}
                        </View>
                      );
                    })()}
                  </View>
                );
              })}
            </View>
          );
        })}
      </View>

      {item.notes ? (
        <View style={styles.notesContainer}>
          <Text style={styles.notesTitle}>⚠️ Observación / Sustitución / Incidencia:</Text>
          <Text style={styles.notesText}>{item.notes}</Text>
        </View>
      ) : null}

      {item.novedades && item.novedades.length > 0 ? (
        <View style={styles.novedadesOrderBanner}>
          <Text style={styles.novedadesOrderBannerTitle}>📢 Novedades registradas ({item.novedades.length}):</Text>
          {item.novedades.map((nov, idx) => (
            <View key={nov.id || idx} style={styles.novedadOrderItem}>
              <Text style={styles.novedadOrderItemText}>• {nov.texto || nov.motivo}</Text>
              <Text style={styles.novedadOrderItemMeta}>
                Por {nov.usuario || "Bodega"} ({nov.rol || "bodega"}) {nov.fecha ? `· ${new Date(nov.fecha).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : ''}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {["pendiente", "parcial", "incompleto", "recibido con incidencia"].includes((item.status || "").toLowerCase()) && (
        <View style={styles.orderActionsRow}>
          {isBodega ? (
            <TouchableOpacity
              style={styles.incidentActionBtnFull}
              onPress={() => openIncidentModal(item)}
            >
              <Text style={styles.incidentActionBtnFullText}>⚠️ Reportar Novedad / Incidencia</Text>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity
                style={styles.incidentActionBtn}
                onPress={() => openIncidentModal(item)}
              >
                <Text style={styles.incidentActionBtnText}>⚠️ Novedad</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.receiveBtnFlex}
                onPress={() => openReceiveModal(item)}
              >
                <Text style={styles.receiveBtnText}>Registrar Recepción</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}
    </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>Pedidos de Compra</Text>
        </View>
        <View style={styles.headerActionsContainer}>
          {!isBodega && (
            <>
              <TouchableOpacity
                style={styles.pasteListHeaderBtn}
                onPress={() => setPasteModalVisible(true)}
              >
                <Text style={styles.pasteListHeaderBtnText}>📋 Pegar Lista</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.newOrderHeaderBtn}
                onPress={openCreateModal}
              >
                <Text style={styles.newOrderHeaderBtnText}>+ Nueva Compra / Pedido</Text>
              </TouchableOpacity>
            </>
          )}
          
          <TouchableOpacity
            style={styles.cartHeaderBtn}
            onPress={() => setCartModalVisible(true)}
          >
            <Text style={styles.cartHeaderBtnText}>
              🛒 Lista {effectiveRole.toUpperCase()} {(cart?.items?.length || 0) > 0 ? `(${cart.items.length})` : ""}
            </Text>
          </TouchableOpacity>

          {isSuperAdmin && (
            <TouchableOpacity
              style={styles.deleteAllBtn}
              onPress={() => setDeleteAllModalVisible(true)}
            >
              <Text style={styles.deleteAllBtnText}>Vaciar Todo</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
        <TextInput
          style={{
            backgroundColor: "#ffffff",
            borderRadius: 8,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderWidth: 1,
            borderColor: "#d1d5db",
            fontSize: 14,
            color: "#1f2937",
          }}
          placeholder="🔍 Buscar insumo en pedidos..."
          placeholderTextColor="#9ca3af"
          value={searchTerm}
          onChangeText={setSearchTerm}
        />
      </View>

      <FlatList
        data={filteredPurchases}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            {searchTerm.trim() ? `No se encontraron pedidos con "${searchTerm}"` : "No hay pedidos de compra activos."}
          </Text>
        }
        renderItem={renderOrder}
      />

      {!isBodega && (
      <TouchableOpacity
        style={styles.fab}
        onPress={openCreateModal}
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
            <Text style={styles.modalTitle}>{isEditing ? 'Editar Pedido' : 'Nuevo Pedido de Compra'}</Text>
            
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 20 }}>
              <Text style={styles.label}>Área del Pedido *</Text>
              {canChooseOrderArea || !orderArea ? (
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                  <TouchableOpacity
                    style={{
                      flex: 1,
                      paddingVertical: 10,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: orderArea === 'cocina' ? '#d97706' : '#d1d5db',
                      backgroundColor: orderArea === 'cocina' ? '#fef3c7' : '#f8fafc',
                      alignItems: 'center',
                    }}
                    disabled={isSavingOrder}
                    onPress={() => {
                      setOrderArea('cocina');
                      setOrderSaveError('');
                      if (!isEditing) {
                        setNewOrder((prev) => ({
                          ...prev,
                          items: (prev.items || []).map((it) => ({ ...it, area: 'cocina' })),
                        }));
                      }
                    }}
                  >
                    <Text style={{ fontWeight: '700', fontSize: 13, color: orderArea === 'cocina' ? '#92400e' : '#475569' }}>
                      🍳 Cocina
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{
                      flex: 1,
                      paddingVertical: 10,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: orderArea === 'barra' ? '#2563eb' : '#d1d5db',
                      backgroundColor: orderArea === 'barra' ? '#dbeafe' : '#f8fafc',
                      alignItems: 'center',
                    }}
                    disabled={isSavingOrder}
                    onPress={() => {
                      setOrderArea('barra');
                      setOrderSaveError('');
                      if (!isEditing) {
                        setNewOrder((prev) => ({
                          ...prev,
                          items: (prev.items || []).map((it) => ({ ...it, area: 'barra' })),
                        }));
                      }
                    }}
                  >
                    <Text style={{ fontWeight: '700', fontSize: 13, color: orderArea === 'barra' ? '#1e40af' : '#475569' }}>
                      ☕ Barra
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={{
                  alignSelf: 'flex-start',
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 8,
                  marginBottom: 14,
                  backgroundColor: orderArea === 'barra' ? '#dbeafe' : '#fef3c7',
                  borderWidth: 1,
                  borderColor: orderArea === 'barra' ? '#93c5fd' : '#fde68a',
                }}>
                  <Text style={{
                    fontSize: 12,
                    fontWeight: '800',
                    color: orderArea === 'barra' ? '#1e40af' : '#92400e',
                  }}>
                    {orderArea === 'barra' ? '☕ ÁREA: BARRA' : '🍳 ÁREA: COCINA'}
                  </Text>
                </View>
              )}

              <Text style={styles.label}>Proveedor</Text>
              <View style={{ position: 'relative', zIndex: 3000, marginBottom: 12 }}>
                <TextInput
                  style={[styles.input, { marginBottom: 0 }]}
                  placeholder="Buscar proveedor..."
                  value={searchProveedor}
                  onChangeText={(t) => {
                    setSearchProveedor(t);
                    if (!showProveedorDropdown) setShowProveedorDropdown(true);
                    if (t !== newOrder.supplier) {
                      setNewOrder({ ...newOrder, supplier: t });
                    }
                  }}
                  onFocus={() => setShowProveedorDropdown(true)}
                  onBlur={() => setTimeout(() => setShowProveedorDropdown(false), 200)}
                  onSubmitEditing={() => {
                    if (filteredProveedores.length > 0) {
                      setNewOrder({ ...newOrder, supplier: filteredProveedores[0] });
                      setSearchProveedor(filteredProveedores[0]);
                      setShowProveedorDropdown(false);
                    }
                  }}
                />
                
                {showProveedorDropdown && (
                  <View style={{
                    position: 'absolute',
                    top: 50,
                    left: 0,
                    right: 0,
                    backgroundColor: '#fff',
                    borderWidth: 1,
                    borderColor: '#d1d5db',
                    borderRadius: 10,
                    maxHeight: 180,
                    zIndex: 4000,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.1,
                    shadowRadius: 10,
                    elevation: 5,
                    overflow: 'hidden'
                  }}>
                    <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                      {filteredProveedores.length > 0 ? (
                        filteredProveedores.map(prov => (
                          <TouchableOpacity
                            key={prov}
                            style={{ padding: 14, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' }}
                            onPress={() => {
                              setNewOrder({ ...newOrder, supplier: prov });
                              setSelectedIngredient("");
                              setSearchProveedor(prov);
                              setShowProveedorDropdown(false);
                            }}
                          >
                            <Text style={{ fontSize: 14, color: '#374151' }}>{prov}</Text>
                          </TouchableOpacity>
                        ))
                      ) : (
                        <View style={{ padding: 14 }}>
                          <Text style={{ fontSize: 14, color: '#9ca3af' }}>Sin resultados</Text>
                        </View>
                      )}
                    </ScrollView>
                  </View>
                )}
              </View>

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
                    {filteredInventoryForOrder.map((item) => (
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
                  <View style={{ maxHeight: 120, overflow: 'auto' }}>
                    
                    {newOrder.items.map((item) => (
                      <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <Text style={styles.orderListItem}>
                          • {item.orderedQty} {item.unit} de {item.name}
                        </Text>
                        <TouchableOpacity onPress={() => handleRemoveItemFromOrder(item.id)}>
                          <Text style={{ color: '#ef4444', fontWeight: 'bold' }}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    ))}

                  </View>
                </View>
              )}

              <Text style={styles.label}>Notas / Sustitución de marca (Opcional)</Text>
              <TextInput
                style={[styles.input, { minHeight: 60, textAlignVertical: "top" }]}
                multiline
                numberOfLines={3}
                value={newOrder.notes || ""}
                onChangeText={(t) => setNewOrder({ ...newOrder, notes: t })}
                placeholder='Ej. "No encontré marca X, llevé marca Y"'
              />

              {orderSaveError ? (
                <View style={{
                  backgroundColor: '#fef2f2',
                  borderWidth: 1,
                  borderColor: '#fca5a5',
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 14,
                }}>
                  <Text style={{ color: '#b91c1c', fontSize: 13, fontWeight: '700' }}>
                    ⚠️ {orderSaveError}
                  </Text>
                </View>
              ) : null}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.cancelBtn, isSavingOrder && { opacity: 0.6 }]}
                  onPress={handleCancelOrderModal}
                  disabled={isSavingOrder}
                >
                  <Text style={styles.cancelBtnText}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.saveBtn, isSavingOrder && { opacity: 0.6 }]}
                  onPress={handleSaveOrder}
                  disabled={isSavingOrder}
                >
                  <Text style={styles.saveBtnText}>
                    {isSavingOrder
                      ? 'Guardando...'
                      : (isEditing ? 'Guardar Cambios' : 'Crear Pedido')}
                  </Text>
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
                    (i) => i.receivedQty < i.orderedQty && isItemVisibleForUser(i)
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

                <TouchableOpacity 
                  style={{ backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 8, padding: 10, marginBottom: 12, alignItems: 'center' }}
                  onPress={() => {
                    setReceiveModalVisible(false);
                    openIncidentModal(activePurchase);
                  }}
                >
                  <Text style={{ fontSize: 12, color: '#b45309', fontWeight: 'bold', textAlign: 'center' }}>
                    ¿No pudiste comprar algún insumo o el pedido completo? Registrar Novedad aquí →
                  </Text>
                </TouchableOpacity>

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
                    style={[styles.saveBtn, isReceiving && { opacity: 0.7 }]}
                    onPress={handleReceiveItems}
                    disabled={isReceiving}
                  >
                    <Text style={styles.saveBtnText}>
                      {isReceiving ? "Guardando..." : "Confirmar Recepción"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL: BUZÓN DE MENSAJES */}
      <Modal visible={messagesModalVisible} animationType="slide" transparent={true}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: '80%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 }}>
              <Text style={styles.modalTitle}>💬 Buzón de Mensajes</Text>
              <TouchableOpacity onPress={() => setMessagesModalVisible(false)}>
                <Text style={{ fontSize: 20, color: '#6b7280' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1, backgroundColor: '#f9fafb', borderRadius: 8, padding: 10, marginBottom: 15 }}>
              {currentMessages.length === 0 ? (
                <Text style={{ textAlign: 'center', color: '#9ca3af', marginTop: 20 }}>No hay mensajes en este pedido.</Text>
              ) : (
                currentMessages.map((msg) => {
                  const isMe = msg.senderEmail === user?.email;
                  return (
                    <View key={msg.id} style={{
                      alignSelf: isMe ? 'flex-end' : 'flex-start',
                      backgroundColor: isMe ? '#dbeafe' : '#ffffff',
                      borderColor: isMe ? '#bfdbfe' : '#e5e7eb',
                      borderWidth: 1,
                      borderRadius: 8,
                      padding: 10,
                      marginBottom: 10,
                      maxWidth: '85%'
                    }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ fontWeight: 'bold', fontSize: 12, color: isMe ? '#1d4ed8' : '#374151' }}>
                          {isMe ? "Tú" : (msg.senderEmail === "abadedu38@gmail.com" ? "Eduardo Abad" : msg.senderEmail)}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 14, color: '#111827', lineHeight: 20, wordBreak: 'break-word', overflowWrap: 'anywhere', flexWrap: 'wrap' }}>{msg.text}</Text>
                      <Text style={{ fontSize: 10, color: '#9ca3af', marginTop: 4, textAlign: 'right' }}>
                        {new Date(msg.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                      </Text>
                    </View>
                  )
                })
              )}
            </ScrollView>

            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0, marginRight: 10 }]}
                value={newMessageText}
                onChangeText={setNewMessageText}
                placeholder="Escribir un mensaje..."
                multiline
              />
              <TouchableOpacity
                style={{ backgroundColor: '#2563eb', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 8 }}
                onPress={handleSendMessage}
              >
                <Text style={{ color: 'white', fontWeight: 'bold' }}>Enviar</Text>
              </TouchableOpacity>
            </View>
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

      
      {/* MODAL: REGISTRAR NOVEDAD / INCIDENCIA DE BODEGA */}
      <Modal visible={incidentModalVisible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlayCenter}>
          <View style={[styles.modalContent, { maxHeight: '90%', width: Platform.OS === 'web' ? '92%' : '94%', maxWidth: 520, borderRadius: 16, overflow: 'hidden' }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>⚠️ Registrar Novedad de Compra</Text>
                <Text style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>
                  Pedido: {activeIncidentOrder?.supplier}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIncidentModalVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ paddingHorizontal: 16 }} contentContainerStyle={{ paddingVertical: 12 }}>
              {/* Alcance de la novedad */}
              <Text style={styles.sectionHeadingText}>¿Qué alcance tiene esta novedad?</Text>
              <View style={styles.scopeButtonsRow}>
                <TouchableOpacity
                  style={[styles.scopeBtn, incidentScope === "all" && styles.scopeBtnActive]}
                  onPress={() => {
                    setIncidentScope("all");
                    setSelectedIncidentItemIds((activeIncidentOrder?.items || []).map(i => i.id));
                  }}
                >
                  <Text style={[styles.scopeBtnText, incidentScope === "all" && styles.scopeBtnTextActive]}>
                    📦 Todo el Pedido ({activeIncidentOrder?.items?.length || 0} insumos)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.scopeBtn, incidentScope === "selected" && styles.scopeBtnActive]}
                  onPress={() => setIncidentScope("selected")}
                >
                  <Text style={[styles.scopeBtnText, incidentScope === "selected" && styles.scopeBtnTextActive]}>
                    🔍 Insumos Específicos
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Si es Insumos Específicos, mostrar lista seleccionable */}
              {incidentScope === "selected" && (
                <View style={styles.itemSelectionBox}>
                  <Text style={styles.itemSelectionBoxTitle}>Selecciona los insumos que NO se compraron:</Text>
                  {(activeIncidentOrder?.items || []).map((it) => {
                    const isSelected = selectedIncidentItemIds.includes(it.id);
                    return (
                      <TouchableOpacity
                        key={it.id}
                        style={[styles.selectableItemRow, isSelected && styles.selectableItemRowSelected]}
                        onPress={() => toggleIncidentItemId(it.id)}
                      >
                        <View style={[styles.checkboxBox, isSelected && styles.checkboxBoxChecked]}>
                          {isSelected && <Text style={styles.checkboxCheckmark}>✓</Text>}
                        </View>
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <Text style={[styles.selectableItemName, isSelected && { fontWeight: 'bold', color: '#b91c1c' }]}>
                            {it.name}
                          </Text>
                          <Text style={{ fontSize: 11, color: '#64748b' }}>
                            Pedido: {it.orderedQty} {it.unit}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* Motivo de la novedad */}
              <Text style={[styles.sectionHeadingText, { marginTop: 14 }]}>Motivo de la Novedad / Incidencia:</Text>
              <View style={styles.presetButtonsContainer}>
                {INCIDENT_PRESETS.map((preset) => {
                  const isSelected = incidentReasonPreset === preset;
                  return (
                    <TouchableOpacity
                      key={preset}
                      style={[styles.presetChip, isSelected && styles.presetChipActive]}
                      onPress={() => setIncidentReasonPreset(preset)}
                    >
                      <Text style={[styles.presetChipText, isSelected && styles.presetChipTextActive]}>
                        {preset}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Detalle o aclaración adicional */}
              <Text style={[styles.sectionHeadingText, { marginTop: 14 }]}>
                {incidentReasonPreset === "Otro motivo" ? "Escribe el motivo detallado (*):" : "Detalle o aclaración adicional (opcional):"}
              </Text>
              <TextInput
                style={styles.incidentTextInput}
                multiline
                numberOfLines={3}
                placeholder="Ej. No compré por x motivo: el proveedor no atendió hoy..."
                value={incidentCustomDetail}
                onChangeText={setIncidentCustomDetail}
              />

              <View style={styles.incidentHelpNotice}>
                <Text style={styles.incidentHelpNoticeText}>
                  ℹ️ Esta novedad se guardará en el pedido y aparecerá inmediatamente como incidencia en el Dashboard para conocimiento del Chef y Administradores.
                </Text>
              </View>
            </ScrollView>

            <View style={styles.modalFooterActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setIncidentModalVisible(false)}
                disabled={isSavingIncident}
              >
                <Text style={styles.modalCancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveIncidentBtn, isSavingIncident && { opacity: 0.6 }]}
                onPress={handleSaveIncident}
                disabled={isSavingIncident}
              >
                <Text style={styles.modalSaveIncidentBtnText}>
                  {isSavingIncident ? "Guardando..." : "Guardar Novedad"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL: OPCIONES DE PEDIDO */}
      <Modal visible={optionsModalVisible} animationType="fade" transparent={true}>
        <TouchableOpacity style={styles.modalOverlayCenter} activeOpacity={1} onPress={() => setOptionsModalVisible(false)}>
          <View style={[styles.confirmModalContent, { width: 250, padding: 0, overflow: 'hidden' }]}>
            <TouchableOpacity style={styles.optionItem} onPress={() => { setOptionsModalVisible(false); openIncidentModal(activeOptionsOrder); }}>
              <Text style={[styles.optionItemText, { color: '#d97706', fontWeight: 'bold' }]}>⚠️ Reportar Novedad</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.optionItem} onPress={() => { setOptionsModalVisible(false); setActiveMessageOrder(activeOptionsOrder); setMessagesModalVisible(true); }}>
              <Text style={styles.optionItemText}>💬 Buzón</Text>
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.optionItem} onPress={() => { setOptionsModalVisible(false); handleCopyOrder(activeOptionsOrder); }}>
              <Text style={styles.optionItemText}>📋 Copiar</Text>
            </TouchableOpacity>

            {(!isBodega) && (
              <TouchableOpacity style={styles.optionItem} onPress={() => { setOptionsModalVisible(false); openEditModal(activeOptionsOrder); }}>
                <Text style={styles.optionItemText}>✏️ Editar</Text>
              </TouchableOpacity>
            )}

            {(isSuperAdmin || (isAdmin && activeOptionsOrder?.createdBy === user?.email)) && (
              <TouchableOpacity style={styles.optionItem} onPress={() => { setOptionsModalVisible(false); handleDeleteOrder(activeOptionsOrder.id); }}>
                <Text style={[styles.optionItemText, { color: '#ef4444' }]}>🗑️ Eliminar</Text>
              </TouchableOpacity>
            )}
            
            <TouchableOpacity style={[styles.optionItem, { borderBottomWidth: 0 }]} onPress={() => { setOptionsModalVisible(false); handleShareOrder(activeOptionsOrder); }}>
              <Text style={styles.optionItemText}>📤 Compartir</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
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

      <PasteShoppingListModal
        visible={pasteModalVisible}
        onClose={() => setPasteModalVisible(false)}
        inventory={inventory}
        onOrdersCreated={async (ord) => addPurchaseOrder(ord)}
        currentUser={user}
        userRole={role}
        userData={currentUserData}
        selectedArea={selectedArea}
      />

      <SharedCartModal
        visible={cartModalVisible}
        onClose={() => setCartModalVisible(false)}
        selectedArea={selectedArea}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 10,
    backgroundColor: '#f8fafc',
  },
  headerTitleContainer: {
    marginBottom: 10,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1e293b',
  },
  headerActionsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  deleteAllBtn: {
    backgroundColor: '#fee2e2',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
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
  copyBtnIcon: {
    padding: 6,
    backgroundColor: '#e0f2fe',
    borderRadius: 6,
    marginRight: 8,
  },
  copyBtnIconText: {
    color: '#0284c7',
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
    padding: 16,
    marginBottom: 16,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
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
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  notesTitle: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#c2410c",
    marginBottom: 4,
    flexWrap: "wrap",
    wordBreak: "break-word",
    overflowWrap: "anywhere",
  },
  notesText: {
    fontSize: 13,
    color: "#9a3412",
    lineHeight: 18,
    width: "100%",
    maxWidth: "100%",
    flexWrap: "wrap",
    wordBreak: "break-word",
    overflowWrap: "anywhere",
    whiteSpace: "pre-wrap",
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
  receivedInfoText: {
    fontSize: 13,
    color: "#6b7280",
    marginBottom: 8,
    fontStyle: "italic",
  },
  supplierText: {
    fontSize: 14,
    color: "#4b5563",
    marginBottom: 16,
    fontWeight: "500",
  },
  itemsContainer: {
    backgroundColor: "#f8fafc",
    padding: 10,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#f1f5f9",
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  itemRow: {
    flexDirection: "column",
    paddingVertical: 5,
    width: "100%",
    maxWidth: "100%",
  },
  itemName: {
    fontSize: 13,
    color: "#334155",
    fontWeight: "500",
    flexWrap: "wrap",
    wordBreak: "break-word",
    overflowWrap: "anywhere",
  },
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
  
  optionItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  optionItemText: {
    fontSize: 16,
    color: '#374151',
    fontWeight: '500',
  },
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
  newOrderHeaderBtn: {
    backgroundColor: "#0038A8",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  newOrderHeaderBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  cartHeaderBtn: {
    backgroundColor: "#FF8C42",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    marginRight: 8,
  },
  cartHeaderBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  pasteListHeaderBtn: {
    backgroundColor: "#f1f5f9",
    borderWidth: 1.5,
    borderColor: "#0038A8",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  pasteListHeaderBtnText: {
    color: "#0038A8",
    fontWeight: "bold",
    fontSize: 13,
  },
  orderActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  incidentActionBtn: {
    flex: 1,
    backgroundColor: '#fef3c7',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  incidentActionBtnFull: {
    flex: 1,
    backgroundColor: '#fef3c7',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#f59e0b',
  },
  incidentActionBtnText: {
    color: '#b45309',
    fontWeight: 'bold',
    fontSize: 12,
  },
  incidentActionBtnFullText: {
    color: '#b45309',
    fontWeight: 'bold',
    fontSize: 13,
  },
  receiveBtnFlex: {
    flex: 1.2,
    backgroundColor: '#eef2ff',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e6f0ff',
  },
  novedadesOrderBanner: {
    backgroundColor: '#fef2f2',
    borderColor: '#fca5a5',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
    width: '100%',
    maxWidth: '100%',
    boxSizing: 'border-box',
  },
  novedadesOrderBannerTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#991b1b',
    marginBottom: 6,
    flexWrap: 'wrap',
    wordBreak: 'break-word',
    overflowWrap: 'anywhere',
  },
  novedadOrderItem: {
    marginBottom: 8,
    width: '100%',
    maxWidth: '100%',
    boxSizing: 'border-box',
  },
  novedadOrderItemText: {
    fontSize: 12,
    color: '#7f1d1d',
    fontWeight: '500',
    lineHeight: 18,
    width: '100%',
    maxWidth: '100%',
    flexWrap: 'wrap',
    wordBreak: 'break-word',
    overflowWrap: 'anywhere',
  },
  novedadOrderItemMeta: {
    fontSize: 10,
    color: '#991b1b',
    marginTop: 2,
    lineHeight: 14,
    width: '100%',
    maxWidth: '100%',
    flexWrap: 'wrap',
    wordBreak: 'break-word',
    overflowWrap: 'anywhere',
  },
  sectionHeadingText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 8,
  },
  scopeButtonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  scopeBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
    alignItems: 'center',
  },
  scopeBtnActive: {
    borderColor: '#0038A8',
    backgroundColor: '#eff6ff',
  },
  scopeBtnText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748b',
    textAlign: 'center',
  },
  scopeBtnTextActive: {
    fontWeight: '700',
    color: '#0038A8',
  },
  itemSelectionBox: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  itemSelectionBoxTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 8,
  },
  selectableItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 6,
    marginBottom: 4,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  selectableItemRowSelected: {
    backgroundColor: '#fef2f2',
    borderColor: '#fca5a5',
  },
  selectableItemName: {
    fontSize: 13,
    color: '#1e293b',
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    backgroundColor: '#dc2626',
    borderColor: '#dc2626',
  },
  checkboxCheckmark: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  presetButtonsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  presetChip: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
  },
  presetChipActive: {
    backgroundColor: '#fef3c7',
    borderColor: '#f59e0b',
  },
  presetChipText: {
    fontSize: 12,
    color: '#475569',
  },
  presetChipTextActive: {
    color: '#b45309',
    fontWeight: 'bold',
  },
  incidentTextInput: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    color: '#111827',
    minHeight: 65,
    textAlignVertical: 'top',
    marginBottom: 10,
  },
  incidentHelpNotice: {
    backgroundColor: '#f0f9ff',
    borderColor: '#bae6fd',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
  },
  incidentHelpNoticeText: {
    fontSize: 11,
    color: '#0369a1',
    lineHeight: 16,
  },
  modalFooterActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  modalCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  modalCancelBtnText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '600',
  },
  modalSaveIncidentBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: '#dc2626',
  },
  modalSaveIncidentBtnText: {
    fontSize: 13,
    color: '#ffffff',
    fontWeight: 'bold',
  },
});
