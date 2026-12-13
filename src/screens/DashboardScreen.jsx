import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  Alert,
} from "react-native";
import { useInventory } from "../context/InventoryContext";
import AppModal from "../components/AppModal";
import {
  getCorrectRole,
  canUserChooseOrderArea,
  getInitialSelectableArea,
  normalizeOperationalArea,
  resolveExplicitUserArea,
} from "../utils/roleUtils";
import { useAuth } from "../context/AuthContext";
import { Platform, TextInput, ScrollView } from "react-native";

export default function DashboardScreen({ navigation, selectedArea = null }) {
  const { inventory, recipes, purchases, addPurchase, addPurchaseOrder, updatePurchaseOrder, dismissDashboardIncidencia } = useInventory();
  const [timeRange, setTimeRange] = useState("Diario");
  const { user, role, usersList } = useAuth();
  const isBodega = (role || "").toLowerCase() === "bodega";

  const currentUserData = React.useMemo(() => {
    const emailLower = (user?.email || "").toLowerCase().trim();
    return (usersList || []).find((u) => (u?.email || "").toLowerCase().trim() === emailLower) || null;
  }, [usersList, user?.email]);
  const canChooseOrderArea = canUserChooseOrderArea({ role, userData: currentUserData });
  
  const handleRepairDB = async () => {
    try {
      const simulatedOrders = purchases.filter(p => p.notes === "Recepción simulada automáticamente");
      if (simulatedOrders.length === 0) {
        alert("No se encontraron pedidos simulados para reparar.");
        return;
      }
      
      for (const p of simulatedOrders) {
        const updatedItems = p.items.map(i => ({
           ...i,
           receivedQty: 0,
           estado: "PENDIENTE",
           diferencia: 0
        }));
        
        await updatePurchaseOrder(p.id, "Pendiente", updatedItems, "", undefined, {
           received: false,
           receivedAt: null,
           receivedBy: null,
           receivedByName: null
        });
      }
      alert("✅ Pedidos restaurados con éxito.");
    } catch (e) {
      alert("Error al reparar: " + e.message);
    }
  };
  
  const [justificarModal, setJustificarModal] = useState({ visible: false, itemInfo: null, motivo: "", notas: "" });
  
  const handleOpenJustificar = (item) => {
     setJustificarModal({ visible: true, itemInfo: item, motivo: "Sobre pedido (pidió de más)", notas: "" });
  };
  
  const handleSaveJustificacion = async () => {
     if (!justificarModal.itemInfo) return;
     const { pedidoId, ingredientId } = justificarModal.itemInfo;
     const p = purchases.find(x => x.id === pedidoId);
     if (!p) return;
     
     const updatedItems = p.items.map(i => {
       if (i.ingredientId === ingredientId) {
         return {
           ...i,
           justificacion: {
             por: user?.name || user?.email || "Usuario",
             fecha: new Date().toISOString(),
             motivo: justificarModal.motivo,
             notas: justificarModal.notas
           }
         };
       }
       return i;
     });
     
     await updatePurchaseOrder(pedidoId, p.status, updatedItems, p.notes, p.supplier);
     setJustificarModal({ visible: false, itemInfo: null, motivo: "", notas: "" });
  };

  const authorizedEmails = ["abadedu38@gmail.com", "admin1@sucresale.com", "jempe.admin@gmail.com"];
  const isJustificador = authorizedEmails.includes((user?.email || "").trim().toLowerCase());
  const isEduardo = (user?.email || "").trim().toLowerCase() === "abadedu38@gmail.com";
  const [isDismissing, setIsDismissing] = useState(false);

  const handleDismissIncidencia = async (item) => {
    if ((user?.email || "").trim().toLowerCase() !== "abadedu38@gmail.com") {
      Alert.alert("Acceso denegado", "Solo Eduardo Abad tiene autorización para borrar incidencias.");
      return;
    }
    if (isDismissing) return;
    try {
      setIsDismissing(true);
      await dismissDashboardIncidencia(item.orderId || item.pedidoId, item.itemId);
    } catch (err) {
      console.error("Error al borrar incidencia:", err);
      Alert.alert("Error", "No se pudo descartar la incidencia.");
    } finally {
      setIsDismissing(false);
    }
  };

  const [modalVisible, setModalVisible] = useState(false);
  const [justificacionesModalVisible, setJustificacionesModalVisible] = useState(false);
  const [incidenciaFilter, setIncidenciaFilter] = useState("pendientes"); // "pendientes" | "justificadas" | "todas"
  const flatListRef = React.useRef(null);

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
  const [lowStockOrderArea, setLowStockOrderArea] = useState("");
  const [isSubmittingLowStockOrder, setIsSubmittingLowStockOrder] = useState(false);
  const [lowStockOrderError, setLowStockOrderError] = useState("");
  const lowStockSubmitLockRef = React.useRef(false);
  const lowStockBulkAttemptIdRef = React.useRef(null);
  const lowStockItemAttemptMapRef = React.useRef({});

  // --- CÁLCULO DE TASA DE CUMPLIMIENTO (FILL RATE) ---
      const fulfillmentStats = React.useMemo(() => {
    let barraCount = 0;
    let barraFulfillment = 0;
    let cocinaCount = 0;
    let cocinaFulfillment = 0;

    let totalPedidosRecibidos = 0;
    let pedidosCompletos = 0;
    let pedidosCompletosJustificados = 0;
    let totalIncidencias = 0;
    let supplierFaltas = {};
    let totalTimeMins = 0;
    let pedidosConTiempo = 0;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6); 
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    (purchases || []).forEach((p) => {
      const hasNovedades = (p.novedades && p.novedades.length > 0) || Boolean(p.novedadBodega) || p.status === "Recibido con Incidencia";
      if (p.status === "Pendiente" && !hasNovedades) return;

      let rDate;
      if (p.receivedAt) {
        rDate = typeof p.receivedAt.toDate === 'function' ? p.receivedAt.toDate() : new Date(p.receivedAt);
      } else if (p.novedadFecha) {
        rDate = new Date(p.novedadFecha);
      } else if (p.date) {
        rDate = new Date(p.date);
      } else if (p.createdAt) {
        rDate = typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt);
      } else {
        rDate = now;
      }

      let inRange = false;
      if (timeRange === "Diario" && rDate >= startOfToday) inRange = true;
      else if (timeRange === "Semanal" && rDate >= startOfWeek) inRange = true;
      else if (timeRange === "Mensual" && rDate >= startOfMonth) inRange = true;

      if (!inRange) return;

      totalPedidosRecibidos++;

      let cDate = p.createdAt ? (typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt)) : (p.date ? new Date(p.date) : now);
      if (rDate && cDate && rDate >= cDate) {
         let diffMins = (rDate - cDate) / (1000 * 60);
         totalTimeMins += diffMins;
         pedidosConTiempo++;
      }

      let incidenciasRealesEnEstePedido = 0;
      let incidenciasNoJustificadasEnEstePedido = 0;

      (p.items || []).forEach((item) => {
        const explicitArea = normalizeOperationalArea(item.area) || normalizeOperationalArea(p.area);
        const invItem = inventory.find(i => String(i.id) === String(item.ingredientId));
        const category = (invItem?.category || "").toLowerCase();
        const isBarra = explicitArea
          ? explicitArea === "barra"
          : (category.includes("barra") || category.includes("bebida") || category.includes("licor"));

        const ordered = Number(item.orderedQty) || 1;
        const received = Number(item.receivedQty) || 0;
        const itemFillRate = item.justificacion ? 1 : Math.min(1, received / ordered);

        if (isBarra) {
          barraCount++;
          barraFulfillment += itemFillRate;
        } else {
          cocinaCount++;
          cocinaFulfillment += itemFillRate;
        }

        if (received !== ordered || item.novedad || hasNovedades) {
           incidenciasRealesEnEstePedido++;
           
           if (!item.justificacion) {
             incidenciasNoJustificadasEnEstePedido++;
             totalIncidencias++; // Solo penalizamos el proveedor / global si no está justificado
             let sup = p.supplier || "Desconocido";
             supplierFaltas[sup] = (supplierFaltas[sup] || 0) + 1;
           }
        }
      });
      
      // ✅ SOLO cuenta como completo REAL si no tiene NINGUNA incidencia
      if (incidenciasRealesEnEstePedido === 0 && (p.items && p.items.length > 0)) {
        pedidosCompletos++;
      }
      
      // ✅ Cuenta como completo JUSTIFICADO si sus incidencias están autorizadas
      if (incidenciasNoJustificadasEnEstePedido === 0 && (p.items && p.items.length > 0)) {
        pedidosCompletosJustificados++;
      }
    });

    const barraAvg = barraCount > 0 ? Math.round((barraFulfillment / barraCount) * 100) : (totalPedidosRecibidos > 0 ? 0 : 0);
    const cocinaAvg = cocinaCount > 0 ? Math.round((cocinaFulfillment / cocinaCount) * 100) : (totalPedidosRecibidos > 0 ? 0 : 0);
    const allCount = barraCount + cocinaCount;
    const allAvg = allCount > 0 ? Math.round(((barraFulfillment + cocinaFulfillment) / allCount) * 100) : 0;
    
    // Fórmula correcta global
    const pctCompletos = totalPedidosRecibidos > 0 ? Math.round((pedidosCompletos / totalPedidosRecibidos) * 100) : 0;
    const pctJustificados = totalPedidosRecibidos > 0 ? Math.round((pedidosCompletosJustificados / totalPedidosRecibidos) * 100) : 0;
    
    let topFaltaSup = "N/A";
    let maxFaltas = 0;
    Object.entries(supplierFaltas).forEach(([sup, faltas]) => {
       if (faltas > maxFaltas) {
          maxFaltas = faltas;
          topFaltaSup = sup;
       }
    });

    let avgTimeStr = "N/A";
    if (pedidosConTiempo > 0) {
       let avgMins = Math.round(totalTimeMins / pedidosConTiempo);
       if (avgMins < 60) avgTimeStr = avgMins + "m";
       else {
          let h = Math.floor(avgMins / 60);
          let m = avgMins % 60;
          avgTimeStr = m > 0 ? `${h}h ${m}m` : `${h}h`;
       }
    }

    return {
      barra: { avg: barraAvg, count: barraCount },
      cocina: { avg: cocinaAvg, count: cocinaCount },
      promedio: allAvg,
      hasData: barraCount > 0 || cocinaCount > 0,
      kpi: {
        completosPct: pctCompletos,
        justificadosPct: pctJustificados,
        pedidosCompletosJustificados,
        pedidosCompletos,
        totalPedidosRecibidos,
        incidenciasCount: totalIncidencias,
        incidenciasPct: allCount > 0 ? Math.round((totalIncidencias / allCount) * 100) : 0,
        topSupplier: topFaltaSup,
        avgTime: avgTimeStr
      }
    };
  }, [purchases, inventory, timeRange]);


  // Calcular incidencias de compras
    const incidencias = React.useMemo(() => {
    const list = [];
    (purchases || []).forEach((p) => {
      const isPedidoPendiente = p.status === "Pendiente";
      const hasNovedad = (p.novedades && p.novedades.length > 0) || Boolean(p.novedadBodega) || p.status === "Recibido con Incidencia";

      p.items?.forEach((item) => {
        if (isPedidoPendiente && !item.isPreviousPending && !item.novedad && !hasNovedad) return;

        let diff = 0;
        let estado = "COMPLETO";

        if (item.diferencia !== undefined) {
          diff = item.diferencia;
          estado = item.estado || "COMPLETO";
        } else {
          diff = (item.receivedQty || 0) - (item.orderedQty || 0);
          if (diff < 0) estado = "INCOMPLETO";
          else if (diff > 0) estado = "SOBRANTE";
        }

        if (item.novedad) {
          estado = `NO COMPRADO: ${item.novedad}`;
          if (diff === 0 && (item.receivedQty || 0) < (item.orderedQty || 0)) {
            diff = (item.receivedQty || 0) - (item.orderedQty || 0);
          }
        } else if (hasNovedad && p.novedadBodega && diff <= 0) {
          estado = `NO COMPRADO: ${p.novedadBodega}`;
          if (diff === 0) diff = -(item.orderedQty || 1);
        } else if (isPedidoPendiente && item.isPreviousPending && diff < 0) {
          estado = "REZAGADO (NO COMPRADO)";
        }

        if (diff !== 0 || item.novedad || hasNovedad) {
          let cRole = item.createdByRole || p.createdByRole || "Desconocido";
          let cName = item.createdByName || p.createdByName || "";
          cRole = getCorrectRole(cName, cRole);
          
          const explicitArea = normalizeOperationalArea(item.area) || normalizeOperationalArea(p.area);
          const invItem = inventory.find(i => String(i.id) === String(item.ingredientId));
          const category = (invItem?.category || "").toLowerCase();
          const isBarra = explicitArea
            ? explicitArea === "barra"
            : (category.includes("barra") || category.includes("bebida") || category.includes("licor"));

          let rTimeStr = "N/A";
          if (p.receivedAt) {
             let rDate = typeof p.receivedAt.toDate === 'function' ? p.receivedAt.toDate() : new Date(p.receivedAt);
             let cDate = p.createdAt ? (typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt)) : new Date(p.date);
             let diffMins = (rDate - cDate) / (1000 * 60);
             if (diffMins > 0) {
                let h = Math.floor(diffMins / 60);
                let m = Math.round(diffMins % 60);
                rTimeStr = h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
             }
          } else if (item.novedadFecha || p.novedadFecha) {
             const novD = new Date(item.novedadFecha || p.novedadFecha);
             rTimeStr = `Novedad ${novD.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
          }

          const itemStatus = p.issueStatus?.[item.id] || (String(item.id).includes('.') ? (() => {
            const parts = String(item.id).split('.');
            let curr = p.issueStatus;
            for (const part of parts) {
              if (!curr) return null;
              curr = curr[part];
            }
            return curr;
          })() : null);
          const isResolved = itemStatus?.status === 'resolved';

          const dismissedInfo = p.dashboardDismissed?.[item.id] || (String(item.id).includes('.') ? (() => {
            const parts = String(item.id).split('.');
            let curr = p.dashboardDismissed;
            for (const part of parts) {
              if (!curr) return null;
              curr = curr[part];
            }
            return curr;
          })() : null);
          const isDismissed = Boolean(dismissedInfo);

          list.push({
            id: `${p.id}-${item.id}`,
            pedidoId: p.id,
            orderId: p.id,
            itemId: item.id,
            supplier: p.supplier,
            date: p.date,
            createdByRole: cRole,
            createdByName: item.createdByName || p.createdByName || "Usuario",
            name: item.name,
            orderedQty: item.orderedQty,
            receivedQty: item.receivedQty || 0,
            unit: item.unit,
            estado,
            diferencia: diff,
            isPreviousPending: item.isPreviousPending,
            isBarra,
            rTimeStr,
            ingredientId: item.ingredientId,
            justificacion: item.justificacion,
            novedad: item.novedad || p.novedadBodega || null,
            novedadPor: item.novedadPor || p.novedadPor || null,
            novedadFecha: item.novedadFecha || p.novedadFecha || null,
            isResolved,
            isDismissed,
          });
        }
      });
    });
    return list.sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [purchases, inventory]);

  const incidenciasJustificadas = React.useMemo(() => {
    return (incidencias || []).filter(i => Boolean(i.justificacion) && !i.isDismissed);
  }, [incidencias]);

  const incidenciasPendientes = React.useMemo(() => {
    return (incidencias || []).filter(i => !i.justificacion && !i.isResolved && !i.isDismissed);
  }, [incidencias]);

  const incidenciasActivas = React.useMemo(() => {
    return (incidencias || []).filter(i => !i.isDismissed);
  }, [incidencias]);

  const displayedIncidencias = React.useMemo(() => {
    if (incidenciaFilter === "justificadas") return incidenciasJustificadas;
    if (incidenciaFilter === "todas") return incidenciasActivas;
    return incidenciasPendientes;
  }, [incidenciaFilter, incidenciasJustificadas, incidenciasPendientes, incidenciasActivas]);

  const handleOpenJustificaciones = () => {
    setIncidenciaFilter("justificadas");
    setJustificacionesModalVisible(true);
  };

  const handleScrollToIncidencias = () => {
    setIncidenciaFilter("justificadas");
    setJustificacionesModalVisible(false);
    setTimeout(() => {
      try {
        flatListRef.current?.scrollToOffset({ offset: 480, animated: true });
      } catch (e) {
        // ignore scroll error
      }
    }, 150);
  };

  const handleOpenLowStock = () => {
    setAddedItems(new Set());
    setLowStockOrderError("");
    setLowStockOrderArea(
      getInitialSelectableArea({ selectedArea, role, userData: currentUserData })
    );
    lowStockBulkAttemptIdRef.current = null;
    lowStockItemAttemptMapRef.current = {};
    setModalVisible(true);
  };

  const resolveLowStockArea = () => {
    const chosen = normalizeOperationalArea(lowStockOrderArea);
    if (chosen) return chosen;
    return resolveExplicitUserArea({ selectedArea, role, userData: currentUserData });
  };

  const handleAddAllToPurchases = async () => {
    if (isBodega) return;
    if (lowStockItems.length === 0) return;
    if (lowStockSubmitLockRef.current || isSubmittingLowStockOrder) return;

    const targetArea = resolveLowStockArea();
    if (!targetArea) {
      setLowStockOrderError("Seleccione el área operativa (Cocina o Barra) antes de generar la orden.");
      return;
    }

    if (!lowStockBulkAttemptIdRef.current) {
      lowStockBulkAttemptIdRef.current = `dash_bulk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }

    lowStockSubmitLockRef.current = true;
    setIsSubmittingLowStockOrder(true);
    setLowStockOrderError("");

    try {
      const items = lowStockItems.map((item) => {
        const suggestedBuy = Math.max(1, Number(((item.minStock || 1) - (item.currentStock || 0)).toFixed(2)));
        return {
          ingredientId: item.id,
          name: item.name,
          orderedQty: suggestedBuy,
          unit: item.unit || 'u',
          cost: 0,
          area: targetArea,
        };
      });

      await addPurchaseOrder({
        supplier: "Sugerencia Automática",
        area: targetArea,
        submissionId: lowStockBulkAttemptIdRef.current,
        createdBy: user?.email || "unknown",
        createdByRole: role || "unknown",
        createdByName: currentUserData?.name || user?.displayName || user?.email || "Usuario",
        items,
      });

      lowStockBulkAttemptIdRef.current = null;
      setModalVisible(false);
      showAlert(
        "Orden Creada",
        `Se generó la orden de compra (${targetArea.toUpperCase()}) con ${lowStockItems.length} insumos.`,
        "success"
      );
    } catch (err) {
      setLowStockOrderError(
        err?.message || "No se pudo confirmar la orden. Sus insumos siguen listos para reintentar."
      );
    } finally {
      lowStockSubmitLockRef.current = false;
      setIsSubmittingLowStockOrder(false);
    }
  };

  const renderLowStockItem = ({ item }) => {
    const suggestedBuy = Math.max(1, Number(((item.minStock || 1) - (item.currentStock || 0)).toFixed(2))); // Sugerencia de compra
    const isAdded = addedItems.has(item.id);

    const handleComprarUnico = async () => {
      if (isBodega) return;
      if (isAdded || lowStockSubmitLockRef.current || isSubmittingLowStockOrder) return;

      const targetArea = resolveLowStockArea();
      if (!targetArea) {
        setLowStockOrderError("Seleccione el área operativa (Cocina o Barra) antes de comprar.");
        return;
      }

      if (!lowStockItemAttemptMapRef.current[item.id]) {
        lowStockItemAttemptMapRef.current[item.id] = `dash_item_${item.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      }

      lowStockSubmitLockRef.current = true;
      setIsSubmittingLowStockOrder(true);
      setLowStockOrderError("");

      try {
        const orderItem = {
          ingredientId: item.id,
          name: item.name,
          orderedQty: suggestedBuy,
          unit: item.unit || 'u',
          cost: 0,
          area: targetArea,
        };

        await addPurchaseOrder({
          supplier: "Sugerencia Automática",
          area: targetArea,
          submissionId: lowStockItemAttemptMapRef.current[item.id],
          createdBy: user?.email || "unknown",
          createdByRole: role || "unknown",
          createdByName: currentUserData?.name || user?.displayName || user?.email || "Usuario",
          items: [orderItem],
        });

        delete lowStockItemAttemptMapRef.current[item.id];
        setAddedItems((prev) => new Set([...prev, item.id]));
        showAlert(
          "Pedido Creado",
          `Pedido de ${item.name} (${targetArea.toUpperCase()}) generado con éxito.`,
          "success"
        );
      } catch (err) {
        setLowStockOrderError(
          err?.message || `No se pudo confirmar el pedido de ${item.name}. Intente nuevamente.`
        );
      } finally {
        lowStockSubmitLockRef.current = false;
        setIsSubmittingLowStockOrder(false);
      }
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
          style={[
            styles.addBtn,
            isAdded && { backgroundColor: "#10b981", opacity: 0.8 },
            isSubmittingLowStockOrder && !isAdded && { opacity: 0.6 },
          ]}
          onPress={handleComprarUnico}
          disabled={isAdded || isSubmittingLowStockOrder}
        >
          <Text style={styles.addBtnText}>
            {isAdded ? "Añadido ✓" : isSubmittingLowStockOrder ? "..." : "Comprar"}
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
        <View style={styles.container}>
      
      <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20}}>
        <Text style={[styles.title, {marginBottom: 0}]}>Dashboard de Control</Text>
        {role === 'super_admin' && (
          <TouchableOpacity style={{backgroundColor: '#ef4444', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8}} onPress={handleRepairDB}>
            <Text style={{color: '#fff', fontWeight: 'bold', fontSize: 12}}>🛠️ Reparar Simulaciones</Text>
          </TouchableOpacity>
        )}
      </View>

      
      <View style={{flex: 1}}>
        <FlatList
          ref={flatListRef}
          ListHeaderComponent={
            <View>
              <Text style={styles.sectionTitle}>📊 Estado Operacional</Text>
              <View style={styles.executiveBlock}>
                <View style={styles.execRow}>
                  <TouchableOpacity style={styles.execStat} onPress={handleOpenLowStock}>
                    <Text style={styles.execStatTitle}>Por Reponer</Text>
                    <Text style={styles.execStatValue}>{lowStockItems.length} <Text style={{fontSize: 20}}>{lowStockItems.length > 0 ? '⚠️' : '✅'}</Text></Text>
                    <Text style={styles.execStatSub}>insumos bajo mínimo</Text>
                  </TouchableOpacity>
                  <View style={styles.execDivider} />
                  <View style={styles.execStat}>
                    <Text style={styles.execStatTitle}>Producción</Text>
                    <Text style={styles.execStatValue}>{pendingProductions} <Text style={{fontSize: 20}}>{pendingProductions > 0 ? '⚠️' : '✅'}</Text></Text>
                    <Text style={styles.execStatSub}>tareas pendientes</Text>
                  </View>
                  <View style={styles.execDivider} />
                  <View style={styles.execStat}>
                    <Text style={styles.execStatTitle}>Activos</Text>
                    <Text style={styles.execStatValue}>{recipes.length} <Text style={{fontSize: 20}}>📋</Text></Text>
                    <Text style={styles.execStatSub}>platos activos</Text>
                  </View>
                </View>
              </View>

              <View style={styles.executiveBlock}>
                <View style={styles.fulfillmentHeader}>
                  <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>📈 Tasa de Cumplimiento</Text>
                  <View style={styles.timeRangeTabs}>
                    {['Diario', 'Semanal', 'Mensual'].map(tab => (
                      <TouchableOpacity 
                        key={tab} 
                        style={[styles.timeTab, timeRange === tab && styles.timeTabActive]}
                        onPress={() => setTimeRange(tab)}
                      >
                        <Text style={[styles.timeTabText, timeRange === tab && styles.timeTabTextActive]}>{tab}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {fulfillmentStats.hasData ? (
                  <View style={styles.barsContainer}>
                    <View style={styles.barRow}>
                      <Text style={styles.barLabel}>COCINA</Text>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${fulfillmentStats.cocina.avg}%`, backgroundColor: fulfillmentStats.cocina.avg >= 90 ? '#10b981' : fulfillmentStats.cocina.avg >= 70 ? '#f59e0b' : '#ef4444' }]} />
                      </View>
                      <Text style={styles.barValue}>{fulfillmentStats.cocina.avg}%</Text>
                    </View>
                    
                    <View style={styles.barRow}>
                      <Text style={styles.barLabel}>BARRA</Text>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${fulfillmentStats.barra.avg}%`, backgroundColor: fulfillmentStats.barra.avg >= 90 ? '#10b981' : fulfillmentStats.barra.avg >= 70 ? '#f59e0b' : '#ef4444' }]} />
                      </View>
                      <Text style={styles.barValue}>{fulfillmentStats.barra.avg}%</Text>
                    </View>
                    
                    <View style={styles.barRow}>
                      <Text style={styles.barLabel}>PROMEDIO</Text>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${fulfillmentStats.promedio}%`, backgroundColor: '#3b82f6' }]} />
                      </View>
                      <Text style={styles.barValue}>{fulfillmentStats.promedio}%</Text>
                    </View>
                  </View>
                ) : (
                  <Text style={styles.noDataText}>No hay recepciones registradas para este periodo.</Text>
                )}
              </View>

              {(() => {
                const kpi = fulfillmentStats.kpi;
                // Perfect is true if there is at least one order and 100% completion
                const isPerfect = kpi.completosPct === 100 && kpi.totalPedidosRecibidos > 0;
                
                return (
                  <View style={{
                    backgroundColor: isPerfect ? '#E8F5E9' : '#FFF3E0',
                    borderLeftWidth: 4,
                    borderLeftColor: isPerfect ? '#4CAF50' : '#FF9800',
                    padding: 16,
                    borderRadius: 8,
                    marginBottom: 24,
                    shadowColor: "#000", shadowOpacity: 0.02, shadowOffset: { width: 0, height: 2 }, shadowRadius: 4, elevation: 1
                  }}>
                    <Text style={{ fontSize: 12, color: '#666', fontWeight: 'bold' }}>
                      📊 DESEMPEÑO DE COMPRAS
                    </Text>
                    
                    <View style={{ marginTop: 12 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ fontSize: 14, color: '#333' }}>Cumplimiento Real:</Text>
                        <Text style={{ fontWeight: 'bold', fontSize: 18, color: '#333' }}>
                          {kpi.completosPct}%
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11, color: '#999', marginBottom: 12 }}>
                        {kpi.pedidosCompletos} de {kpi.totalPedidosRecibidos} sin incidencias
                      </Text>

                      <TouchableOpacity 
                        activeOpacity={0.7}
                        onPress={handleOpenJustificaciones}
                        style={{
                          backgroundColor: '#f0fdf4',
                          borderWidth: 1.5,
                          borderColor: '#86efac',
                          borderRadius: 8,
                          padding: 10,
                          marginBottom: 12,
                        }}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <View style={{ flex: 1, paddingRight: 6 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <Text style={{ fontSize: 14, color: '#166534', fontWeight: 'bold' }}>
                                Cumplimiento Justificado:
                              </Text>
                              <View style={{ backgroundColor: '#bbf7d0', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                <Text style={{ fontSize: 10, color: '#14532d', fontWeight: 'bold' }}>
                                  Ver autorizadas ›
                                </Text>
                              </View>
                            </View>
                            <Text style={{ fontSize: 11, color: '#15803d', marginTop: 2 }}>
                              {kpi.pedidosCompletosJustificados} de {kpi.totalPedidosRecibidos} (con autorizadas) • Toque para ver
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={{ fontWeight: 'bold', fontSize: 20, color: '#16a34a' }}>
                              {kpi.justificadosPct}%
                            </Text>
                            <Text style={{ fontSize: 10, color: '#166534', fontWeight: 'bold' }}>
                              {incidenciasJustificadas.length} {incidenciasJustificadas.length === 1 ? 'justificada' : 'justificadas'}
                            </Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                      
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ fontSize: 14, color: '#333' }}>Incidencias Totales:</Text>
                        <Text style={{ fontWeight: 'bold', color: '#FF9800' }}>
                          {kpi.incidenciasCount}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#666' }}>Proveedor con más faltas:</Text>
                        <Text style={{ fontWeight: 'bold', fontSize: 12, color: '#333' }}>
                          {kpi.topSupplier}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })()}

              <View style={{ marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 6 }}>
                  <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
                    {incidenciaFilter === "justificadas" ? `✅ Justificaciones Realizadas (${incidenciasJustificadas.length})` : incidenciaFilter === "todas" ? `📋 Todas las Incidencias (${incidenciasActivas.length})` : `⚠️ Incidencias Pendientes (${incidenciasPendientes.length})`}
                  </Text>
                </View>

                <View style={styles.filterPillsRow}>
                  <TouchableOpacity
                    style={[styles.filterPill, incidenciaFilter === "pendientes" && styles.filterPillActive]}
                    onPress={() => setIncidenciaFilter("pendientes")}
                  >
                    <Text style={[styles.filterPillText, incidenciaFilter === "pendientes" && styles.filterPillTextActive]}>
                      ⚠️ Pendientes ({incidenciasPendientes.length})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.filterPill, styles.filterPillJustified, incidenciaFilter === "justificadas" && styles.filterPillJustifiedActive]}
                    onPress={() => setIncidenciaFilter("justificadas")}
                  >
                    <Text style={[styles.filterPillText, styles.filterPillJustifiedText, incidenciaFilter === "justificadas" && styles.filterPillJustifiedTextActive]}>
                      ✅ Justificadas ({incidenciasJustificadas.length})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.filterPill, incidenciaFilter === "todas" && styles.filterPillActive]}
                    onPress={() => setIncidenciaFilter("todas")}
                  >
                    <Text style={[styles.filterPillText, incidenciaFilter === "todas" && styles.filterPillTextActive]}>
                      Todas ({incidenciasActivas.length})
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          }
          data={displayedIncidencias}
          keyExtractor={(i) => i.id}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <Text style={{ textAlign: "center", color: "#6b7280", marginTop: 20 }}>No hay incidencias reportadas.</Text>
          }
          contentContainerStyle={{ paddingBottom: 100 }}
          renderItem={({ item, index }) => {
            let icon = '🔴';
            let actionText = 'REZAGADO';
            if (item.novedad) {
              icon = '⚠️';
              actionText = `NO COMPRADO`;
            } else if (!item.isPreviousPending) {
              if (item.diferencia < 0) {
                icon = '🟠';
                actionText = `FALTA ${Math.abs(item.diferencia)} ${item.unit}`;
              } else {
                icon = '🟡';
                actionText = `SOBRANTE ${item.diferencia} ${item.unit}`;
              }
            }
            
            let d = new Date(item.date);
            let dateStr = d.getDate() + ' ' + d.toLocaleString('es-ES', { month: 'short' });
            
            return (
              <TouchableOpacity 
                style={[styles.inciRow, index === 0 ? styles.inciRowFirst : null, item.justificacion ? { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' } : null]}
                onPress={() => navigation.navigate("Pedidos", { highlightOrderId: item.pedidoId })}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={{ fontSize: 14 }}>{icon}</Text>
                      <Text style={styles.inciTitle}> {dateStr} - {actionText}</Text>
                    </View>
                    <Text style={styles.inciProduct} numberOfLines={1}>{item.name} | {item.supplier}</Text>
                    <Text style={styles.inciFooter}>Rol: {item.isBarra ? 'BARRA' : 'COCINA'} | {item.rTimeStr}</Text>
                    
                    {item.novedad && (
                      <View style={{ marginTop: 6, padding: 8, backgroundColor: '#fef2f2', borderRadius: 6, borderLeftWidth: 3, borderLeftColor: '#ef4444' }}>
                        <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#991b1b' }}>
                          📢 Novedad Bodega: {item.novedad}
                        </Text>
                        {item.novedadPor && (
                          <Text style={{ fontSize: 10, color: '#b91c1c', marginTop: 2 }}>
                            Reportado por: {item.novedadPor}
                          </Text>
                        )}
                      </View>
                    )}

                    {item.justificacion && (
                      <View style={{ marginTop: 8, padding: 8, backgroundColor: '#dcfce7', borderRadius: 6, marginLeft: 22 }}>
                        <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#166534' }}>✅ Justificado por: {item.justificacion.por}</Text>
                        <Text style={{ fontSize: 11, color: '#166534', marginTop: 2 }}>Motivo: {item.justificacion.motivo}</Text>
                        {item.justificacion.notas ? <Text style={{ fontSize: 11, color: '#15803d', marginTop: 2 }}>Notas: {item.justificacion.notas}</Text> : null}
                      </View>
                    )}
                  </View>
                  
                  <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'center' }}>
                    {isEduardo && (
                      <TouchableOpacity 
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          backgroundColor: '#fee2e2',
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: '#fca5a5',
                          marginRight: (!item.justificacion && isJustificador) ? 6 : 0,
                          opacity: isDismissing ? 0.6 : 1
                        }}
                        onPress={(e) => {
                          if (e && e.stopPropagation) e.stopPropagation();
                          handleDismissIncidencia(item);
                        }}
                        disabled={isDismissing}
                      >
                        <Text style={{ color: '#b91c1c', fontSize: 11, fontWeight: 'bold' }}>🗑️ Borrar</Text>
                      </TouchableOpacity>
                    )}
                    {!item.justificacion && isJustificador && (
                      <TouchableOpacity 
                        style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#0038A8', borderRadius: 6 }}
                        onPress={(e) => {
                          if (e && e.stopPropagation) e.stopPropagation();
                          handleOpenJustificar(item);
                        }}
                      >
                        <Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>Justificar</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* MODAL: STOCK BAJO */}

      <Modal visible={modalVisible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Insumos Bajo Stock Mínimo</Text>

            {lowStockItems.length > 0 && (
              <View style={{ marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: "#334155", marginBottom: 6 }}>
                  Área de destino del pedido:
                </Text>
                {(canChooseOrderArea || !lowStockOrderArea) ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {[
                      { id: "cocina", label: "🍳 Cocina" },
                      { id: "barra", label: "☕ Barra" },
                    ].map((opt) => {
                      const active = lowStockOrderArea === opt.id;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            borderRadius: 10,
                            borderWidth: 1.5,
                            borderColor: active ? "#0038A8" : "#cbd5e1",
                            backgroundColor: active ? "#eff6ff" : "#f8fafc",
                            alignItems: "center",
                          }}
                          onPress={() => {
                            setLowStockOrderArea(opt.id);
                            setLowStockOrderError("");
                          }}
                          disabled={isSubmittingLowStockOrder}
                        >
                          <Text style={{ fontSize: 13, fontWeight: "700", color: active ? "#0038A8" : "#475569" }}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : (
                  <View style={{ backgroundColor: "#eff6ff", borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: "#bfdbfe" }}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: "#1e40af" }}>
                      {lowStockOrderArea === "barra" ? "☕ Barra" : "🍳 Cocina"}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {lowStockOrderError ? (
              <View style={{ backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fecaca", borderRadius: 8, padding: 10, marginBottom: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: "#b91c1c" }}>{lowStockOrderError}</Text>
              </View>
            ) : null}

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
                disabled={isSubmittingLowStockOrder}
              >
                <Text style={styles.cancelBtnText}>Cerrar</Text>
              </TouchableOpacity>
              {lowStockItems.length > 0 && (
                <TouchableOpacity
                  style={[styles.saveBtn, isSubmittingLowStockOrder && { opacity: 0.6 }]}
                  onPress={handleAddAllToPurchases}
                  disabled={isSubmittingLowStockOrder}
                >
                  <Text style={styles.saveBtnText}>
                    {isSubmittingLowStockOrder ? "Guardando..." : "Pedir Todo"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>

      
      {/* MODAL: JUSTIFICAR */}
      <Modal visible={justificarModal.visible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Justificar Incidencia</Text>
            
            <Text style={{ fontSize: 13, color: '#475569', marginBottom: 16 }}>
              Autoriza este rezagado/falta seleccionando un motivo válido. Esto actualizará el % de Cumplimiento Justificado.
            </Text>

            <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#1e293b', marginBottom: 8 }}>Motivo:</Text>
            <View style={{ marginBottom: 16 }}>
               {["Sobre pedido (pidió de más)", "Pedido corto (falta stock)", "Evento que modificó flujo"].map(m => (
                 <TouchableOpacity 
                   key={m} 
                   style={{
                     padding: 12, 
                     borderWidth: 1, 
                     borderColor: justificarModal.motivo === m ? '#0038A8' : '#e2e8f0', 
                     backgroundColor: justificarModal.motivo === m ? '#eff6ff' : '#fff',
                     borderRadius: 8,
                     marginBottom: 8
                   }}
                   onPress={() => setJustificarModal(prev => ({...prev, motivo: m}))}
                 >
                   <Text style={{ color: justificarModal.motivo === m ? '#0038A8' : '#475569', fontWeight: justificarModal.motivo === m ? 'bold' : 'normal' }}>
                     {m}
                   </Text>
                 </TouchableOpacity>
               ))}
            </View>

            <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#1e293b', marginBottom: 8 }}>Notas adicionales (Opcional):</Text>
            <TextInput
               style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 12, fontSize: 14, color: '#0f172a', minHeight: 80, textAlignVertical: 'top' }}
               placeholder="Ej: Feriado local, falta de proveedores, etc."
               multiline
               value={justificarModal.notas}
               onChangeText={t => setJustificarModal(prev => ({...prev, notas: t}))}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setJustificarModal({ visible: false, itemInfo: null, motivo: "", notas: "" })}>
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveJustificacion}>
                <Text style={styles.saveBtnText}>Autorizar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL: JUSTIFICACIONES REALIZADAS */}
      <Modal visible={justificacionesModalVisible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: "88%", paddingBottom: 20 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { textAlign: 'left', marginBottom: 2 }]}>
                  ✅ Justificaciones Realizadas
                </Text>
                <Text style={{ fontSize: 12, color: '#64748b' }}>
                  Faltas y novedades autorizadas que no penalizan el cumplimiento
                </Text>
              </View>
              <TouchableOpacity 
                style={{ padding: 8, backgroundColor: '#f1f5f9', borderRadius: 20 }}
                onPress={() => setJustificacionesModalVisible(false)}
              >
                <Text style={{ fontSize: 16, color: '#64748b', fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Resumen del Cumplimiento Justificado */}
            <View style={{
              backgroundColor: '#f0fdf4',
              borderColor: '#86efac',
              borderWidth: 1,
              borderRadius: 10,
              padding: 12,
              marginBottom: 16,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <View>
                <Text style={{ fontSize: 12, color: '#166534', fontWeight: 'bold' }}>
                  Cumplimiento Justificado Actual
                </Text>
                <Text style={{ fontSize: 11, color: '#15803d', marginTop: 2 }}>
                  {fulfillmentStats.kpi.pedidosCompletosJustificados} de {fulfillmentStats.kpi.totalPedidosRecibidos} pedidos autorizados
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 22, fontWeight: '900', color: '#16a34a' }}>
                  {fulfillmentStats.kpi.justificadosPct}%
                </Text>
                <Text style={{ fontSize: 11, color: '#166534', fontWeight: '600' }}>
                  {incidenciasJustificadas.length} {incidenciasJustificadas.length === 1 ? 'insumo justificado' : 'insumos justificados'}
                </Text>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ marginBottom: 16 }}>
              {incidenciasJustificadas.length === 0 ? (
                <View style={{ padding: 24, alignItems: 'center', backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', marginVertical: 10 }}>
                  <Text style={{ fontSize: 32, marginBottom: 8 }}>📋</Text>
                  <Text style={{ fontSize: 15, fontWeight: 'bold', color: '#334155', textAlign: 'center', marginBottom: 6 }}>
                    No hay justificaciones registradas aún
                  </Text>
                  <Text style={{ fontSize: 13, color: '#64748b', textAlign: 'center', lineHeight: 18 }}>
                    Las incidencias pendientes que sean autorizadas por Administración aparecerán listadas aquí con su motivo y detalle.
                  </Text>
                </View>
              ) : (
                incidenciasJustificadas.map((item, idx) => {
                  let d = new Date(item.date);
                  let dateStr = d.getDate() + ' ' + d.toLocaleString('es-ES', { month: 'short' });
                  let justFechaStr = item.justificacion?.fecha ? new Date(item.justificacion.fecha).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                  
                  return (
                    <View 
                      key={item.id || idx}
                      style={{
                        backgroundColor: '#ffffff',
                        borderRadius: 12,
                        padding: 14,
                        marginBottom: 12,
                        borderWidth: 1,
                        borderColor: '#bbf7d0',
                        shadowColor: '#000',
                        shadowOpacity: 0.02,
                        shadowOffset: { width: 0, height: 1 },
                        shadowRadius: 3,
                        elevation: 1
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#0f172a' }}>{item.name}</Text>
                            <View style={{ backgroundColor: '#e2e8f0', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                              <Text style={{ fontSize: 10, color: '#475569', fontWeight: 'bold' }}>{dateStr}</Text>
                            </View>
                          </View>
                          <Text style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                            Proveedor: <Text style={{ fontWeight: '600', color: '#334155' }}>{item.supplier}</Text> • Área: {item.isBarra ? 'Barra' : 'Cocina'}
                          </Text>
                        </View>
                        
                        <TouchableOpacity
                          style={{
                            backgroundColor: '#eef2ff',
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 6,
                            borderWidth: 1,
                            borderColor: '#c7d2fe'
                          }}
                          onPress={() => {
                            setJustificacionesModalVisible(false);
                            navigation.navigate("Pedidos", { highlightOrderId: item.pedidoId });
                          }}
                        >
                          <Text style={{ fontSize: 11, color: '#3730a3', fontWeight: 'bold' }}>Ver Pedido ›</Text>
                        </TouchableOpacity>
                      </View>

                      {/* Estado original */}
                      <View style={{ backgroundColor: '#fef2f2', padding: 6, borderRadius: 6, marginBottom: 8 }}>
                        <Text style={{ fontSize: 11, color: '#991b1b', fontWeight: '500' }}>
                          Incidencia original: {item.estado} {item.diferencia ? `(${item.diferencia > 0 ? '+' : ''}${item.diferencia} ${item.unit})` : ''}
                        </Text>
                      </View>

                      {/* Cuadro verde de justificación */}
                      <View style={{ backgroundColor: '#f0fdf4', borderLeftWidth: 3, borderLeftColor: '#16a34a', padding: 10, borderRadius: 6 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#166534' }}>
                            ✅ Autorizado por: {item.justificacion.por}
                          </Text>
                          {justFechaStr ? (
                            <Text style={{ fontSize: 10, color: '#15803d' }}>{justFechaStr}</Text>
                          ) : null}
                        </View>
                        <Text style={{ fontSize: 12, color: '#14532d', fontWeight: '600', marginBottom: 2 }}>
                          Motivo: <Text style={{ fontWeight: 'normal' }}>{item.justificacion.motivo}</Text>
                        </Text>
                        {item.justificacion.notas ? (
                          <Text style={{ fontSize: 11, color: '#15803d', fontStyle: 'italic', marginTop: 2 }}>
                            Notas: "{item.justificacion.notas}"
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity 
                style={styles.cancelBtn} 
                onPress={() => setJustificacionesModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cerrar</Text>
              </TouchableOpacity>
              
              {incidenciasJustificadas.length > 0 && (
                <TouchableOpacity 
                  style={[styles.saveBtn, { backgroundColor: '#16a34a' }]} 
                  onPress={handleScrollToIncidencias}
                >
                  <Text style={styles.saveBtnText}>Ver en la Lista</Text>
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
  timeRangeTabs: {
    flexDirection: 'row',
    backgroundColor: '#f1f5f9',
    borderRadius: 8,
    padding: 4,
  },
  timeTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  timeTabActive: {
    backgroundColor: '#fff',
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 1,
  },
  timeTabText: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '600'
  },
  timeTabTextActive: {
    color: '#0038A8',
  },
  noDataText: {
    textAlign: 'center',
    color: '#9ca3af',
    fontSize: 12,
    marginTop: 12,
  },
  fulfillmentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 10
  },
  executiveBlock: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: "#000",
    shadowOpacity: 0.02,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 1,
  },
  execRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  execStat: {
    flex: 1,
    alignItems: 'center'
  },
  execDivider: {
    width: 1,
    height: '60%',
    backgroundColor: '#e2e8f0'
  },
  execStatTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#64748b',
    marginBottom: 8
  },
  execStatValue: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0f172a',
    marginBottom: 4
  },
  execStatSub: {
    fontSize: 11,
    color: '#94a3b8',
    textAlign: 'center'
  },
  barsContainer: {
    marginTop: 16,
    gap: 12
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  barLabel: {
    width: 75,
    fontSize: 11,
    fontWeight: 'bold',
    color: '#334155'
  },
  barTrack: {
    flex: 1,
    height: 12,
    backgroundColor: '#f1f5f9',
    borderRadius: 6,
    overflow: 'hidden'
  },
  barFill: {
    height: '100%',
    borderRadius: 6
  },
  barValue: {
    width: 40,
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1e293b',
    textAlign: 'right'
  },
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9'
  },
  kpiLabel: {
    fontSize: 14,
    color: '#475569'
  },
  kpiValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#0f172a'
  },
  inciRow: {
    backgroundColor: '#fff',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#e2e8f0'
  },
  inciRowFirst: {
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  inciTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#334155'
  },
  inciProduct: {
    fontSize: 14,
    color: '#0f172a',
    marginLeft: 22,
    marginBottom: 4,
    fontWeight: '500'
  },
  inciFooter: {
    fontSize: 12,
    color: '#64748b',
    marginLeft: 22
  },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    marginTop: 2,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  filterPillActive: {
    backgroundColor: '#e2e8f0',
    borderColor: '#cbd5e1',
  },
  filterPillText: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '600',
  },
  filterPillTextActive: {
    color: '#0f172a',
    fontWeight: 'bold',
  },
  filterPillJustified: {
    backgroundColor: '#f0fdf4',
    borderColor: '#bbf7d0',
  },
  filterPillJustifiedActive: {
    backgroundColor: '#dcfce7',
    borderColor: '#86efac',
  },
  filterPillJustifiedText: {
    color: '#166534',
  },
  filterPillJustifiedTextActive: {
    color: '#14532d',
    fontWeight: 'bold',
  },
});
