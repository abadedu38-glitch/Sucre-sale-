import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
} from "react-native";
import { parseShoppingList, normalizeText } from "../utils/shoppingListParser";
import { UNITS, resolveUnitKey } from "../utils/unitConverter";
import { db } from "../lib/firebase";
import { doc, setDoc } from "firebase/firestore";
import {
  canUserChooseOrderArea,
  getInitialSelectableArea,
  normalizeOperationalArea,
  resolveExplicitUserArea,
} from "../utils/roleUtils";

const SAMPLE_TEXT = `SUPERMAXI
Pan de masa madre: 3
Panko: 2 fundas

MERCADO
Aguacate: 4

CUATRERO
Pechuga de pollo: 5 kg`;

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

export default function PasteShoppingListModal({
  visible,
  onClose,
  inventory = [],
  onOrdersCreated,
  currentUser = null,
  userRole = "admin",
  userData = null,
  selectedArea = null,
}) {
  // Steps: 1: Text Input, 2: Missing Items Assignment (if any), 3: Preview & Confirm Orders
  const [step, setStep] = useState(1);
  const [rawText, setRawText] = useState("");
  const [orderArea, setOrderArea] = useState("");
  const [pasteError, setPasteError] = useState("");
  const [parsedData, setParsedData] = useState({
    groups: [],
    items: [],
    notFound: [],
    ambiguous: [],
    noSupplier: [],
    correctedCount: 0,
    totalCount: 0,
  });

  // State for missing items supplier assignments in Step 2: { [itemId]: { supplier: string, customSupplier: string, unit: string } }
  const [missingAssignments, setMissingAssignments] = useState({});
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSavingInventory, setIsSavingInventory] = useState(false);
  const [creationSuccess, setCreationSuccess] = useState(null);

  const submitLockRef = useRef(false);
  const batchAttemptIdRef = useRef(null);
  const submittedSuppliersRef = useRef(new Set());

  const canChooseArea = canUserChooseOrderArea({ role: userRole, userData });
  const draftStorageKey = useMemo(
    () => `sucre_sale_paste_draft_${(currentUser?.email || "anon").toLowerCase().trim()}`,
    [currentUser?.email]
  );

  // Lista de proveedores únicos existentes en Firebase
  const existingSuppliers = useMemo(() => {
    const set = new Set(inventory.map((i) => (i.supplier || "").trim().toUpperCase()).filter(Boolean));
    return Array.from(set).sort();
  }, [inventory]);

  // Lista combinada de sugerencias de proveedores (existentes + populares por defecto)
  const allSupplierSuggestions = useMemo(() => {
    const set = new Set([...existingSuppliers, ...POPULAR_SUPPLIERS]);
    return Array.from(set).sort();
  }, [existingSuppliers]);

  // Al abrir el modal, restaurar borrador si existe o iniciar limpio
  useEffect(() => {
    if (visible) {
      const defaultArea = getInitialSelectableArea({
        selectedArea,
        role: userRole,
        userData,
      });
      let restoredText = "";
      let restoredArea = defaultArea;
      try {
        if (typeof localStorage !== "undefined") {
          const saved = localStorage.getItem(draftStorageKey);
          if (saved) {
            const parsedDraft = JSON.parse(saved);
            if (typeof parsedDraft?.rawText === "string" && parsedDraft.rawText.trim()) {
              restoredText = parsedDraft.rawText;
            }
            const parsedArea = normalizeOperationalArea(parsedDraft?.orderArea);
            if (parsedArea) {
              restoredArea = parsedArea;
            }
          }
        }
      } catch (e) {
        // Ignorar errores de almacenamiento local
      }

      setStep(1);
      setRawText(restoredText);
      setOrderArea(restoredArea);
      setPasteError("");
      setParsedData({
        groups: [],
        items: [],
        notFound: [],
        ambiguous: [],
        noSupplier: [],
        correctedCount: 0,
        totalCount: 0,
      });
      setMissingAssignments({});
      setIsProcessing(false);
      setIsSavingInventory(false);
      setCreationSuccess(null);
      submitLockRef.current = false;
      batchAttemptIdRef.current = null;
      submittedSuppliersRef.current = new Set();
    }
  }, [visible, selectedArea, userRole, userData, draftStorageKey]);

  // Persistir borrador mientras el usuario edita (para sobrevivir recargas antes de confirmar)
  useEffect(() => {
    if (!visible || creationSuccess) return;
    try {
      if (typeof localStorage !== "undefined") {
        if (rawText.trim()) {
          localStorage.setItem(
            draftStorageKey,
            JSON.stringify({ rawText, orderArea })
          );
        } else {
          localStorage.removeItem(draftStorageKey);
        }
      }
    } catch (e) {
      // Ignorar errores de almacenamiento local
    }
  }, [visible, creationSuccess, rawText, orderArea, draftStorageKey]);

  const clearDraftStorage = () => {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.removeItem(draftStorageKey);
      }
    } catch (e) {
      // Ignorar errores de almacenamiento local
    }
  };

  const handleReset = () => {
    setStep(1);
    setRawText("");
    setOrderArea(
      getInitialSelectableArea({ selectedArea, role: userRole, userData })
    );
    setPasteError("");
    setParsedData({
      groups: [],
      items: [],
      notFound: [],
      ambiguous: [],
      noSupplier: [],
      correctedCount: 0,
      totalCount: 0,
    });
    setMissingAssignments({});
    setIsProcessing(false);
    setIsSavingInventory(false);
    setCreationSuccess(null);
    submitLockRef.current = false;
    batchAttemptIdRef.current = null;
    submittedSuppliersRef.current = new Set();
  };

  const handleClose = () => {
    clearDraftStorage();
    handleReset();
    onClose();
  };

  const handleAnalyze = () => {
    const textToAnalyze = rawText.trim();
    if (!textToAnalyze) return;
    setPasteError("");

    setParsedData({
      groups: [],
      items: [],
      notFound: [],
      ambiguous: [],
      noSupplier: [],
      correctedCount: 0,
      totalCount: 0,
    });

    const result = parseShoppingList(textToAnalyze, inventory, existingSuppliers);
    setParsedData(result);

    // Si hay items no encontrados en inventario, ir al paso 2 para asignar proveedores
    if (result.notFound.length > 0) {
      const initialAssignments = {};
      result.notFound.forEach((item) => {
        const prefilledSupplier = (item.writtenSupplier || "").trim().toUpperCase();
        initialAssignments[item.id] = {
          supplier: prefilledSupplier || (existingSuppliers.length > 0 ? existingSuppliers[0] : "MERCADO"),
          customSupplier: "",
          unit: item.unit || item.rawUnit || "u",
        };
      });
      setMissingAssignments(initialAssignments);
      setStep(2);
    } else {
      // Si todos los items existen en inventario, ir directo a la vista previa de pedidos (paso 3)
      setStep(3);
    }
  };

  const handleLoadSample = () => {
    setPasteError("");
    setRawText(SAMPLE_TEXT);
  };

  const handleClearText = () => {
    setPasteError("");
    setRawText("");
    clearDraftStorage();
  };

  // Actualizar la asignación de un item faltante
  const handleUpdateMissingAssignment = (itemId, updates) => {
    setMissingAssignments((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] || {}),
        ...updates,
      },
    }));
  };

  // Quitar un item faltante de la lista
  const handleRemoveMissingItem = (itemId) => {
    const updatedNotFound = parsedData.notFound.filter((i) => i.id !== itemId);
    const updatedItems = parsedData.items.filter((i) => i.id !== itemId);
    
    setParsedData((prev) => ({
      ...prev,
      notFound: updatedNotFound,
      items: updatedItems,
      totalCount: updatedItems.length,
    }));

    setMissingAssignments((prev) => {
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });

    if (updatedNotFound.length === 0) {
      recalculateGroups(updatedItems);
      setStep(3);
    }
  };

  // Guardar items faltantes permanentemente en Firebase Inventory y avanzar al paso 3
  const handleSaveMissingAndContinue = async () => {
    setIsSavingInventory(true);

    try {
      const updatedItems = [...parsedData.items];
      const userEmail = currentUser?.email || "Usuario";

      for (const item of parsedData.notFound) {
        const assignment = missingAssignments[item.id] || {};
        let finalSupplier = (assignment.supplier === "__CUSTOM__" ? assignment.customSupplier : assignment.supplier) || "";
        finalSupplier = finalSupplier.trim().toUpperCase() || "MERCADO";

        const resolvedUnit = resolveUnitKey(assignment.unit || item.unit || item.rawUnit || "u");
        const itemName = (item.rawProductName || item.name || "Nuevo Insumo").trim();
        const normItemName = normalizeText(itemName);
        const normFinalSupplier = normalizeText(finalSupplier);

        // 1. BUSCAR EN INVENTARIO EXISTENTE ANTES DE CREAR:
        const existingExact = inventory.filter(
          (ing) =>
            ing.status !== "deleted" &&
            normalizeText(ing.name) === normItemName &&
            normalizeText(ing.supplier) === normFinalSupplier
        );

        let targetIngredientId = null;
        let targetDoc = null;

        if (existingExact.length === 1) {
          // Reutilizar el insumo existente inequívoco
          targetIngredientId = existingExact[0].id;
          targetDoc = existingExact[0];
          console.log(`[PasteShoppingList] Insumo "${itemName}" (${finalSupplier}) ya existe en inventario con ID: ${targetIngredientId}. Reutilizando.`);
        } else if (existingExact.length > 1) {
          // Si ya existen múltiples instancias registradas para ese proveedor, reutilizamos una existente en vez de crear otra más
          targetIngredientId = existingExact[0].id;
          targetDoc = existingExact[0];
          console.warn(`[PasteShoppingList] Ya existen ${existingExact.length} duplicados de "${itemName}" para ${finalSupplier}. Reutilizando ID: ${targetIngredientId}.`);
        } else {
          // No existe: creamos el nuevo insumo en Firestore
          const newIngId = `ing_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
          const newInvDoc = {
            id: newIngId,
            name: itemName,
            supplier: finalSupplier,
            unit: resolvedUnit,
            currentStock: 0,
            minStock: 0,
            unitCost: 0,
            category: "General",
            status: "active",
            createdAt: new Date().toISOString(),
            createdFrom: "LISTA_PEGADA",
            createdBy: userEmail,
          };

          await setDoc(doc(db, "inventory", newIngId), newInvDoc);
          targetIngredientId = newIngId;
          targetDoc = newInvDoc;
        }

        // 2. Actualizar el item parseado para usarlo en el pedido actual
        const targetIdx = updatedItems.findIndex((i) => i.id === item.id);
        if (targetIdx !== -1) {
          updatedItems[targetIdx] = {
            ...updatedItems[targetIdx],
            name: targetDoc.name || itemName,
            ingredientId: targetIngredientId,
            status: "valid",
            finalSupplier: finalSupplier,
            unit: resolvedUnit,
            match: targetDoc,
          };
        }
      }

      // 3. Reagrupar con todos los items ahora válidos y avanzar a vista previa
      recalculateGroups(updatedItems);
      setStep(3);
    } catch (err) {
      console.error("Error al guardar items faltantes en el inventario:", err);
      setPasteError("Error al registrar items en el inventario: " + (err.message || "Error desconocido"));
    } finally {
      setIsSavingInventory(false);
    }
  };

  // Actualizar un item individual dentro de los items parseados en el paso 3
  
  const handleForceNewItem = (itemId) => {
    const updatedItems = parsedData.items.map(item => {
      if (item.id === itemId) {
        return {
          ...item,
          status: "not_found",
          ingredientId: null,
          match: null,
          matches: [],
          name: item.rawProductName,
          isAmbiguous: false,
          finalSupplier: item.writtenSupplier || "SIN PROVEEDOR"
        };
      }
      return item;
    });

    const targetItem = updatedItems.find(i => i.id === itemId);
    const prefilledSupplier = (targetItem.writtenSupplier || "").trim().toUpperCase();
    
    setMissingAssignments(prev => ({
      ...prev,
      [itemId]: {
        supplier: prefilledSupplier || (existingSuppliers.length > 0 ? existingSuppliers[0] : "MERCADO"),
        customSupplier: "",
        unit: targetItem.unit || targetItem.rawUnit || "u",
      }
    }));

    recalculateGroups(updatedItems);
    setStep(2);
  };

  const handleUpdateItem = (itemId, updates) => {
    const updatedItems = parsedData.items.map((item) => {
      if (item.id === itemId) {
        const newItem = { ...item, ...updates };

        if (updates.ingredientId === "__NEW__") {
          setTimeout(() => handleForceNewItem(itemId), 0);
          return item;
        }

        // Si se cambió el ingrediente seleccionado manualmente
        if (updates.ingredientId) {
          const matchedFb = inventory.find((i) => String(i.id) === String(updates.ingredientId));
          if (matchedFb) {
            newItem.name = matchedFb.name;
            newItem.match = matchedFb;
            newItem.ingredientId = matchedFb.id;
            newItem.unit = item.unit || matchedFb.unit || "u";
            newItem.status = "valid";
            const realSupplier = (matchedFb.supplier || "").trim();
            if (realSupplier) {
              newItem.finalSupplier = realSupplier;
              newItem.isSupplierCorrected =
                Boolean(item.writtenSupplier) &&
                normalizeText(item.writtenSupplier) !== normalizeText(realSupplier);
            } else {
              newItem.finalSupplier = item.writtenSupplier || "SIN PROVEEDOR";
              newItem.status = "no_supplier";
            }
          }
        }
        return newItem;
      }
      return item;
    });

    // Reagrupar
    recalculateGroups(updatedItems);
  };

  const handleRemoveItem = (itemId) => {
    const updatedItems = parsedData.items.filter((i) => i.id !== itemId);
    recalculateGroups(updatedItems);
  };

  const recalculateGroups = (itemsList) => {
    const groupsMap = {};
    const notFoundList = [];
    const ambiguousList = [];
    const noSupplierList = [];
    let correctedCount = 0;

    itemsList.forEach((item) => {
      if (item.isSupplierCorrected) correctedCount++;

      if (item.status === "not_found") {
        notFoundList.push(item);
      } else if (item.status === "ambiguous") {
        ambiguousList.push(item);
      } else if (item.status === "no_supplier") {
        noSupplierList.push(item);
      }

      const supplierKey = (item.finalSupplier || "SIN PROVEEDOR").trim();
      if (!groupsMap[supplierKey]) {
        groupsMap[supplierKey] = {
          supplier: supplierKey,
          items: [],
        };
      }
      groupsMap[supplierKey].items.push(item);
    });

    const groups = Object.values(groupsMap).sort((a, b) => {
      if (a.supplier === "SIN PROVEEDOR") return 1;
      if (b.supplier === "SIN PROVEEDOR") return -1;
      return a.supplier.localeCompare(b.supplier);
    });

    setParsedData({
      groups,
      items: itemsList,
      notFound: notFoundList,
      ambiguous: ambiguousList,
      noSupplier: noSupplierList,
      correctedCount,
      totalCount: itemsList.length,
    });
  };

  const handleApproveAndCreate = async () => {
    if (submitLockRef.current || isProcessing) return;
    setPasteError("");

    const unresolvedAmbiguous = parsedData.ambiguous.filter((i) => !i.ingredientId);
    if (unresolvedAmbiguous.length > 0) {
      setPasteError(`Hay ${unresolvedAmbiguous.length} producto(s) con múltiples coincidencias pendientes de selección. Selecciona el insumo exacto antes de crear los pedidos.`);
      return;
    }

    const resolvedArea =
      normalizeOperationalArea(orderArea) ||
      resolveExplicitUserArea({ selectedArea, role: userRole, userData });
    if (!resolvedArea) {
      setPasteError("Debes seleccionar explícitamente el área operativa (Cocina o Barra) antes de crear los pedidos.");
      return;
    }

    // Filtrar items válidos agrupados por proveedor
    const validGroups = parsedData.groups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.ingredientId && i.orderedQty > 0),
      }))
      .filter((g) => g.items.length > 0);

    if (validGroups.length === 0) {
      setPasteError("No hay productos válidos con proveedor asignado para crear pedidos.");
      return;
    }

    if (!batchAttemptIdRef.current) {
      batchAttemptIdRef.current = `paste_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }

    submitLockRef.current = true;
    setIsProcessing(true);

    try {
      const createdOrders = [];
      const userEmail = currentUser?.email || "Usuario";
      const authorName = userData?.name || currentUser?.displayName || userEmail || "Usuario";

      for (const group of validGroups) {
        if (submittedSuppliersRef.current.has(group.supplier)) {
          continue;
        }
        const orderId = `PO-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

        // Revalidar proveedor e información contra Firebase antes de guardar
        const formattedItems = group.items.map((i) => {
          const freshFb = inventory.find((inv) => String(inv.id) === String(i.ingredientId));
          return {
            id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            ingredientId: i.ingredientId,
            name: freshFb ? freshFb.name : i.name,
            orderedQty: Number(i.orderedQty),
            receivedQty: 0,
            unit: i.unit || (freshFb ? freshFb.unit : "u"),
            cost: 0,
            area: resolvedArea,
          };
        });

        const order = {
          id: orderId,
          supplier: group.supplier,
          date: new Date().toISOString(),
          status: "Pendiente",
          items: formattedItems,
          notes: "",
          area: resolvedArea,
          submissionId: `${batchAttemptIdRef.current}_${group.supplier}`,
          createdBy: userEmail,
          createdByRole: userRole || "unknown",
          createdByName: authorName,
        };

        await onOrdersCreated(order);
        submittedSuppliersRef.current.add(group.supplier);
        createdOrders.push(order);
      }

      clearDraftStorage();
      batchAttemptIdRef.current = null;
      submittedSuppliersRef.current = new Set();
      setCreationSuccess({
        count: createdOrders.length,
        orders: createdOrders,
        area: resolvedArea,
      });
    } catch (err) {
      console.error("Error creating orders from pasted list:", err);
      setPasteError(
        err?.message ||
          "No se pudieron confirmar todos los pedidos en Firestore. Tus productos y proveedores siguen cargados para reintentar."
      );
    } finally {
      submitLockRef.current = false;
      setIsProcessing(false);
    }
  };

  // Determinar si el botón de guardar missing items debe estar activo
  const canSaveMissingItems = useMemo(() => {
    if (parsedData.notFound.length === 0) return true;
    return parsedData.notFound.every((item) => {
      const assignment = missingAssignments[item.id];
      if (!assignment) return false;
      if (assignment.supplier === "__CUSTOM__") {
        return Boolean(assignment.customSupplier && assignment.customSupplier.trim());
      }
      return Boolean(assignment.supplier && assignment.supplier.trim());
    });
  }, [parsedData.notFound, missingAssignments]);

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent={true}>
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>📋 Pegar Lista de Compras</Text>
              <Text style={styles.subtitle}>
                {step === 1 && "Convierte texto pegado en pedidos agrupados por proveedor según Firebase"}
                {step === 2 && "⚠️ Asigna proveedor a los productos nuevos para guardarlos en Inventario"}
                {step === 3 && "Vista previa y confirmación de pedidos antes de crear"}
              </Text>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Success State */}
          {creationSuccess ? (
            <View style={styles.successContainer}>
              <View style={styles.successIconBox}>
                <Text style={styles.successIconText}>✓</Text>
              </View>
              <Text style={styles.successTitle}>¡Pedidos Creados Exitosamente!</Text>
              <Text style={styles.successSubtitle}>
                Se han creado <Text style={{ fontWeight: "bold" }}>{creationSuccess.count}</Text> órdenes de compra clasificadas por sus proveedores oficiales en Firebase.
              </Text>

              <View style={styles.successOrdersList}>
                {creationSuccess.orders.map((ord) => (
                  <View key={ord.id} style={styles.successOrderRow}>
                    <Text style={styles.successOrderSupplier}>🏢 {ord.supplier}</Text>
                    <Text style={styles.successOrderCount}>
                      {ord.items.length} {ord.items.length === 1 ? "producto" : "productos"}
                    </Text>
                  </View>
                ))}
              </View>

              <TouchableOpacity style={styles.finishBtn} onPress={handleClose}>
                <Text style={styles.finishBtnText}>Finalizar y Ver Pedidos</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* Inline Error Banner */}
              {pasteError ? (
                <View style={{ backgroundColor: "#fef2f2", borderBottomWidth: 1, borderBottomColor: "#fecaca", paddingHorizontal: 20, paddingVertical: 10 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "700", color: "#b91c1c" }}>⚠️ {pasteError}</Text>
                </View>
              ) : null}

              {/* Step 1: Text Input */}
              {step === 1 && (
                <View style={styles.body}>
                  <View style={styles.infoBanner}>
                    <Text style={styles.infoBannerText}>
                      💡 <Text style={{ fontWeight: "bold" }}>Fuente de Verdad:</Text> La relación Producto → Proveedor en Firebase siempre tiene prioridad sobre los proveedores escritos en el texto.
                    </Text>
                  </View>

                  {/* Selector de Área */}
                  <View style={{ marginBottom: 12 }}>
                    <Text style={[styles.label, { marginBottom: 6 }]}>Área del pedido:</Text>
                    {(canChooseArea || !orderArea) ? (
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        {[
                          { id: "cocina", label: "🍳 Cocina" },
                          { id: "barra", label: "☕ Barra" },
                        ].map((opt) => {
                          const active = orderArea === opt.id;
                          return (
                            <TouchableOpacity
                              key={opt.id}
                              style={{
                                flex: 1,
                                paddingVertical: 8,
                                borderRadius: 8,
                                borderWidth: 1.5,
                                borderColor: active ? "#0038A8" : "#cbd5e1",
                                backgroundColor: active ? "#eff6ff" : "#f8fafc",
                                alignItems: "center",
                              }}
                              onPress={() => {
                                setOrderArea(opt.id);
                                setPasteError("");
                              }}
                            >
                              <Text style={{ fontSize: 13, fontWeight: "700", color: active ? "#0038A8" : "#475569" }}>
                                {opt.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ) : (
                      <View style={{ backgroundColor: "#eff6ff", borderRadius: 8, paddingVertical: 7, paddingHorizontal: 12, borderWidth: 1, borderColor: "#bfdbfe" }}>
                        <Text style={{ fontSize: 13, fontWeight: "700", color: "#1e40af" }}>
                          {orderArea === "barra" ? "☕ Barra" : "🍳 Cocina"}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.toolbar}>
                    <Text style={styles.label}>Pega tu lista de productos aquí:</Text>
                    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                      {Boolean(rawText) && (
                        <TouchableOpacity onPress={handleClearText} style={styles.clearBtn}>
                          <Text style={styles.clearBtnText}>Borrar / Limpiar</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity onPress={handleLoadSample} style={styles.sampleBtn}>
                        <Text style={styles.sampleBtnText}>Cargar Ejemplo</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <TextInput
                    style={styles.textArea}
                    multiline
                    numberOfLines={10}
                    placeholder={`Ejemplo:\nSUPERMAXI\nPan de masa madre: 3\nPanko: 2 fundas\n\nMERCADO\nAguacate: 4\n\nCUATRERO\nPechuga de pollo: 5 kg`}
                    value={rawText}
                    onChangeText={setRawText}
                    placeholderTextColor="#9ca3af"
                  />

                  <View style={styles.formatTipsBox}>
                    <Text style={styles.formatTipTitle}>Formatos detectados automáticamente:</Text>
                    <Text style={styles.formatTipItem}>• Bloques por proveedor: <Text style={styles.codeText}>SUPERMAXI \n Pan: 3</Text></Text>
                    <Text style={styles.formatTipItem}>• Con cantidades y unidades: <Text style={styles.codeText}>Pan de masa madre: 3 fundas</Text></Text>
                    <Text style={styles.formatTipItem}>• En línea: <Text style={styles.codeText}>ITALDELI - Pan de masa madre: 3</Text></Text>
                  </View>

                  <View style={styles.actions}>
                    <TouchableOpacity style={styles.cancelBtn} onPress={handleClose}>
                      <Text style={styles.cancelBtnText}>Cancelar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryBtn, !rawText.trim() && styles.btnDisabled]}
                      disabled={!rawText.trim()}
                      onPress={handleAnalyze}
                    >
                      <Text style={styles.primaryBtnText}>Analizar Lista →</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Step 2: Missing Items Assignment (Items No Registrados) */}
              {step === 2 && (
                <View style={styles.body}>
                  <View style={styles.missingHeaderBanner}>
                    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
                      <Text style={{ fontSize: 18, marginRight: 6 }}>⚠️</Text>
                      <Text style={styles.missingBannerTitle}>
                        ITEMS NO REGISTRADOS EN INVENTARIO ({parsedData.notFound.length})
                      </Text>
                    </View>
                    <Text style={styles.missingBannerSub}>
                      Los siguientes productos no existen en el inventario. Selecciona a qué proveedor pertenecen y se guardarán permanentemente para este y futuros pedidos.
                    </Text>
                  </View>

                  <ScrollView style={styles.missingScroll} showsVerticalScrollIndicator={true}>
                    {parsedData.notFound.map((item, idx) => {
                      const assignment = missingAssignments[item.id] || {
                        supplier: "MERCADO",
                        customSupplier: "",
                        unit: item.unit || item.rawUnit || "u",
                      };
                      const isCustom = assignment.supplier === "__CUSTOM__";

                      return (
                        <View key={item.id} style={styles.missingItemCard}>
                          <View style={styles.missingItemTop}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.missingItemName}>
                                📌 {item.rawProductName || item.name}
                              </Text>
                              <Text style={styles.missingItemQty}>
                                Cantidad: <Text style={{ fontWeight: "bold", color: "#0f172a" }}>{item.orderedQty} {assignment.unit || item.unit || "u"}</Text>
                              </Text>
                            </View>
                            <TouchableOpacity
                              onPress={() => handleRemoveMissingItem(item.id)}
                              style={styles.missingItemDeleteBtn}
                              title="No incluir este item"
                            >
                              <Text style={styles.missingItemDeleteText}>✕ Descartar</Text>
                            </TouchableOpacity>
                          </View>

                          {/* Unit Selector */}
                          <View style={styles.missingFieldRow}>
                            <Text style={styles.missingFieldLabel}>Unidad de medida:</Text>
                            {Platform.OS === "web" ? (
                              <select
                                value={assignment.unit || "u"}
                                onChange={(e) => handleUpdateMissingAssignment(item.id, { unit: e.target.value })}
                                style={unitSelectStyle}
                              >
                                {Object.keys(UNITS).map((u) => (
                                  <option key={u} value={u}>
                                    {UNITS[u].symbol || u} - {UNITS[u].name || u}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <TextInput
                                style={styles.missingInputSmall}
                                value={assignment.unit || "u"}
                                onChangeText={(v) => handleUpdateMissingAssignment(item.id, { unit: v })}
                              />
                            )}
                          </View>

                          {/* Supplier Dropdown */}
                          <View style={styles.missingFieldRow}>
                            <Text style={styles.missingFieldLabel}>Proveedor asignado:</Text>
                            {Platform.OS === "web" ? (
                              <select
                                value={assignment.supplier || ""}
                                onChange={(e) => handleUpdateMissingAssignment(item.id, { supplier: e.target.value })}
                                style={supplierSelectStyle}
                              >
                                <option value="">-- Seleccionar Proveedor --</option>
                                {allSupplierSuggestions.map((sup) => (
                                  <option key={sup} value={sup}>
                                    🏢 {sup}
                                  </option>
                                ))}
                                <option value="__CUSTOM__">➕ Otro / Nuevo Proveedor...</option>
                              </select>
                            ) : (
                              <TextInput
                                style={styles.missingInput}
                                placeholder="Escribe el nombre del proveedor..."
                                value={assignment.supplier}
                                onChangeText={(v) => handleUpdateMissingAssignment(item.id, { supplier: v })}
                              />
                            )}
                          </View>

                          {/* If Custom Supplier Selected */}
                          {isCustom && (
                            <View style={styles.customSupplierRow}>
                              <TextInput
                                style={styles.customSupplierInput}
                                placeholder="Escribe el nombre del nuevo proveedor..."
                                placeholderTextColor="#94a3b8"
                                value={assignment.customSupplier || ""}
                                onChangeText={(v) => handleUpdateMissingAssignment(item.id, { customSupplier: v })}
                              />
                            </View>
                          )}

                          {/* Quick Chips Suggestions */}
                          <View style={styles.chipsContainer}>
                            <Text style={styles.chipsTitle}>Sugerencias rápidas:</Text>
                            <View style={styles.chipsRow}>
                              {allSupplierSuggestions.slice(0, 6).map((sup) => {
                                const isSelected = assignment.supplier === sup;
                                return (
                                  <TouchableOpacity
                                    key={sup}
                                    style={[styles.chipBtn, isSelected && styles.chipBtnActive]}
                                    onPress={() =>
                                      handleUpdateMissingAssignment(item.id, {
                                        supplier: sup,
                                        customSupplier: "",
                                      })
                                    }
                                  >
                                    <Text style={[styles.chipBtnText, isSelected && styles.chipBtnTextActive]}>
                                      {sup}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.missingSaveNote}>
                    <Text style={styles.missingSaveNoteText}>
                      💾 <Text style={{ fontWeight: "bold" }}>Persistencia:</Text> Al presionar "Agregar al Inventario", estos insumos se guardarán en Firebase con stock 0 y su proveedor asignado.
                    </Text>
                  </View>

                  {/* Actions */}
                  <View style={styles.actions}>
                    <TouchableOpacity
                      style={styles.backBtn}
                      onPress={() => setStep(1)}
                      disabled={isSavingInventory}
                    >
                      <Text style={styles.backBtnText}>← Volver a Editar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.approveBtn,
                        (!canSaveMissingItems || isSavingInventory) && styles.btnDisabled,
                      ]}
                      onPress={handleSaveMissingAndContinue}
                      disabled={!canSaveMissingItems || isSavingInventory}
                    >
                      {isSavingInventory ? (
                        <ActivityIndicator color="#ffffff" size="small" />
                      ) : (
                        <Text style={styles.approveBtnText}>
                          ✓ Guardar en Inventario y Continuar →
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Step 3: Preview & Confirm Orders */}
              {step === 3 && (
                <View style={styles.body}>
                  {/* Área del pedido antes de confirmar */}
                  <View style={{ marginBottom: 12 }}>
                    <Text style={[styles.label, { marginBottom: 6 }]}>Área operativa asignada a estos pedidos:</Text>
                    {(canChooseArea || !orderArea) ? (
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        {[
                          { id: "cocina", label: "🍳 Cocina" },
                          { id: "barra", label: "☕ Barra" },
                        ].map((opt) => {
                          const active = orderArea === opt.id;
                          return (
                            <TouchableOpacity
                              key={opt.id}
                              style={{
                                flex: 1,
                                paddingVertical: 8,
                                borderRadius: 8,
                                borderWidth: 1.5,
                                borderColor: active ? "#0038A8" : "#cbd5e1",
                                backgroundColor: active ? "#eff6ff" : "#f8fafc",
                                alignItems: "center",
                              }}
                              onPress={() => {
                                setOrderArea(opt.id);
                                setPasteError("");
                              }}
                              disabled={isProcessing}
                            >
                              <Text style={{ fontSize: 13, fontWeight: "700", color: active ? "#0038A8" : "#475569" }}>
                                {opt.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ) : (
                      <View style={{ backgroundColor: "#eff6ff", borderRadius: 8, paddingVertical: 7, paddingHorizontal: 12, borderWidth: 1, borderColor: "#bfdbfe" }}>
                        <Text style={{ fontSize: 13, fontWeight: "700", color: "#1e40af" }}>
                          {orderArea === "barra" ? "☕ Barra" : "🍳 Cocina"}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Summary Badges */}
                  <View style={styles.summaryGrid}>
                    <View style={styles.statCard}>
                      <Text style={styles.statNumber}>{parsedData.totalCount}</Text>
                      <Text style={styles.statLabel}>Productos</Text>
                    </View>
                    <View style={styles.statCard}>
                      <Text style={styles.statNumber}>{parsedData.groups.length}</Text>
                      <Text style={styles.statLabel}>Proveedores</Text>
                    </View>
                    <View style={[styles.statCard, parsedData.correctedCount > 0 && styles.statCardAccent]}>
                      <Text style={[styles.statNumber, parsedData.correctedCount > 0 && { color: "#2563eb" }]}>
                        {parsedData.correctedCount}
                      </Text>
                      <Text style={styles.statLabel}>Corregidos</Text>
                    </View>
                  </View>

                  {/* Supplier Correction Notice */}
                  {parsedData.correctedCount > 0 && (
                    <View style={styles.correctedNotice}>
                      <Text style={styles.correctedNoticeTitle}>
                        🔄 Proveedores Reclasificados por Firebase
                      </Text>
                      <Text style={styles.correctedNoticeText}>
                        Se corrigió la asignación de {parsedData.correctedCount} {parsedData.correctedCount === 1 ? "producto" : "productos"} al proveedor oficial registrado en Firebase.
                      </Text>
                    </View>
                  )}

                  {/* Ambiguous Products Section (if any) */}
                  {parsedData.ambiguous.length > 0 && (
                    <View style={styles.alertBoxWarning}>
                      <Text style={styles.alertBoxTitle}>
                        ⚠️ Coincidencias múltiples detectadas ({parsedData.ambiguous.length})
                      </Text>
                      <Text style={styles.alertBoxSub}>
                        Existen varios insumos que coinciden en el inventario. Selecciona el insumo exacto que deseas ordenar:
                      </Text>
                      {parsedData.ambiguous.map((item) => (
                        <View key={item.id} style={styles.ambiguousRow}>
                          <Text style={styles.ambiguousRawName}>
                            "{item.rawProductName}" ({item.orderedQty} {item.unit || item.rawUnit})
                          </Text>
                          {Platform.OS === "web" && (
                            <select
                              value={item.ingredientId || ""}
                              onChange={(e) => handleUpdateItem(item.id, { ingredientId: e.target.value })}
                              style={selectStyle}
                            >
                              <option value="">⚠️ Seleccionar de coincidencias (Requerido)...</option>
                              <option value="__NEW__">➕ Registrar como nuevo insumo...</option>
                              {item.matches.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} | Prov: {m.supplier || "Sin Proveedor"} | Unidad: {m.unit || "u"} | ID: {m.id} (Stock: {m.currentStock ?? 0})
                                </option>
                              ))}
                            </select>
                          )}
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Grouped Orders Preview */}
                  <ScrollView style={styles.previewScroll} showsVerticalScrollIndicator={true}>
                    <Text style={styles.sectionHeading}>Pedidos que se crearán:</Text>

                    {parsedData.groups.length === 0 ? (
                      <Text style={styles.emptyPreviewText}>No hay items listos para ordenar.</Text>
                    ) : (
                      parsedData.groups.map((group) => {
                        const validGroupItems = group.items.filter((i) => i.ingredientId && i.orderedQty > 0);
                        const isNoSupplier = group.supplier === "SIN PROVEEDOR";

                        return (
                          <View key={group.supplier} style={[styles.orderGroupCard, isNoSupplier && styles.orderGroupCardWarning]}>
                            <View style={styles.orderGroupHeader}>
                              <View style={{ flexDirection: "row", alignItems: "center" }}>
                                <Text style={styles.orderGroupSupplierIcon}>🏢</Text>
                                <Text style={styles.orderGroupSupplier}>{group.supplier}</Text>
                              </View>
                              <View style={styles.orderGroupBadge}>
                                <Text style={styles.orderGroupBadgeText}>
                                  {validGroupItems.length} {validGroupItems.length === 1 ? "item" : "items"}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.groupItemsContainer}>
                              {group.items.map((item) => (
                                <View key={item.id} style={styles.groupItemRow}>
                                  <View style={{ flex: 1, marginRight: 8 }}>
                                    <Text style={styles.groupItemName}>
                                      {item.name || item.rawProductName}
                                    </Text>

                                    {item.isSupplierCorrected && (
                                      <View style={styles.correctionBadge}>
                                        <Text style={styles.correctionBadgeText}>
                                          🔄 Corregido de "{item.writtenSupplier}" → "{group.supplier}"
                                        </Text>
                                      </View>
                                    )}

                                    {item.ingredientId && (
                                      <TouchableOpacity onPress={() => handleForceNewItem(item.id)}>
                                        <Text style={{ fontSize: 11, color: '#0038A8', marginTop: 2, textDecorationLine: 'underline' }}>
                                          ¿No es este insumo? Registrar como nuevo
                                        </Text>
                                      </TouchableOpacity>
                                    )}
                                    
                                    {!item.ingredientId && (
                                      <Text style={styles.unlinkedText}>⚠️ Sin vincular a Firebase</Text>
                                    )}
                                  </View>

                                  {/* Editable Quantity */}
                                  <View style={styles.qtyBox}>
                                    <TextInput
                                      style={styles.qtyInput}
                                      keyboardType="numeric"
                                      value={String(item.orderedQty)}
                                      onChangeText={(v) =>
                                        handleUpdateItem(item.id, {
                                          orderedQty: parseFloat(v.replace(",", ".")) || 0,
                                        })
                                      }
                                    />
                                  </View>

                                  {/* Editable Unit */}
                                  <View style={styles.unitBox}>
                                    {Platform.OS === "web" ? (
                                      <select
                                        value={item.unit || "u"}
                                        onChange={(e) => handleUpdateItem(item.id, { unit: e.target.value })}
                                        style={unitSelectStyle}
                                      >
                                        {Object.keys(UNITS).map((u) => (
                                          <option key={u} value={u}>
                                            {UNITS[u].symbol || u}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <Text style={styles.unitText}>{item.unit || "u"}</Text>
                                    )}
                                  </View>

                                  {/* Delete item button */}
                                  <TouchableOpacity
                                    onPress={() => handleRemoveItem(item.id)}
                                    style={styles.itemDeleteBtn}
                                  >
                                    <Text style={styles.itemDeleteText}>✕</Text>
                                  </TouchableOpacity>
                                </View>
                              ))}
                            </View>
                          </View>
                        );
                      })
                    )}
                  </ScrollView>

                  {/* Actions */}
                  <View style={styles.actions}>
                    <TouchableOpacity
                      style={styles.backBtn}
                      onPress={() => setStep(1)}
                      disabled={isProcessing}
                    >
                      <Text style={styles.backBtnText}>← Volver a Editar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.approveBtn, isProcessing && styles.btnDisabled]}
                      onPress={handleApproveAndCreate}
                      disabled={isProcessing}
                    >
                      {isProcessing ? (
                        <ActivityIndicator color="#ffffff" size="small" />
                      ) : (
                        <Text style={styles.approveBtnText}>
                          ✓ Aprobar y Crear Pedidos ({parsedData.groups.filter((g) => g.items.some((i) => i.ingredientId)).length})
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const selectStyle = {
  backgroundColor: "#ffffff",
  borderWidth: 1,
  borderColor: "#cbd5e1",
  borderRadius: 8,
  padding: "6px 10px",
  fontSize: 13,
  color: "#1e293b",
  outline: "none",
  cursor: "pointer",
};

const supplierSelectStyle = {
  backgroundColor: "#ffffff",
  borderWidth: 1.5,
  borderColor: "#cbd5e1",
  borderRadius: 8,
  padding: "8px 12px",
  fontSize: 13,
  color: "#0f172a",
  fontWeight: "600",
  outline: "none",
  cursor: "pointer",
  flex: 1,
};

const unitSelectStyle = {
  backgroundColor: "#f8fafc",
  borderWidth: 1,
  borderColor: "#cbd5e1",
  borderRadius: 6,
  padding: "6px 10px",
  fontSize: 13,
  color: "#1e293b",
  fontWeight: "bold",
  outline: "none",
  cursor: "pointer",
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.75)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  container: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    width: "100%",
    maxWidth: 760,
    maxHeight: "92%",
    display: "flex",
    flexDirection: "column",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    backgroundColor: "#ffffff",
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
  },
  subtitle: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 2,
  },
  closeBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
  },
  closeBtnText: {
    fontSize: 16,
    color: "#64748b",
    fontWeight: "bold",
  },
  body: {
    padding: 20,
    flex: 1,
    display: "flex",
    flexDirection: "column",
  },
  infoBanner: {
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  infoBannerText: {
    fontSize: 13,
    color: "#1e40af",
    lineHeight: 18,
  },
  toolbar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    color: "#334155",
  },
  clearBtn: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  clearBtnText: {
    fontSize: 12,
    color: "#dc2626",
    fontWeight: "600",
  },
  sampleBtn: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  sampleBtnText: {
    fontSize: 12,
    color: "#0038A8",
    fontWeight: "600",
  },
  textArea: {
    backgroundColor: "#f8fafc",
    borderWidth: 1.5,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    padding: 14,
    fontSize: 14,
    color: "#0f172a",
    textAlignVertical: "top",
    minHeight: 180,
    maxHeight: 280,
    fontFamily: Platform.OS === "web" ? "monospace" : "System",
  },
  formatTipsBox: {
    marginTop: 14,
    backgroundColor: "#f1f5f9",
    padding: 12,
    borderRadius: 10,
  },
  formatTipTitle: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#475569",
    marginBottom: 4,
  },
  formatTipItem: {
    fontSize: 12,
    color: "#64748b",
    marginBottom: 2,
  },
  codeText: {
    fontFamily: Platform.OS === "web" ? "monospace" : "System",
    color: "#0f172a",
    fontWeight: "600",
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  cancelBtn: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
  },
  cancelBtnText: {
    fontSize: 14,
    color: "#64748b",
    fontWeight: "bold",
  },
  backBtn: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
  },
  backBtnText: {
    fontSize: 14,
    color: "#475569",
    fontWeight: "bold",
  },
  primaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 10,
    backgroundColor: "#0038A8",
    alignItems: "center",
  },
  primaryBtnText: {
    fontSize: 14,
    color: "#ffffff",
    fontWeight: "bold",
  },
  approveBtn: {
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 10,
    backgroundColor: "#16a34a",
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
  },
  approveBtnText: {
    fontSize: 14,
    color: "#ffffff",
    fontWeight: "bold",
  },
  btnDisabled: {
    opacity: 0.5,
  },
  // Step 2 Styles
  missingHeaderBanner: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  missingBannerTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#92400e",
  },
  missingBannerSub: {
    fontSize: 12.5,
    color: "#78350f",
    lineHeight: 18,
  },
  missingScroll: {
    flex: 1,
    maxHeight: 360,
    marginVertical: 4,
  },
  missingItemCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1.5,
    borderColor: "#fed7aa",
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  missingItemTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
  },
  missingItemName: {
    fontSize: 15,
    fontWeight: "800",
    color: "#1e293b",
  },
  missingItemQty: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 2,
  },
  missingItemDeleteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#fee2e2",
    borderRadius: 6,
  },
  missingItemDeleteText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#dc2626",
  },
  missingFieldRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 8,
  },
  missingFieldLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
    width: 140,
  },
  missingInput: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    color: "#0f172a",
  },
  missingInputSmall: {
    width: 80,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12,
    color: "#0f172a",
    textAlign: "center",
  },
  customSupplierRow: {
    marginBottom: 8,
    marginLeft: 150,
  },
  customSupplierInput: {
    backgroundColor: "#f0fdf4",
    borderWidth: 1.5,
    borderColor: "#86efac",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    fontSize: 13,
    color: "#166534",
    fontWeight: "600",
  },
  chipsContainer: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  chipsTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
    marginBottom: 6,
  },
  chipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chipBtn: {
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  chipBtnActive: {
    backgroundColor: "#eff6ff",
    borderColor: "#3b82f6",
  },
  chipBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#475569",
  },
  chipBtnTextActive: {
    color: "#1d4ed8",
  },
  missingSaveNote: {
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },
  missingSaveNoteText: {
    fontSize: 12,
    color: "#166534",
    lineHeight: 16,
  },
  // Step 3 Styles
  summaryGrid: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  statCard: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
  },
  statCardAccent: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
  },
  statNumber: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
  },
  statLabel: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: "600",
    marginTop: 2,
  },
  correctedNotice: {
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#93c5fd",
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  correctedNoticeTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#1d4ed8",
  },
  correctedNoticeText: {
    fontSize: 12,
    color: "#1e40af",
    marginTop: 2,
  },
  alertBoxWarning: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  alertBoxTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#b45309",
  },
  alertBoxSub: {
    fontSize: 12,
    color: "#92400e",
    marginTop: 2,
    marginBottom: 8,
  },
  ambiguousRow: {
    backgroundColor: "#ffffff",
    borderRadius: 8,
    padding: 8,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "#fef3c7",
  },
  ambiguousRawName: {
    fontSize: 12,
    fontWeight: "600",
    color: "#78350f",
    marginBottom: 4,
  },
  previewScroll: {
    flex: 1,
    maxHeight: 340,
    marginVertical: 6,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 10,
  },
  emptyPreviewText: {
    textAlign: "center",
    padding: 20,
    color: "#94a3b8",
    fontSize: 14,
  },
  orderGroupCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    marginBottom: 12,
    overflow: "hidden",
  },
  orderGroupCardWarning: {
    borderColor: "#fde68a",
    backgroundColor: "#fffdfa",
  },
  orderGroupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  orderGroupSupplierIcon: {
    marginRight: 6,
    fontSize: 16,
  },
  orderGroupSupplier: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  orderGroupBadge: {
    backgroundColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  orderGroupBadgeText: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#475569",
  },
  groupItemsContainer: {
    padding: 10,
  },
  groupItemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  groupItemName: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1e293b",
  },
  correctionBadge: {
    backgroundColor: "#eff6ff",
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 2,
  },
  correctionBadgeText: {
    fontSize: 11,
    color: "#2563eb",
    fontWeight: "600",
  },
  unlinkedText: {
    fontSize: 11,
    color: "#ef4444",
    fontWeight: "600",
    marginTop: 2,
  },
  qtyBox: {
    width: 65,
    marginRight: 6,
  },
  qtyInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 13,
    fontWeight: "bold",
    textAlign: "center",
    color: "#0f172a",
  },
  unitBox: {
    minWidth: 60,
    marginRight: 6,
  },
  unitText: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#475569",
  },
  itemDeleteBtn: {
    padding: 6,
    borderRadius: 6,
    backgroundColor: "#fef2f2",
  },
  itemDeleteText: {
    fontSize: 12,
    color: "#dc2626",
    fontWeight: "bold",
  },
  successContainer: {
    padding: 30,
    alignItems: "center",
  },
  successIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#dcfce7",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  successIconText: {
    fontSize: 32,
    color: "#16a34a",
    fontWeight: "bold",
  },
  successTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 6,
  },
  successSubtitle: {
    fontSize: 14,
    color: "#64748b",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  successOrdersList: {
    width: "100%",
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 14,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  successOrderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  successOrderSupplier: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
  },
  successOrderCount: {
    fontSize: 13,
    color: "#64748b",
  },
  finishBtn: {
    backgroundColor: "#0038A8",
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 12,
  },
  finishBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 15,
  },
});

