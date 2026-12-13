import React, { createContext, useContext, useState, useEffect } from "react";
import { Alert, Platform } from "react-native";
import { convertQuantity, getFallbackPieceWeight, getFallbackPackageSize } from "../utils/unitConverter.js";
import { auth, db } from "../lib/firebase.js";
import { 
  collection, 
  doc, 
  getDoc,
  setDoc, 
  deleteDoc, 
  onSnapshot, 
  writeBatch, 
  getDocs, 
  updateDoc, 
  FieldPath,
  arrayUnion,
  runTransaction,
  Timestamp,
  query,
  where
} from "firebase/firestore";

import { useAuth } from "./AuthContext";
import { showNotification, vibrateDevice, updateAppBadge } from "../utils/notifications.js";
import {
  getGuayaquilDateStr,
  normalizeSupplierName,
  getCanonicalDailyOrderId,
  isOrderEligibleForConsolidation
} from "../utils/orderConsolidationUtils.js";
import { executeAddPurchaseOrder } from "../utils/purchaseOrderService.js";
import { normalizeOperationalArea } from "../utils/roleUtils.js";

export const InventoryContext = createContext(null);

const DEFAULT_INVENTORY = [
  { id: "ing_1", name: "Harina de Trigo", category: "Secos", currentStock: 25.0, unit: "kg", minStock: 10.0, unitCost: 1.5, status: "active" },
  { id: "ing_2", name: "Azúcar Blanca", category: "Secos", currentStock: 15.0, unit: "kg", minStock: 5.0, unitCost: 1.8, status: "active" },
  { id: "ing_3", name: "Mantequilla sin Sal", category: "Lácteos", currentStock: 8.0, unit: "kg", minStock: 3.0, unitCost: 6.5, status: "active" },
  { id: "ing_4", name: "Leche Entera", category: "Lácteos", currentStock: 12.0, unit: "l", minStock: 5.0, unitCost: 1.2, status: "active" },
  { id: "ing_5", name: "Café en Grano Especial", category: "Barra", currentStock: 5.0, unit: "kg", minStock: 2.0, unitCost: 18.0, status: "active" },
  { id: "ing_6", name: "Huevos Frescos", category: "Lácteos/Frescos", currentStock: 60.0, unit: "u", minStock: 24.0, unitCost: 0.25, status: "active" },
  { id: "ing_7", name: "Chocolate 70%", category: "Repostería", currentStock: 4.5, unit: "kg", minStock: 2.0, unitCost: 12.0, status: "active" },
];

const DEFAULT_RECIPES = [
  {
    id: "rec_1",
    name: "Croissant Tradicional",
    category: "Panadería",
    yields: 12,
    yieldUnit: "u",
    ingredients: [
      { id: "ri_1", ingredientId: "ing_1", amount: 0.5, unit: "kg" },
      { id: "ri_2", ingredientId: "ing_3", amount: 0.25, unit: "kg" },
      { id: "ri_3", ingredientId: "ing_2", amount: 0.05, unit: "kg" },
      { id: "ri_4", ingredientId: "ing_4", amount: 0.2, unit: "l" },
    ],
  },
  {
    id: "rec_2",
    name: "Cappuccino Italiano",
    category: "Barra",
    yields: 1,
    yieldUnit: "u",
    ingredients: [
      { id: "ri_5", ingredientId: "ing_5", amount: 0.018, unit: "kg" },
      { id: "ri_6", ingredientId: "ing_4", amount: 0.15, unit: "l" },
    ],
  },
];

export function InventoryProvider({ children }) {
  const { role, user, usersList } = useAuth();
  const isBodega = (role || "").toLowerCase() === "bodega";
  const [inventory, setInventory] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [production, setProduction] = useState([]);
  const [sales, setSales] = useState([]);
  const [history, setHistory] = useState([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [purchasesLoaded, setPurchasesLoaded] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const inFlightOrderSubmissionsRef = React.useRef(new Map());
  const seededCollectionsRef = React.useRef({ inventory: false, recipes: false });

  // Seed non-blocking only when confirmed empty on server
  const seedDefaultCollection = async (collectionName, defaultData) => {
    try {
      if (!auth.currentUser || !defaultData || defaultData.length === 0) return;
      if (seededCollectionsRef.current[collectionName]) return;
      seededCollectionsRef.current[collectionName] = true;
      console.log(`Auto-seeding ${collectionName} in Firestore...`);
      const batch = writeBatch(db);
      let count = 0;
      defaultData.forEach((item) => {
        if (item && item.id) {
          batch.set(doc(db, collectionName, String(item.id)), item);
          count++;
        }
      });
      if (count > 0) await batch.commit();
    } catch (e) {
      console.warn(`Migration check for ${collectionName}:`, e?.message || e);
    }
  };

  // Real-time synchronization exclusively via onSnapshot (Single Source of Truth)
  useEffect(() => {
    if (!user?.email) {
      setInventory([]);
      setRecipes([]);
      setPurchases([]);
      setProduction([]);
      setSales([]);
      setHistory([]);
      setPurchasesLoaded(false);
      setIsLoaded(false);
      setIsSyncing(false);
      return;
    }

    let isMounted = true;
    const unsubs = [];

    const pendingStatus = {
      inventory: false,
      recipes: false,
      purchases: false,
      production: false,
      sales: false,
      history: false,
    };

    const checkSyncing = (key, hasPending) => {
      if (!isMounted) return;
      pendingStatus[key] = !!hasPending;
      setIsSyncing(Object.values(pendingStatus).some((v) => v));
    };

    const sortByTimestampDesc = (docs, getRawDate) => {
      return docs
        .map((d) => {
          const data = d.data();
          const ts = new Date(getRawDate(data) || 0).getTime() || 0;
          return { ...data, id: d.id, _sortTs: ts };
        })
        .sort((a, b) => b._sortTs - a._sortTs);
    };

    // 1. Inventory listener (attaches immediately without waiting for blocking getDocs)
    let hasInvInitial = false;
    unsubs.push(
      onSnapshot(
        collection(db, "inventory"),
        { includeMetadataChanges: true },
        (snap) => {
          checkSyncing("inventory", snap.metadata.hasPendingWrites);
          if (!snap.metadata.fromCache && snap.empty) {
            seedDefaultCollection("inventory", DEFAULT_INVENTORY);
            return;
          }
          if (hasInvInitial && snap.docChanges().length === 0) return;
          hasInvInitial = true;
          const activeItems = snap.docs
            .map((d) => ({ ...d.data(), id: d.id }))
            .filter((item) => item.status !== "deleted");
          setInventory(activeItems);
        },
        (error) => {
          console.warn("Firestore snapshot error [inventory]:", error.message);
        }
      )
    );

    // 2. Recipes listener
    let hasRecInitial = false;
    unsubs.push(
      onSnapshot(
        collection(db, "recipes"),
        { includeMetadataChanges: true },
        (snap) => {
          checkSyncing("recipes", snap.metadata.hasPendingWrites);
          if (!snap.metadata.fromCache && snap.empty) {
            seedDefaultCollection("recipes", DEFAULT_RECIPES);
            return;
          }
          if (hasRecInitial && snap.docChanges().length === 0) return;
          hasRecInitial = true;
          const recipeList = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
          setRecipes(recipeList);
        },
        (error) => {
          console.warn("Firestore snapshot error [recipes]:", error.message);
        }
      )
    );

    // 3. Purchases listener
    let isFirstPurchasesLoad = true;
    let prevPurchasesMap = new Map();

    unsubs.push(
      onSnapshot(
        collection(db, "purchases"),
        { includeMetadataChanges: true },
        (snap) => {
          checkSyncing("purchases", snap.metadata.hasPendingWrites);
          setPurchasesLoaded(true);

          if (!isFirstPurchasesLoad && snap.docChanges().length === 0) {
            return;
          }

          const purchaseList = sortByTimestampDesc(snap.docs, (data) => data.date);

          if (!isFirstPurchasesLoad && !snap.metadata.hasPendingWrites) {
            snap.docChanges().forEach((change) => {
              const data = change.doc.data();
              const id = change.doc.id;

              if (change.type === "added") {
                showNotification("📦 Nuevo Pedido", {
                  body: `${data.createdByName || "Usuario"} pidió de ${data.supplier}`,
                  tag: "pedido-" + id,
                  requireInteraction: true,
                });
                vibrateDevice([200, 100, 200]);
              } else if (change.type === "modified") {
                const oldData = prevPurchasesMap.get(id);
                if (oldData) {
                  if (data.status === "COMPLETADO" && oldData.status !== "COMPLETADO") {
                    showNotification("✅ Pedido Recibido", {
                      body: `El pedido a ${data.supplier} fue marcado como completado.`,
                      tag: "recepcion-" + id,
                    });
                    vibrateDevice([300, 100, 300]);
                  }

                  const hadDiscrepancy = (oldData.items || []).some(
                    (item) => item.estado === "INCOMPLETO" || item.estado === "SOBRANTE"
                  );
                  const hasDiscrepancy = (data.items || []).some(
                    (item) => item.estado === "INCOMPLETO" || item.estado === "SOBRANTE"
                  );

                  if (hasDiscrepancy && !hadDiscrepancy) {
                    showNotification("⚠️ Incidencia en Pedido", {
                      body: `${data.supplier}: Falta o sobrante detectado.`,
                      tag: "incidencia-" + id,
                      requireInteraction: true,
                    });
                    vibrateDevice([100, 50, 100, 50, 100]);
                  }

                  const oldMsgs = oldData.messages || [];
                  const newMsgs = data.messages || [];
                  if (newMsgs.length > oldMsgs.length) {
                    const lastMsg = newMsgs[newMsgs.length - 1];
                    showNotification("💬 Nuevo Mensaje en Pedido", {
                      body: `${lastMsg.senderName || lastMsg.sender || "Usuario"}: ${lastMsg.text ? lastMsg.text.substring(0, 50) : ""}...`,
                      tag: "mensaje-" + id,
                    });
                    vibrateDevice([100, 50, 100]);
                  }
                }
              }
            });
          }

          prevPurchasesMap.clear();
          purchaseList.forEach((p) => prevPurchasesMap.set(p.id, p));
          isFirstPurchasesLoad = false;

          setPurchases(purchaseList);
        },
        (error) => {
          console.warn("Firestore snapshot error [purchases]:", error.message);
          setPurchasesLoaded(true);
        }
      )
    );

    // 4. Production listener
    let hasProdInitial = false;
    unsubs.push(
      onSnapshot(
        collection(db, "production"),
        { includeMetadataChanges: true },
        (snap) => {
          checkSyncing("production", snap.metadata.hasPendingWrites);
          if (hasProdInitial && snap.docChanges().length === 0) return;
          hasProdInitial = true;
          setProduction(sortByTimestampDesc(snap.docs, (data) => data.date || data.timestamp));
        },
        (error) => {
          console.warn("Firestore snapshot error [production]:", error.message);
        }
      )
    );

    // 5. Sales listener
    let hasSalesInitial = false;
    unsubs.push(
      onSnapshot(
        collection(db, "sales"),
        { includeMetadataChanges: true },
        (snap) => {
          checkSyncing("sales", snap.metadata.hasPendingWrites);
          if (hasSalesInitial && snap.docChanges().length === 0) return;
          hasSalesInitial = true;
          setSales(sortByTimestampDesc(snap.docs, (data) => data.timestamp));
        },
        (error) => {
          console.warn("Firestore snapshot error [sales]:", error.message);
        }
      )
    );

    // 6. History listener
    let hasHistInitial = false;
    unsubs.push(
      onSnapshot(
        collection(db, "history"),
        { includeMetadataChanges: true },
        (snap) => {
          checkSyncing("history", snap.metadata.hasPendingWrites);
          if (hasHistInitial && snap.docChanges().length === 0) return;
          hasHistInitial = true;
          setHistory(sortByTimestampDesc(snap.docs, (data) => data.timestamp));
        },
        (error) => {
          console.warn("Firestore snapshot error [history]:", error.message);
        }
      )
    );

    setIsLoaded(true);

    return () => {
      isMounted = false;
      unsubs.forEach((u) => u());
    };
  }, [user?.email]);

  // --- BUSINESS LOGIC & MUTATIONS (NO OPTIMISTIC SETTERS -> FIRESTORE ONLY) ---

  const logMovement = (
    user,
    action,
    item,
    qty,
    oldStock,
    newStock,
    unit = "",
    details = "",
    ingredientId = null
  ) => {
    const newLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      user: user || "Chef / Usuario",
      user_name: user || "Chef / Usuario",
      action,
      ingredientId,
      ingredientName: item,
      change: Number(qty),
      unit: unit || "u",
      newStock: Number(newStock),
      details,
    };

    return (async () => {
      try {
        await setDoc(doc(db, "history", newLog.id), newLog);
      } catch (err) {
        console.error("Error logging movement to Firestore:", err);
      }
    })();

    return newLog;
  };

  const deductStock = (
    ingredientId,
    amount,
    unit,
    user = "Chef / Usuario",
    action = "DEDUCCIÓN",
    allowNegative = false
  ) => {
    const targetIngredient = inventory.find((ing) => String(ing.id) === String(ingredientId));

    if (!targetIngredient) {
      return {
        blocked: true,
        reason: "INGREDIENT_NOT_FOUND",
        message: `El ingrediente no fue encontrado.`,
      };
    }

    const reqAmount = parseFloat(String(amount || "").replace(",", "."));
    if (isNaN(reqAmount) || reqAmount <= 0) {
      return {
        blocked: true,
        reason: "INVALID_AMOUNT",
        message: "Cantidad inválida.",
      };
    }

    let requiredInStockUnit;
    try {
      requiredInStockUnit = convertQuantity(
        reqAmount,
        unit,
        targetIngredient.unit,
        {
          density: targetIngredient.density,
          pieceWeight: targetIngredient.pieceWeight,
          purchasePackageSize: targetIngredient.purchasePackageSize,
          ingredientName: targetIngredient.name,
        }
      );
    } catch (err) {
      requiredInStockUnit = reqAmount;
    }

    const currentStock = Number(targetIngredient.currentStock || 0);

    if (!allowNegative && !action.includes("VENTA") && currentStock < requiredInStockUnit) {
      const missingInStockUnit = requiredInStockUnit - currentStock;
      let missingInRequestedUnit;
      try {
        missingInRequestedUnit = convertQuantity(
          missingInStockUnit,
          targetIngredient.unit,
          unit,
          {
            density: targetIngredient.density,
            pieceWeight: targetIngredient.pieceWeight,
            purchasePackageSize: targetIngredient.purchasePackageSize,
            ingredientName: targetIngredient.name,
          }
        );
      } catch (e) {
        missingInRequestedUnit = missingInStockUnit;
      }

      const buffer = targetIngredient.minStock
        ? Math.max(0, targetIngredient.minStock - currentStock)
        : 0;
      const totalToBuyInStockUnit = missingInStockUnit + buffer;
      let totalToBuyInRequestedUnit;
      try {
        totalToBuyInRequestedUnit = convertQuantity(
          totalToBuyInStockUnit,
          targetIngredient.unit,
          unit,
          {
            density: targetIngredient.density,
            pieceWeight: targetIngredient.pieceWeight,
            purchasePackageSize: targetIngredient.purchasePackageSize,
            ingredientName: targetIngredient.name,
          }
        );
      } catch (e) {
        totalToBuyInRequestedUnit = totalToBuyInStockUnit;
      }

      const estimatedCost = totalToBuyInStockUnit * (targetIngredient.unitCost || 0);

      const cleanQty = (n) =>
        Math.abs(n - Math.round(n)) < 0.01 ? Math.round(n) : Number(n.toFixed(2));
      const exactMissingClean = cleanQty(missingInRequestedUnit);
      const recommendedClean = cleanQty(totalToBuyInRequestedUnit);

      return {
        blocked: true,
        reason: "INSUFFICIENT_STOCK",
        ingredientId,
        ingredientName: targetIngredient.name,
        currentStockUnit: targetIngredient.unit,
        missingAmount: exactMissingClean,
        recommendedPurchase: {
          ingredientId,
          ingredientName: targetIngredient.name,
          exactMissing: exactMissingClean,
          recommendedQty: recommendedClean,
          unit: unit,
          estimatedCost: Number(estimatedCost.toFixed(2)),
          message: `Comprar al menos ${recommendedClean} ${unit}. Costo est. $${estimatedCost.toFixed(2)}`,
        },
      };
    }

    const newStock = Number((currentStock - requiredInStockUnit).toFixed(4));

    logMovement(
      user,
      action,
      targetIngredient.name,
      -reqAmount,
      currentStock,
      newStock,
      unit,
      `Deducción de ${reqAmount} ${unit}`,
      ingredientId
    );

    return (async () => {
      try {
        await setDoc(
          doc(db, "inventory", ingredientId),
          { currentStock: newStock },
          { merge: true }
        );
      } catch (err) {
        console.error("Error updating ingredient stock:", err);
      }
    })();

    return {
      success: true,
      blocked: false,
      deductedInStockUnit: requiredInStockUnit,
    };
  };

  const addPurchaseOrder = async (order) => {
    try {
      return await executeAddPurchaseOrder({
        order,
        isBodega,
        isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
        usersList,
        purchases,
        purchasesLoaded,
        firestore: {
          db,
          doc,
          collection,
          query,
          where,
          getDocs,
          runTransaction,
        },
        inFlightMap: inFlightOrderSubmissionsRef.current,
      });
    } catch (err) {
      console.error("Error al agregar orden de compra en Firestore:", err, err?.stack);
      throw err;
    }
  };

    const addPurchaseOrderIssueMessage = async (msgId, createdAt, orderId, itemId, itemName, text, targetArea) => {
    try {
      const currentUserData = usersList.find(u => u.email.toLowerCase() === user.email.toLowerCase());
      const roleStr = currentUserData?.role || role || "Usuario";
      
      const message = {
        id: msgId,
        itemId: itemId,
        texto: text.trim(),
        createdBy: user.email,
        createdByName: user.displayName || currentUserData?.name || user.email.split('@')[0],
        createdByRole: roleStr,
        createdAt: createdAt
      };
      
      await updateDoc(doc(db, "purchases", String(orderId)), {
        issueMessages: arrayUnion(message)
      });
      
      let targetRole = "bodega";
      if (roleStr.toLowerCase() === "bodega") {
        targetRole = targetArea === "barra" ? "barra" : "cocina";
      }
      
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : "";
        fetch("/api/notifications/issue", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ orderId, itemName, text, targetRole })
        }).catch(err => console.warn("Failed to request push notification:", err));
      } catch (tokenErr) {
        console.warn("Failed to get auth token for issue push:", tokenErr);
      }
    } catch (err) {
      console.error("Error adding purchase order issue message:", err);
      throw err;
    }
  };

  const resolvePurchaseOrderIssue = async (orderId, itemId) => {
    try {
      const currentUserData = usersList.find(u => u.email.toLowerCase() === user.email.toLowerCase());
      const effectiveRole = (role || currentUserData?.role || "").toLowerCase();
      if (effectiveRole === "bodega") {
        throw new Error("Los usuarios con rol Bodega no pueden marcar novedades como resueltas.");
      }
      const resolvedByName = user.displayName || currentUserData?.name || user.email.split('@')[0];
      
      await updateDoc(
        doc(db, "purchases", String(orderId)),
        new FieldPath("issueStatus", String(itemId)),
        {
          status: "resolved",
          resolvedAt: new Date().toISOString(),
          resolvedBy: user.email,
          resolvedByName: resolvedByName
        }
      );
    } catch (err) {
      console.error("Error resolving issue:", err);
      throw err;
    }
  };

  const dismissDashboardIncidencia = async (orderId, itemId) => {
    try {
      const userEmail = (user?.email || "").trim().toLowerCase();
      if (userEmail !== "abadedu38@gmail.com") {
        throw new Error("Solo Eduardo Abad está autorizado para descartar incidencias del Dashboard.");
      }
      const currentUserData = usersList.find(u => u.email.toLowerCase() === user.email.toLowerCase());
      const dismissedByName = user.displayName || currentUserData?.name || user.email.split('@')[0];

      await updateDoc(
        doc(db, "purchases", String(orderId)),
        new FieldPath("dashboardDismissed", String(itemId)),
        {
          dismissedAt: new Date().toISOString(),
          dismissedBy: user.email,
          dismissedByName: dismissedByName
        }
      );
    } catch (err) {
      console.error("Error descartando incidencia del Dashboard:", err);
      throw err;
    }
  };

  const addPurchaseOrderMessage = async (orderId, message) => {
    try {
      await updateDoc(doc(db, "purchases", String(orderId)), {
        messages: arrayUnion(message),
      });

      // Request Push Notification
      try {
        const currentUser = auth.currentUser;
        const token = currentUser ? await currentUser.getIdToken() : "";
        fetch("/api/notifications/order", {
          method: "POST",
          headers: { 
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ 
            orderId, 
            senderName: message.senderEmail.split('@')[0], // Extract a simple name
            text: message.text 
          })
        }).catch(err => console.warn("Failed to request push notification:", err));
      } catch (tokenErr) {
        console.warn("Failed to get auth token for order push:", tokenErr);
      }

    } catch (e) {
      console.error("Error adding message to purchase order:", e);
    }
  };

  const updatePurchaseOrder = (id, newStatus, updatedItems, notes, supplier = undefined, extraPayload = {}) => {
    return (async () => {
      try {
        const payload = {
          status: newStatus,
          items: updatedItems,
          ...extraPayload
        };
        if (notes !== undefined) {
          payload.notes = notes;
        }
        if (supplier !== undefined) {
          payload.supplier = supplier;
        }
        await setDoc(doc(db, "purchases", String(id)), payload, { merge: true });
      } catch (e) {
        console.error("Error updating purchase order in Firestore:", e);
        throw e;
      }
    })();
  };

  const receiveItemsInOrder = async (orderId, deltas, userDetails, notes, hasIncidence, receptionId) => {
    if (isBodega || (userDetails?.role || "").toLowerCase() === "bodega") {
      throw new Error("Los usuarios con rol Bodega no están autorizados para registrar productos como recibidos.");
    }
    try {
      const orderRef = doc(db, "purchases", String(orderId));
      
      await runTransaction
(db, async (transaction) => {
        // 1. LECTURAS
        const orderDoc = await transaction.get(orderRef);
        if (!orderDoc.exists()) {
          throw new Error("El pedido no existe.");
        }
        const orderData = orderDoc.data();

        // Idempotency check: Evitar procesar dos veces el mismo envío (receptionId)
        const processedReceptions = orderData.processedReceptions || [];
        if (processedReceptions.includes(receptionId)) {
          return; // Ya procesado, ignorar silenciosamente y reportar éxito (idempotente)
        }

        // Extraer IDs únicos de ingredientes para leer cada uno UNA sola vez
        const uniqueIngIds = [...new Set(Object.values(deltas).map(d => String(d.ingredientId)))];
        const inventoryCache = {};
        for (const ingId of uniqueIngIds) {
          const ingRef = doc(db, "inventory", ingId);
          const ingSnap = await transaction.get(ingRef);
          if (ingSnap.exists()) {
            inventoryCache[ingId] = { ref: ingRef, data: ingSnap.data() };
          }
        }

        // 2. ACUMULACIÓN Y CÁLCULOS EN MEMORIA (Transaccional)
        const ingUpdates = {}; // ingId -> { addedStock, addedCost, reqAmountSum, unit }
        
        for (const itemId in deltas) {
          const delta = deltas[itemId];
          const targetInv = inventoryCache[String(delta.ingredientId)];
          if (targetInv) {
            const ingData = targetInv.data;
            const reqAmount = delta.receivingNow;
            
            // Misma lógica de conversión de addPurchase
            const effectivePkgSize = ingData.purchasePackageSize || getFallbackPackageSize(ingData.name);
            let addedAmountInStockUnit = 0;
            if (effectivePkgSize && effectivePkgSize > 0 && delta.unit !== ingData.unit) {
              addedAmountInStockUnit = reqAmount * effectivePkgSize;
            } else {
              addedAmountInStockUnit = convertQuantity(reqAmount, delta.unit, ingData.unit, {
                density: ingData.density,
                pieceWeight: ingData.pieceWeight || getFallbackPieceWeight(ingData.name),
                purchasePackageSize: effectivePkgSize,
                ingredientName: ingData.name,
              });
            }
            
            if (!ingUpdates[delta.ingredientId]) {
              ingUpdates[delta.ingredientId] = { addedStock: 0, addedCost: 0, reqAmountSum: 0, unit: delta.unit };
            }
            ingUpdates[delta.ingredientId].addedStock += addedAmountInStockUnit;
            ingUpdates[delta.ingredientId].addedCost += delta.proportionalCost;
            ingUpdates[delta.ingredientId].reqAmountSum += reqAmount;
          }
        }

        // 3. DIAGNÓSTICO FRESCO DEL PEDIDO (Order)
        const currentItems = orderData.items || [];
        const updatedItems = currentItems.map(item => {
          const delta = deltas[item.id];
          if (delta) {
            const newReceivedQty = Number((item.receivedQty || 0)) + Number(delta.receivingNow);
            const orderedQty = Number(item.orderedQty || 0);
            const diferencia = newReceivedQty - orderedQty;
            
            let estadoItem = "COMPLETO";
            if (diferencia < 0) estadoItem = "INCOMPLETO";
            else if (diferencia > 0) estadoItem = "SOBRANTE";
            
            return {
              ...item,
              receivedQty: newReceivedQty,
              estado: estadoItem,
              diferencia: diferencia,
              receivedAt: new Date().toISOString(),
              receivedBy: userDetails.email || "",
              receivedByName: userDetails.name || userDetails.email || "Usuario"
            };
          }
          return item;
        });

        // Autodiagnóstico del estatus basado en el resultado fresco
        const isFullyReceived = updatedItems.every(i => (i.receivedQty || 0) >= (i.orderedQty || 0));
        const isPartiallyReceived = updatedItems.some(i => (i.receivedQty || 0) > 0);
        
        let finalStatus;
        const previousStatus = orderData.status;
        if (hasIncidence || previousStatus === "Recibido con Incidencia") {
          finalStatus = "Recibido con Incidencia";
        } else {
          finalStatus = isFullyReceived ? "Completado" : (isPartiallyReceived ? "Incompleto" : "Pendiente");
        }

        const extraPayload = {};
        if (finalStatus === "Completado" || finalStatus === "Recibido con Incidencia" || finalStatus === "Incompleto") {
          extraPayload.received = true;
          extraPayload.receivedAt = Timestamp.now();
          extraPayload.receivedBy = userDetails.email || "";
          extraPayload.receivedByName = userDetails.name || userDetails.email || "Usuario";
        }

        // 4. ESCRITURAS (Order, Inventory, History)
        
        // A) Actualizar Inventario y crear Registros de Historial (History)
        for (const ingId in ingUpdates) {
          const updates = ingUpdates[ingId];
          const invData = inventoryCache[ingId].data;
          const invRef = inventoryCache[ingId].ref;
          
          const oldStock = Number(invData.currentStock || 0);
          const newStock = Number((oldStock + updates.addedStock).toFixed(4));
          const previousTotalValue = oldStock * Number(invData.unitCost || 0);
          const newTotalCost = previousTotalValue + updates.addedCost;
          const newUnitCost = newStock > 0 ? newTotalCost / newStock : Number(invData.unitCost || 0);

          // Escribir a inventario
          transaction.update(invRef, {
            currentStock: newStock,
            unitCost: newUnitCost
          });

          // Escribir a historial
          const newLogId = `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
          const newLog = {
            id: newLogId,
            timestamp: new Date().toISOString(),
            user: userDetails.name || "Usuario",
            user_name: userDetails.name || "Usuario",
            action: "COMPRA",
            ingredientId: ingId,
            ingredientName: invData.name,
            change: Number(updates.reqAmountSum),
            unit: updates.unit || "u",
            newStock: Number(newStock),
            details: `Ingreso por compra de ${orderData.supplier || "Proveedor"}`,
          };
          const logRef = doc(db, "history", newLogId);
          transaction.set(logRef, newLog);
        }

        // B) Actualizar el Pedido
        const updatePayload = {
          status: finalStatus,
          items: updatedItems,
          processedReceptions: [...processedReceptions, receptionId],
          ...extraPayload
        };
        if (notes !== undefined) {
          updatePayload.notes = notes;
        }

        transaction.update(orderRef, updatePayload);
      });
      
      return true;
    } catch (e) {
      console.error("Error receiving items via transaction:", e);
      throw e;
    }
  };

  const addPurchaseOrderIncident = async (orderId, incidentData) => {
    try {
      const orderRef = doc(db, "purchases", String(orderId));
      const orderSnap = await getDoc(orderRef);
      if (!orderSnap.exists()) return false;
      const orderData = orderSnap.data();

      const {
        motivo,
        detalle,
        afectaTodoElPedido,
        itemIdsAfectados = [],
        usuario = "Bodega",
        rol = "bodega",
      } = incidentData;

      const textoCompleto = detalle ? `${motivo}: ${detalle}` : motivo;
      const nowIso = new Date().toISOString();
      const novedadObj = {
        id: `nov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        fecha: nowIso,
        usuario,
        rol,
        motivo,
        detalle: detalle || "",
        texto: textoCompleto,
        afectaTodoElPedido: Boolean(afectaTodoElPedido),
        itemIdsAfectados: itemIdsAfectados || []
      };

      const existingNovedades = orderData.novedades || [];
      const updatedNovedades = [...existingNovedades, novedadObj];

      // Actualizar items afectados
      const currentItems = orderData.items || [];
      const updatedItems = currentItems.map(item => {
        const estaAfectado = afectaTodoElPedido || (itemIdsAfectados && itemIdsAfectados.includes(item.id));
        if (estaAfectado) {
          const received = Number(item.receivedQty || 0);
          const ordered = Number(item.orderedQty || 0);
          return {
            ...item,
            novedad: textoCompleto,
            novedadPor: usuario,
            novedadRol: rol,
            novedadFecha: nowIso,
            estado: received < ordered ? "NO COMPRADO (INCIDENCIA)" : (item.estado || "INCOMPLETO"),
            diferencia: received - ordered
          };
        }
        return item;
      });

      const timeStr = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
      const updatedNotes = orderData.notes
        ? `${orderData.notes}\n⚠️ [Novedad ${rol.toUpperCase()} - ${timeStr}]: ${textoCompleto}`
        : `⚠️ [Novedad ${rol.toUpperCase()} - ${timeStr}]: ${textoCompleto}`;

      await updateDoc(orderRef, {
        status: "Recibido con Incidencia",
        hasIncidence: true,
        novedades: updatedNovedades,
        novedadBodega: textoCompleto,
        novedadPor: usuario,
        novedadFecha: nowIso,
        notes: updatedNotes,
        items: updatedItems
      });

      // 1. Identificar productos afectados a partir de incidentData
      const affectedItems = currentItems.filter(item => 
        Boolean(afectaTodoElPedido) || (Array.isArray(itemIdsAfectados) && itemIdsAfectados.some(aid => String(aid) === String(item.id)))
      );

      // 2. Determinar el área de cada producto afectado utilizando item.area y metadatos propios para históricos
      const determineItemArea = (item) => {
        const directArea = normalizeOperationalArea(item.area);
        if (directArea) return directArea;
        const roleMeta = normalizeOperationalArea(item.createdByRole);
        if (roleMeta) return roleMeta;
        const creatorEmail = String(item.createdBy || "").toLowerCase().trim();
        if (creatorEmail && Array.isArray(usersList)) {
          const matchedUser = usersList.find(
            (u) => String(u?.email || "").toLowerCase().trim() === creatorEmail
          );
          if (matchedUser) {
            const profRole = normalizeOperationalArea(matchedUser.role);
            if (profRole) return profRole;
            const opAreas = [...new Set((matchedUser.areas || []).map(normalizeOperationalArea).filter(Boolean))];
            if (opAreas.length === 1) return opAreas[0];
          }
        }
        return null;
      };

      // Mapear áreas afectadas agrupando los insumos correspondientes sin duplicar
      const areasToNotify = new Set();
      const itemsByArea = { cocina: [], barra: [] };

      affectedItems.forEach(item => {
        const area = determineItemArea(item);
        if (area === "cocina" || area === "barra") {
          areasToNotify.add(area);
          if (!itemsByArea[area]) itemsByArea[area] = [];
          itemsByArea[area].push(item);
        }
      });

      // Si incidentData no permite identificar correctamente los productos afectados, no inventar destinatarios
      if (affectedItems.length === 0 || areasToNotify.size === 0) {
        console.warn("[FCM Incident Push] No se pudieron identificar áreas válidas para los productos afectados:", {
          afectaTodoElPedido,
          itemIdsAfectados,
          totalItems: currentItems.length,
          affectedItemsCount: affectedItems.length
        });
      } else {
        // Notificar por separado a Cocina y Barra (si aplica a ambas) sin duplicar destinatarios
        try {
          const currentUser = auth.currentUser;
          const token = currentUser ? await currentUser.getIdToken() : "";
          if (token) {
            for (const targetRole of Array.from(areasToNotify)) {
              const areaItems = itemsByArea[targetRole] || [];
              const areaItemNames = areaItems.map(i => i.name).filter(Boolean).slice(0, 3).join(", ");
              const supplierName = orderData.supplier || "Pedido";
              const descriptiveName = areaItemNames ? `${supplierName} (${areaItemNames})` : supplierName;

              try {
                const response = await fetch("/api/notifications/issue", {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                  },
                  body: JSON.stringify({
                    orderId,
                    itemName: descriptiveName,
                    text: textoCompleto,
                    targetRole
                  })
                });
                if (!response.ok) {
                  let errorDetail = "";
                  try {
                    errorDetail = await response.text();
                  } catch (_) {
                    errorDetail = response.statusText || "Error desconocido";
                  }
                  console.error(`[FCM Incident Push Error] Falló notificación para ${targetRole} - Código HTTP: ${response.status}, Mensaje: ${errorDetail}`);
                } else {
                  console.log(`[FCM Incident Push Success] Notificación enviada exitosamente a ${targetRole} para pedido ${orderId}`);
                }
              } catch (areaFetchErr) {
                // Conservar la novedad guardada y registrar el error para diagnóstico
                console.error(`[FCM Incident Push Network Error] Error enviando push a ${targetRole}:`, areaFetchErr);
              }
            }
          } else {
            console.warn("[FCM Incident Push] No se pudo obtener idToken del usuario autenticado");
          }
        } catch (pushErr) {
          console.error("[FCM Incident Push Error General]:", pushErr);
        }
      }

      return true;
    } catch (e) {
      console.error("Error al registrar novedad de compra:", e);
      throw e;
    }
  };

  const deletePurchaseOrder = async (id) => {
    try {
      await deleteDoc(doc(db, "purchases", String(id)));
      return true;
    } catch (e) {
      console.error("Error en deletePurchaseOrder:", e);
      throw e;
    }
  };

  const deleteAllPurchaseOrders = async () => {
    try {
      const snap = await getDocs(collection(db, "purchases"));
      const batch = writeBatch(db);
      snap.docs.forEach((docSnap) => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();
      return true;
    } catch (e) {
      console.error("Error en deleteAllPurchaseOrders:", e);
      throw e;
    }
  };

  const addPurchase = (purchaseData, user = "Chef / Usuario", skipPurchaseRecord = false) => {
    const { ingredientId, amount, unit, totalCost, supplier } = purchaseData;
    const reqAmount = parseFloat(String(amount || "").replace(",", "."));
    if (isNaN(reqAmount) || reqAmount <= 0) {
      throw new Error(`Cantidad de compra inválida: ${amount}`);
    }

    const targetIngredient = inventory.find((ing) => String(ing.id) === String(ingredientId));
    if (!targetIngredient)
      throw new Error(`Ingrediente ${ingredientId} no encontrado`);

    const effectivePkgSize =
      targetIngredient.purchasePackageSize ||
      getFallbackPackageSize(targetIngredient.name);

    let addedAmountInStockUnit;
    if (
      effectivePkgSize &&
      effectivePkgSize > 0 &&
      unit !== targetIngredient.unit
    ) {
      addedAmountInStockUnit = reqAmount * effectivePkgSize;
    } else {
      addedAmountInStockUnit = convertQuantity(
        reqAmount,
        unit,
        targetIngredient.unit,
        {
          density: targetIngredient.density,
          pieceWeight:
            targetIngredient.pieceWeight ||
            getFallbackPieceWeight(targetIngredient.name),
          purchasePackageSize: effectivePkgSize,
          ingredientName: targetIngredient.name,
        }
      );
    }
    const oldStock = Number(targetIngredient.currentStock || 0);
    const newStock = Number((oldStock + addedAmountInStockUnit).toFixed(4));

    const previousTotalValue = oldStock * (targetIngredient.unitCost || 0);
    const purchaseCost = Number(totalCost) || 0;
    const newTotalCost = previousTotalValue + purchaseCost;
    const newUnitCost =
      newStock > 0 ? newTotalCost / newStock : targetIngredient.unitCost || 0;

    const timestamp = new Date().toISOString();
    logMovement(
      user,
      "COMPRA",
      targetIngredient.name,
      amount,
      oldStock,
      newStock,
      unit,
      `Ingreso por compra de ${supplier || "Proveedor"}`,
      ingredientId
    );

    return (async () => {
      try {
        await setDoc(
          doc(db, "inventory", ingredientId),
          {
            currentStock: newStock,
            unitCost: Number(newUnitCost.toFixed(4)),
          },
          { merge: true }
        );

        if (!skipPurchaseRecord) {
          const purId = `PUR_${Date.now()}`;
          await setDoc(doc(db, "purchases", purId), {
            id: purId,
            supplier: supplier || targetIngredient.supplier || "Varios",
            date: timestamp,
            status: "Completado",
            notes: purchaseData.notes || "",
            items: [
              {
                id: `item_${Date.now()}`,
                ingredientId,
                name: targetIngredient.name,
                orderedQty: reqAmount,
                receivedQty: reqAmount,
                cost: purchaseCost,
                unit,
              },
            ],
          });
        }
      } catch (err) {
        console.error("Error adding purchase to Firestore:", err);
      }
    })();
  };

  const addProduction = (recipeId, batches = 1, user = "Chef / Usuario") => {
    const numBatches = Number(batches);
    if (isNaN(numBatches) || numBatches <= 0) {
      return {
        blocked: true,
        reason: "INVALID_BATCHES",
        message: "Cantidad de lotes inválida.",
      };
    }

    const recipe = recipes.find((r) => r.id === recipeId);
    if (!recipe)
      return {
        blocked: true,
        reason: "RECIPE_NOT_FOUND",
        message: "Receta no encontrada.",
      };

    const missingIngredients = [];
    const deductionsPlan = [];

    for (const item of recipe.ingredients || []) {
      const ing = inventory.find((i) => String(i.id) === String(item.ingredientId));
      if (!ing)
        return {
          blocked: true,
          reason: "MISSING_INGREDIENT",
          message: `Falta insumo.`,
        };

      const totalRequiredAmount = item.amount * numBatches;
      let requiredInStockUnit;
      try {
        requiredInStockUnit = convertQuantity(
          totalRequiredAmount,
          item.unit,
          ing.unit,
          {
            density: ing.density,
            pieceWeight: ing.pieceWeight,
            purchasePackageSize: ing.purchasePackageSize,
            ingredientName: ing.name,
          }
        );
      } catch (e) {
        requiredInStockUnit = totalRequiredAmount;
      }

      const ingStock = Number(ing.currentStock || 0);
      if (ingStock < requiredInStockUnit) {
        const missingInStock = requiredInStockUnit - ingStock;
        let missingInReqUnit;
        try {
          missingInReqUnit = convertQuantity(
            missingInStock,
            ing.unit,
            item.unit,
            {
              density: ing.density,
              pieceWeight: ing.pieceWeight,
              purchasePackageSize: ing.purchasePackageSize,
              ingredientName: ing.name,
            }
          );
        } catch (e) {
          missingInReqUnit = missingInStock;
        }

        const cleanQty = (n) =>
          Math.abs(n - Math.round(n)) < 0.01 ? Math.round(n) : Number(n.toFixed(2));
        missingIngredients.push({
          ingredientId: ing.id,
          ingredientName: ing.name,
          currentStockUnit: ing.unit,
          missingAmount: cleanQty(missingInReqUnit),
          estimatedCost: Number(
            (missingInStock * (ing.unitCost || 0)).toFixed(2)
          ),
        });
      } else {
        deductionsPlan.push({
          ingredientId: ing.id,
          amountToDeduct: totalRequiredAmount,
          unit: item.unit,
        });
      }
    }

    if (missingIngredients.length > 0) {
      return {
        blocked: true,
        reason: "INSUFFICIENT_STOCK_FOR_PRODUCTION",
        missingIngredients,
        message: `Producción bloqueada por insumos insuficientes.`,
      };
    }

    let totalCostOfRawMaterials = 0;
    deductionsPlan.forEach((plan) => {
      const ing = inventory.find((i) => String(i.id) === String(plan.ingredientId));
      if (ing) {
        let reqInStockUnit = plan.amountToDeduct;
        try {
          reqInStockUnit = convertQuantity(
            plan.amountToDeduct,
            plan.unit,
            ing.unit,
            { density: ing.density }
          );
        } catch (e) {}
        totalCostOfRawMaterials += reqInStockUnit * (ing.unitCost || 0);
      }
      deductStock(
        plan.ingredientId,
        plan.amountToDeduct,
        plan.unit,
        user,
        `PRODUCCIÓN (${recipe.name})`
      );
    });

    const totalUnitsProduced = (recipe.yields || 1) * numBatches;
    const yieldUnit = recipe.yieldUnit || "u";

    const targetProd = inventory.find(
      (i) => i.name.trim().toLowerCase() === recipe.name.trim().toLowerCase()
    );

    if (targetProd) {
      let addedQtyInStockUnit = totalUnitsProduced;
      try {
        addedQtyInStockUnit = convertQuantity(
          totalUnitsProduced,
          yieldUnit,
          targetProd.unit,
          { density: targetProd.density }
        );
      } catch (e) {
        addedQtyInStockUnit = totalUnitsProduced;
      }

      const oldStock = Number(targetProd.currentStock || 0);
      const newStock = Number((oldStock + addedQtyInStockUnit).toFixed(4));
      const prevTotalValue = oldStock * (targetProd.unitCost || 0);
      const newTotalValue = prevTotalValue + totalCostOfRawMaterials;
      const newUnitCost =
        newStock > 0
          ? Number((newTotalValue / newStock).toFixed(4))
          : targetProd.unitCost || 0;

      logMovement(
        user,
        "PRODUCCIÓN",
        targetProd.name,
        addedQtyInStockUnit,
        oldStock,
        newStock,
        targetProd.unit,
        `Ingreso por producción de ${numBatches} lotes (${recipe.name})`,
        targetProd.id
      );

      return (async () => {
        try {
          await setDoc(
            doc(db, "inventory", targetProd.id),
            { currentStock: newStock, unitCost: newUnitCost },
            { merge: true }
          );
        } catch (err) {
          console.error("Error updating production product in Firestore:", err);
        }
      })();
    } else {
      const unitCost =
        totalUnitsProduced > 0
          ? Number((totalCostOfRawMaterials / totalUnitsProduced).toFixed(4))
          : 0;
      const newProd = {
        id: `ing_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: recipe.name,
        category: recipe.category || "Producción",
        currentStock: Number(totalUnitsProduced.toFixed(4)),
        unit: yieldUnit,
        minStock: 0,
        unitCost: unitCost,
        status: "active",
      };

      logMovement(
        user,
        "PRODUCCIÓN",
        newProd.name,
        totalUnitsProduced,
        0,
        totalUnitsProduced,
        yieldUnit,
        `Ingreso inicial por producción de ${numBatches} lotes`,
        newProd.id
      );

      return (async () => {
        try {
          await setDoc(doc(db, "inventory", newProd.id), newProd);
        } catch (err) {
          console.error("Error creating production product in Firestore:", err);
        }
      })();
    }

    return (async () => {
      try {
        const prodId = `prod_${Date.now()}`;
        await setDoc(doc(db, "production", prodId), {
          id: prodId,
          timestamp: new Date().toISOString(),
          date: new Date().toISOString(),
          recipe_id: recipeId,
          recipe_name: recipe.name,
          batches: numBatches,
          total_units_produced: recipe.yields * numBatches,
          yield_unit: recipe.yieldUnit,
          user_name: user,
        });
      } catch (err) {
        console.error("Error adding production log to Firestore:", err);
      }
    })();

    return { success: true, blocked: false };
  };

  const addSale = (soldItems, user = "Mesero / Cajero") => {
    if (!soldItems || !Array.isArray(soldItems) || soldItems.length === 0) {
      return {
        blocked: true,
        reason: "EMPTY_SALE",
        message: "Agregue al menos un plato a la jornada.",
      };
    }

    const allRequired = {};

    for (const item of soldItems) {
      if (!item.quantity || item.quantity <= 0) continue;

      const recipe = recipes.find((r) => r.id === item.recipeId);
      if (!recipe) {
        return {
          blocked: true,
          reason: "RECIPE_NOT_FOUND",
          message: `El plato "${item.name || item.recipeId}" no fue encontrado en el catálogo de recetas.`,
        };
      }

      if (!recipe.ingredients || recipe.ingredients.length === 0) {
        return {
          blocked: true,
          reason: "NO_RECIPE_INGREDIENTS",
          message: `El plato "${recipe.name}" no tiene ingredientes ni ficha técnica asignada. Agregue insumos a la receta antes de venderlo.`,
        };
      }

      for (const ing of recipe.ingredients) {
        const invItem = inventory.find((i) => String(i.id) === String(ing.ingredientId));
        if (!invItem) continue;

        let requiredInStockUnit;
        try {
          requiredInStockUnit = convertQuantity(
            ing.amount * item.quantity,
            ing.unit,
            invItem.unit,
            {
              density: invItem.density,
              pieceWeight: invItem.pieceWeight,
              purchasePackageSize: invItem.purchasePackageSize,
              ingredientName: invItem.name,
            }
          );
        } catch (e) {
          requiredInStockUnit = ing.amount * item.quantity;
        }

        if (!allRequired[ing.ingredientId]) {
          allRequired[ing.ingredientId] = {
            ingredientId: ing.ingredientId,
            totalRequiredAmount: 0,
            unit: invItem.unit,
          };
        }

        allRequired[ing.ingredientId].totalRequiredAmount += requiredInStockUnit;
      }
    }

    const missingIngredients = [];
    const deductionsPlan = [];

    for (const key in allRequired) {
      const req = allRequired[key];
      const invItem = inventory.find((i) => String(i.id) === String(req.ingredientId));
      if (!invItem) continue;

      const currentStock = Number(invItem.currentStock || 0);
      if (currentStock < req.totalRequiredAmount) {
        missingIngredients.push({
          ingredientId: invItem.id,
          ingredientName: invItem.name,
          currentStockUnit: invItem.unit,
          missingAmount: req.totalRequiredAmount - currentStock,
        });
      }

      deductionsPlan.push({
        ingredientId: invItem.id,
        amountToDeduct: req.totalRequiredAmount,
        unit: invItem.unit,
      });
    }

    deductionsPlan.forEach((plan) => {
      deductStock(
        plan.ingredientId,
        plan.amountToDeduct,
        plan.unit,
        user,
        `VENTA DE SERVICIO`,
        true
      );
    });

    const deductedIngredients = deductionsPlan.map((plan) => {
      const invItem = inventory.find((i) => String(i.id) === String(plan.ingredientId));
      return {
        ingredientId: plan.ingredientId,
        name: invItem ? invItem.name : "Insumo",
        deductedAmount: Number(plan.amountToDeduct.toFixed(2)),
        unit: plan.unit,
      };
    });

    const formattedSoldItems = soldItems.map((item) => {
      const recipe = recipes.find(
        (r) =>
          r.id === item.recipeId ||
          (r.name &&
            item.name &&
            r.name.toLowerCase().trim() === item.name.toLowerCase().trim())
      );
      const recipeName =
        item.name ||
        item.recipeName ||
        item.recipe_name ||
        (recipe ? recipe.name : "Plato");
      return {
        recipeId: item.recipeId || (recipe ? recipe.id : ""),
        name: recipeName,
        recipeName: recipeName,
        quantity: Number(item.quantity),
        price: item.price || (recipe ? recipe.price : 0),
      };
    });

    const newSaleRecord = {
      id: `sale_${Date.now()}`,
      timestamp: new Date().toISOString(),
      user,
      user_name: user,
      items: formattedSoldItems,
      dishes: formattedSoldItems,
      deductedIngredients,
      status: "PROCESADA",
    };

    return (async () => {
      try {
        await setDoc(doc(db, "sales", newSaleRecord.id), newSaleRecord);
      } catch (err) {
        console.error("Error al guardar venta en Firestore:", err);
      }
    })();

    return {
      success: true,
      blocked: false,
      saleId: newSaleRecord.id,
      deductedIngredients,
      missingIngredients,
    };
  };

  const getDeductedIngredientsForSale = (sale) => {
    if (!sale) return [];
    if (sale.deductedIngredients && sale.deductedIngredients.length > 0) {
      return sale.deductedIngredients;
    }
    if (!sale.items || !Array.isArray(sale.items)) return [];

    const allRequired = {};
    for (const item of sale.items) {
      if (!item.quantity || item.quantity <= 0) continue;
      const recipe = recipes.find(
        (r) =>
          r.id === item.recipeId ||
          (r.name &&
            item.name &&
            r.name.toLowerCase() === item.name.toLowerCase()) ||
          (r.name &&
            item.recipe_name &&
            r.name.toLowerCase() === item.recipe_name.toLowerCase())
      );
      if (!recipe || !recipe.ingredients) continue;

      for (const ing of recipe.ingredients) {
        const invItem = inventory.find((i) => String(i.id) === String(ing.ingredientId));
        if (!invItem) continue;

        let requiredInStockUnit;
        try {
          requiredInStockUnit = convertQuantity(
            ing.amount * item.quantity,
            ing.unit,
            invItem.unit,
            {
              density: invItem.density,
              pieceWeight: invItem.pieceWeight,
              purchasePackageSize: invItem.purchasePackageSize,
              ingredientName: invItem.name,
            }
          );
        } catch (e) {
          requiredInStockUnit = ing.amount * item.quantity;
        }

        if (!allRequired[ing.ingredientId]) {
          allRequired[ing.ingredientId] = {
            ingredientId: ing.ingredientId,
            name: invItem.name,
            deductedAmount: 0,
            unit: invItem.unit,
          };
        }
        allRequired[ing.ingredientId].deductedAmount += requiredInStockUnit;
      }
    }
    return Object.values(allRequired).map((req) => ({
      ...req,
      deductedAmount: Number(req.deductedAmount.toFixed(2)),
    }));
  };

  const cancelSale = (saleId, user = "ADMIN") => {
    const saleToCancel = sales.find((s) => s.id === saleId);
    if (!saleToCancel) {
      return { success: false, message: "Venta no encontrada." };
    }
    if (saleToCancel.status === "ANULADA") {
      return {
        success: false,
        message: "Esta venta ya fue anulada previamente.",
      };
    }

    const itemsToRevert = getDeductedIngredientsForSale(saleToCancel);

    itemsToRevert.forEach((item) => {
      if (item.ingredientId && item.deductedAmount > 0) {
        const invItem = inventory.find((i) => String(i.id) === String(item.ingredientId));
        if (invItem) {
          const currentStock = Number(invItem.currentStock || 0);
          const newStock = Number((currentStock + item.deductedAmount).toFixed(2));
          logMovement(
            user,
            `ANULACION VENTA (${saleId})`,
            invItem.name,
            item.deductedAmount,
            currentStock,
            newStock,
            item.unit,
            `Reversión de venta ${saleId}`,
            item.ingredientId
          );

          return (async () => {
            try {
              await setDoc(
                doc(db, "inventory", item.ingredientId),
                { currentStock: newStock },
                { merge: true }
              );
            } catch (e) {
              console.error("Error reverting inventory on sale cancel:", e);
            }
          })();
        }
      }
    });

    return (async () => {
      try {
        await setDoc(
          doc(db, "sales", saleId),
          { status: "ANULADA" },
          { merge: true }
        );
      } catch (err) {
        console.error("Error updating sale status in Firestore:", err);
      }
    })();

    return {
      success: true,
      message: `Venta ${saleId} anulada exitosamente y stock devuelto al inventario.`,
    };
  };

  const addIngredient = (ingredientData) => {
    const resolvedPieceWeight =
      ingredientData.pieceWeight ||
      getFallbackPieceWeight(ingredientData.name);
    const resolvedPkgSize =
      ingredientData.purchasePackageSize ||
      getFallbackPackageSize(ingredientData.name);

    const newIng = {
      id: `ing_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: (ingredientData.name || "").trim(),
      category: (ingredientData.category || "General").trim(),
      currentStock: Number(ingredientData.currentStock || 0),
      unit: ingredientData.unit || "kg",
      minStock: Number(ingredientData.minStock || 0),
      unitCost: Number(ingredientData.unitCost || 0),
      supplier: (ingredientData.supplier || "").trim(),
      density: ingredientData.density,
      pieceWeight: resolvedPieceWeight || null,
      purchasePackageSize: resolvedPkgSize || null,
      status: "active",
    };

    return (async () => {
      try {
        await setDoc(doc(db, "inventory", newIng.id), JSON.parse(JSON.stringify(newIng)));
      } catch (err) {
        console.error("Error adding ingredient to Firestore:", err); throw err;
      }
    })();
  };

  const updateIngredient = (id, updates) => {
    return (async () => {
      try {
        const payload = {};
        if (updates.name !== undefined) payload.name = updates.name;
        if (updates.category !== undefined) payload.category = updates.category;
        if (updates.unit !== undefined) payload.unit = updates.unit;
        if (updates.currentStock !== undefined)
          payload.currentStock = Number(updates.currentStock);
        if (updates.minStock !== undefined)
          payload.minStock = Number(updates.minStock);
        if (updates.unitCost !== undefined)
          payload.unitCost = Number(updates.unitCost);
        if (updates.supplier !== undefined) payload.supplier = updates.supplier;
        if (updates.density !== undefined) payload.density = updates.density;
        if (updates.pieceWeight !== undefined)
          payload.pieceWeight = updates.pieceWeight || null;
        if (updates.purchasePackageSize !== undefined)
          payload.purchasePackageSize = updates.purchasePackageSize || null;
        if (updates.status !== undefined) payload.status = updates.status;

        await setDoc(doc(db, "inventory", String(id)), payload, { merge: true });
      } catch (err) {
        console.error("Error updating ingredient in Firestore:", err);
      }
    })();
  };

  const deleteIngredient = (id) => {
    return (async () => {
      try {
        await setDoc(
          doc(db, "inventory", String(id)),
          { status: "deleted" },
          { merge: true }
        );
      } catch (err) {
        console.error("Error deleting ingredient in Firestore:", err);
      }
    })();
  };

  const addRecipe = (recipeData) => {
    const newRec = {
      id: `rec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: recipeData.name,
      category: recipeData.category || "General",
      yields: Number(recipeData.yields || 1),
      yieldUnit: recipeData.yieldUnit || "u",
      ingredients: recipeData.ingredients || [],
    };

    return (async () => {
      try {
        await setDoc(doc(db, "recipes", newRec.id), newRec);
      } catch (err) {
        console.error("Error adding recipe to Firestore:", err);
      }
    })();
  };

  const updateRecipe = (id, recipeData) => {
    return (async () => {
      try {
        const payload = {};
        if (recipeData.name !== undefined) payload.name = recipeData.name;
        if (recipeData.category !== undefined) payload.category = recipeData.category;
        if (recipeData.yields !== undefined) payload.yields = Number(recipeData.yields);
        if (recipeData.yieldUnit !== undefined) payload.yieldUnit = recipeData.yieldUnit;
        if (recipeData.ingredients !== undefined) payload.ingredients = recipeData.ingredients;

        await setDoc(doc(db, "recipes", String(id)), payload, { merge: true });
      } catch (err) {
        console.error("Error updating recipe in Firestore:", err);
      }
    })();
  };

  const deleteRecipe = (id) => {
    return (async () => {
      try {
        await deleteDoc(doc(db, "recipes", String(id)));
      } catch (err) {
        console.error("Error deleting recipe in Firestore:", err);
      }
    })();
  };

  const deleteHistoryLog = (id) => {
    return (async () => {
      try {
        await deleteDoc(doc(db, "history", String(id)));
      } catch (err) {
        console.error("Error deleting history log in Firestore:", err);
      }
    })();
  };

  const clearSalesHistory = async () => {
    try {
      const snapshot = await getDocs(collection(db, "sales"));
      const batch = writeBatch(db);
      snapshot.forEach((docSnap) => batch.delete(docSnap.ref));
      await batch.commit();
    } catch (err) {
      console.error("Error clearing sales history in Firestore:", err);
    }
  };

  const resetSystemData = async () => {
    // Seguridad a nivel de contexto: Restringir exclusivamente a Eduardo Abad
    const userEmail = (user?.email || auth.currentUser?.email || "").toLowerCase().trim();
    if (userEmail !== "abadedu38@gmail.com") {
      console.error("Acceso denegado a resetSystemData:", userEmail);
      return {
        success: false,
        error: "Acceso denegado. Únicamente Eduardo Abad (abadedu38@gmail.com) puede restablecer la base de datos del sistema.",
      };
    }

    try {
      // 1. Clear purchases
      const purSnap = await getDocs(collection(db, "purchases"));
      const purBatch = writeBatch(db);
      purSnap.docs.forEach((d) => purBatch.delete(d.ref));
      await purBatch.commit();

      // 2. Clear production
      const prodSnap = await getDocs(collection(db, "production"));
      const prodBatch = writeBatch(db);
      prodSnap.docs.forEach((d) => prodBatch.delete(d.ref));
      await prodBatch.commit();

      // 3. Clear sales
      const salesSnap = await getDocs(collection(db, "sales"));
      const salesBatch = writeBatch(db);
      salesSnap.docs.forEach((d) => salesBatch.delete(d.ref));
      await salesBatch.commit();

      // 4. Clear history
      const histSnap = await getDocs(collection(db, "history"));
      const histBatch = writeBatch(db);
      histSnap.docs.forEach((d) => histBatch.delete(d.ref));
      await histBatch.commit();

      // 5. Reset inventory stock to 0
      const invSnap = await getDocs(collection(db, "inventory"));
      const invBatch = writeBatch(db);
      invSnap.docs.forEach((d) => {
        invBatch.update(d.ref, { currentStock: 0 });
      });
      await invBatch.commit();

      return { success: true };
    } catch (e) {
      console.error("Error in resetSystemData:", e);
      return { success: false, error: e.message };
    }
  };

  return (
    <InventoryContext.Provider
      value={{
        inventory,
        recipes,
        purchases,
        production,
        sales,
        salesHistory: sales,
        history,
        isLoaded,
        purchasesLoaded,
        isSyncing,
        deductStock,
        addPurchase,
        addPurchaseOrder,
        addPurchaseOrderMessage,
        addPurchaseOrderIssueMessage,
        resolvePurchaseOrderIssue,
        dismissDashboardIncidencia,
        updatePurchaseOrder,
        receiveItemsInOrder,
        addPurchaseOrderIncident,
        deletePurchaseOrder,
        deleteAllPurchaseOrders,
        addProduction,
        addSale,
        cancelSale,
        getDeductedIngredientsForSale,
        clearSalesHistory,
        resetSystemData,
        addIngredient,
        updateIngredient,
        deleteIngredient,
        addRecipe,
        updateRecipe,
        deleteRecipe,
        logMovement,
        deleteHistoryLog,
      }}
    >
      {children}
    </InventoryContext.Provider>
  );
}

export const useInventory = () => {
  const context = useContext(InventoryContext);
  if (!context)
    throw new Error(
      "useInventory debe ser usado dentro de un InventoryProvider"
    );
  return context;
};
