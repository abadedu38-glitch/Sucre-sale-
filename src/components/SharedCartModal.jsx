import React, { useState, useMemo, useEffect } from "react";
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Platform,
  Alert,
  ActivityIndicator
} from "react-native";
import { useSharedCart } from "../hooks/useSharedCart";
import { useInventory } from "../context/InventoryContext";
import { useAuth } from "../context/AuthContext";
import { db } from "../lib/firebase";
import { doc, setDoc, updateDoc } from "firebase/firestore";
import { resolveUnitKey, UNITS } from "../utils/unitConverter";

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

import { canUserChooseOrderArea, normalizeOperationalArea } from "../utils/roleUtils";

export default function SharedCartModal({ visible, onClose, selectedArea = null }) {
  const { inventory, addPurchaseOrder } = useInventory();
  const { user, role, usersList } = useAuth();

  const userRole = (role || "").toLowerCase();
  const currentUserData = user && Array.isArray(usersList)
    ? usersList.find((u) => String(u?.email || "").toLowerCase().trim() === String(user.email || "").toLowerCase().trim())
    : null;
  const canSwitchArea = canUserChooseOrderArea({ role: userRole, userData: currentUserData });
  const isBodega = userRole === "bodega";

  const {
    cart,
    effectiveRole,
    activeArea,
    setActiveArea,
    addToCart,
    updateCartItemQty,
    updateCartItemUnit,
    removeFromCart,
    clearCart
  } = useSharedCart(undefined, selectedArea);

  // Mode: "view" (Lectura) or "edit" (Edición y Agregar)
  const [mode, setMode] = useState("view");

  // Flow Steps: 1: Cart, 2: Assign missing suppliers, 3: Confirm orders
  const [checkoutStep, setCheckoutStep] = useState(1);
  const [unassignedItems, setUnassignedItems] = useState([]);
  const [missingAssignments, setMissingAssignments] = useState({});
  const [groupedOrders, setGroupedOrders] = useState([]);
  const [isSavingInventory, setIsSavingInventory] = useState(false);
  const [globalNotes, setGlobalNotes] = useState("");

  // Form for adding new ingredients directly inside the modal
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIngredient, setSelectedIngredient] = useState(null);
  const [addQty, setAddQty] = useState("1");
  const [addUnit, setAddUnit] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const submitLockRef = React.useRef(false);
  const attemptIdRef = React.useRef(null);

  const items = cart.items || [];

  // Reset state when opening
  useEffect(() => {
    if (visible) {
      setCheckoutStep(1);
      setUnassignedItems([]);
      setMissingAssignments({});
      setGroupedOrders([]);
      setGlobalNotes("");
      setIsSavingInventory(false);
      setIsSubmitting(false);
      setCheckoutError("");
      submitLockRef.current = false;
      attemptIdRef.current = null;
    }
  }, [visible]);

  // Existing suppliers for suggestions
  const existingSuppliers = useMemo(() => {
    const set = new Set((inventory || []).map((i) => (i.supplier || "").trim().toUpperCase()).filter(Boolean));
    return Array.from(set).sort();
  }, [inventory]);

  const allSupplierSuggestions = useMemo(() => {
    const set = new Set([...existingSuppliers, ...POPULAR_SUPPLIERS]);
    return Array.from(set).sort();
  }, [existingSuppliers]);

  // Filtered inventory list for quick search
  const filteredInventory = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    return (inventory || [])
      .filter((ing) => (ing.name || "").toLowerCase().includes(q) || (ing.category || "").toLowerCase().includes(q))
      .slice(0, 8);
  }, [inventory, searchQuery]);

  const handleSelectIngredient = (ing) => {
    setSelectedIngredient(ing);
    setSearchQuery(ing.name);
    setAddUnit("");
    setShowDropdown(false);
  };

  const handleAddItemToCart = async () => {
    if (!selectedIngredient && !searchQuery.trim()) {
      if (Platform.OS === "web") {
        window.alert("Por favor selecciona o escribe el nombre del insumo.");
      } else {
        Alert.alert("Atención", "Por favor selecciona o escribe el nombre del insumo.");
      }
      return;
    }

    const qtyNumber = parseFloat(addQty);
    if (isNaN(qtyNumber) || qtyNumber <= 0) {
      if (Platform.OS === "web") {
        window.alert("Por favor ingresa una cantidad válida mayor a 0.");
      } else {
        Alert.alert("Atención", "Por favor ingresa una cantidad válida mayor a 0.");
      }
      return;
    }

    const ingId = selectedIngredient ? selectedIngredient.id : `custom_${Date.now()}`;
    const ingName = selectedIngredient ? selectedIngredient.name : searchQuery.trim();
    const ingUnit = addUnit || (selectedIngredient ? selectedIngredient.unit || "u" : "u");
    const ingCost = selectedIngredient ? selectedIngredient.unitCost || 0 : 0;
    const ingCategory = selectedIngredient ? selectedIngredient.category || "" : "";

    await addToCart(ingId, ingName, qtyNumber, ingUnit, ingCost, ingCategory);

    setSelectedIngredient(null);
    setSearchQuery("");
    setAddQty("1");
    setAddUnit("");
    setShowDropdown(false);
  };

  const handleClearCart = async () => {
    const confirmClear = Platform.OS === "web" 
      ? window.confirm("¿Seguro que deseas vaciar todos los insumos de esta lista provisional?")
      : true;
    
    if (confirmClear) {
      await clearCart();
    }
  };

  const buildGroupedOrders = (cartItemsList, customSuppliersMap = {}) => {
    const groups = {};
    cartItemsList.forEach(item => {
      let supplier = customSuppliersMap[item.ingredientId];
      if (!supplier) {
        const invMatch = inventory.find((i) => String(i.id) === String(item.ingredientId));
        supplier = invMatch?.supplier || "SIN PROVEEDOR";
      }
      supplier = supplier.trim().toUpperCase();
      
      if (!groups[supplier]) groups[supplier] = { supplier, items: [] };
      groups[supplier].items.push(item);
    });
    setGroupedOrders(Object.values(groups).sort((a,b) => a.supplier.localeCompare(b.supplier)));
  };

  const handlePrepareOrders = () => {
    if (items.length === 0) return;

    const unassigned = [];
    items.forEach((item) => {
      const invMatch = inventory.find((i) => String(i.id) === String(item.ingredientId));
      // It's unassigned if it's missing from inventory, or if it exists but has no supplier
      if (!invMatch || !invMatch.supplier || !invMatch.supplier.trim()) {
        unassigned.push({ ...item, invMatch });
      }
    });

    if (unassigned.length > 0) {
      const initialAssignments = {};
      unassigned.forEach(item => {
        initialAssignments[item.ingredientId] = {
          supplier: existingSuppliers.length > 0 ? existingSuppliers[0] : "MERCADO",
          customSupplier: "",
          unit: item.unit || "u"
        };
      });
      setMissingAssignments(initialAssignments);
      setUnassignedItems(unassigned);
      setCheckoutStep(2);
    } else {
      buildGroupedOrders(items);
      setCheckoutStep(3);
    }
  };

  const handleUpdateMissingAssignment = (itemId, updates) => {
    setMissingAssignments(prev => ({
      ...prev,
      [itemId]: { ...(prev[itemId] || {}), ...updates }
    }));
  };

  const handleRemoveUnassignedItem = async (ingredientId) => {
    await removeFromCart(ingredientId);
    setUnassignedItems(prev => {
      const newArr = prev.filter(i => i.ingredientId !== ingredientId);
      if (newArr.length === 0) {
        // No more unassigned items, fetch remaining and build orders
        const remainingItems = items.filter(i => i.ingredientId !== ingredientId);
        if (remainingItems.length === 0) {
          setCheckoutStep(1); // everything was deleted
        } else {
          buildGroupedOrders(remainingItems);
          setCheckoutStep(3);
        }
      }
      return newArr;
    });
  };

  const canSaveMissingItems = useMemo(() => {
    return unassignedItems.every((item) => {
      const assignment = missingAssignments[item.ingredientId];
      if (!assignment) return false;
      if (assignment.supplier === "__CUSTOM__") {
        return Boolean(assignment.customSupplier && assignment.customSupplier.trim());
      }
      return Boolean(assignment.supplier && assignment.supplier.trim());
    });
  }, [unassignedItems, missingAssignments]);

  const handleSaveMissingAndContinue = async () => {
    setIsSavingInventory(true);
    try {
      const customSuppliersMap = {}; // mapping of ingredientId -> confirmed supplier

      for (const item of unassignedItems) {
        const assignment = missingAssignments[item.ingredientId] || {};
        let finalSupplier = (assignment.supplier === "__CUSTOM__" ? assignment.customSupplier : assignment.supplier) || "";
        finalSupplier = finalSupplier.trim().toUpperCase() || "MERCADO";
        const resolvedUnit = resolveUnitKey(assignment.unit || item.unit || "u");

        if (!item.invMatch) {
          // Completely new item, save to inventory permanently
          const newIngId = `ing_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
          
          const newInvDoc = {
            id: newIngId,
            name: item.name,
            supplier: finalSupplier,
            unit: resolvedUnit,
            currentStock: 0,
            minStock: 0,
            unitCost: item.cost || 0,
            category: item.category || "General",
            status: "active",
            createdAt: new Date().toISOString(),
            createdFrom: "SHARED_CART",
            createdBy: user?.email || "Usuario"
          };
          await setDoc(doc(db, "inventory", newIngId), JSON.parse(JSON.stringify(newInvDoc)));

          // Update the cart locally to point to this real ID
          await removeFromCart(item.ingredientId);
          await addToCart(newIngId, item.name, item.orderedQty, resolvedUnit, item.cost, item.category);

          customSuppliersMap[newIngId] = finalSupplier;
        } else {
          // Exists in inventory, but was missing a supplier. Let's update it in Firestore!
          await updateDoc(doc(db, "inventory", item.ingredientId), {
            supplier: finalSupplier,
            unit: resolvedUnit
          });
          customSuppliersMap[item.ingredientId] = finalSupplier;
        }
      }

      // We wait a tiny bit to ensure the cart hook processes the deletes/adds if we mapped IDs
      setTimeout(() => {
        // Re-build groups locally to avoid waiting for Firebase snapshot
        const localUpdatedItems = items.map(i => {
          const uItem = unassignedItems.find(u => u.ingredientId === i.ingredientId);
          if (uItem) {
            const assignment = missingAssignments[uItem.ingredientId];
            let fSupplier = (assignment.supplier === "__CUSTOM__" ? assignment.customSupplier : assignment.supplier) || "MERCADO";
            fSupplier = fSupplier.trim().toUpperCase();
            return { ...i, supplierOverride: fSupplier };
          }
          return i;
        });

        const groups = {};
        localUpdatedItems.forEach(item => {
          let supplier = item.supplierOverride;
          if (!supplier) {
            const invMatch = inventory.find((i) => String(i.id) === String(item.ingredientId));
            supplier = invMatch?.supplier || "SIN PROVEEDOR";
          }
          supplier = supplier.trim().toUpperCase();
          if (!groups[supplier]) groups[supplier] = { supplier, items: [] };
          groups[supplier].items.push(item);
        });

        setGroupedOrders(Object.values(groups).sort((a,b) => a.supplier.localeCompare(b.supplier)));
        setCheckoutStep(3);
        setIsSavingInventory(false);
      }, 500);

    } catch (err) {
      console.error("Error asignando proveedores:", err);
      if (Platform.OS === "web") window.alert("Error guardando proveedores: " + err.message);
      else Alert.alert("Error", "Error guardando proveedores: " + err.message);
      setIsSavingInventory(false);
    }
  };

  const handleCheckoutFinal = async () => {
    if (groupedOrders.length === 0) return;
    if (isSubmitting || submitLockRef.current) return;

    const resolvedArea = normalizeOperationalArea(activeArea);
    if (!resolvedArea) {
      setCheckoutError("Área no definida. Seleccione Cocina o Barra antes de confirmar el pedido.");
      return;
    }

    if (!attemptIdRef.current) {
      attemptIdRef.current = `cart_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    }

    setCheckoutError("");
    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      for (const group of groupedOrders) {
        const order = {
          id: `PO-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          submissionId: `${attemptIdRef.current}_${group.supplier}`,
          supplier: group.supplier,
          date: new Date().toISOString(),
          status: "Pendiente",
          area: resolvedArea,
          items: group.items.map((i) => ({
            ...i,
            id: `item_${Math.random().toString(36).substring(2, 8)}`,
            area: resolvedArea,
            orderedQty: Number(i.orderedQty) || 1,
            receivedQty: 0,
          })),
          notes: globalNotes.trim(),
          createdBy: user?.email || "unknown",
          createdByRole: userRole || resolvedArea,
          createdByName: user?.displayName || user?.email || "Usuario",
        };
        await addPurchaseOrder(order);
      }

      await clearCart();
      attemptIdRef.current = null;
      setCheckoutStep(1);
      setGlobalNotes("");
      setMode("view");
      onClose();

      const successMsg = `Se generaron ${groupedOrders.length} pedido(s) con éxito para ${resolvedArea.toUpperCase()}.`;
      if (Platform.OS !== "web") {
        Alert.alert("Pedidos Generados", successMsg);
      }
    } catch (err) {
      console.error("Error creating orders:", err);
      const errMsg = err?.message || "Hubo un error al generar los pedidos. Sus productos siguen guardados para reintentar.";
      setCheckoutError(errMsg);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setCheckoutStep(1);
    onClose();
  };

  const areaColor = activeArea === "barra" ? "#2563eb" : "#d97706";
  const areaBadgeBg = activeArea === "barra" ? "#dbeafe" : "#fef3c7";
  const areaBadgeText = activeArea === "barra" ? "#1e40af" : "#92400e";

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={true}
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleGroup}>
              <Text style={styles.mainTitle}>🛒 Lista Provisional</Text>
              <View style={[styles.areaBadge, { backgroundColor: areaBadgeBg }]}>
                <Text style={[styles.areaBadgeText, { color: areaBadgeText }]}>
                  {activeArea.toUpperCase()}
                </Text>
              </View>
            </View>

            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Render Step 1: Normal Cart (View/Edit) */}
          {checkoutStep === 1 && (
            <>
              {canSwitchArea && (
                <View style={styles.areaSwitchRow}>
                  <Text style={styles.areaSwitchLabel}>Cambiar Área:</Text>
                  <TouchableOpacity
                    style={[styles.areaOptionBtn, activeArea === "cocina" && styles.areaOptionBtnActiveCocina]}
                    onPress={() => setActiveArea("cocina")}
                  >
                    <Text style={[styles.areaOptionText, activeArea === "cocina" && styles.areaOptionTextActive]}>🍳 Cocina</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.areaOptionBtn, activeArea === "barra" && styles.areaOptionBtnActiveBarra]}
                    onPress={() => setActiveArea("barra")}
                  >
                    <Text style={[styles.areaOptionText, activeArea === "barra" && styles.areaOptionTextActive]}>☕ Barra</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.tabContainer}>
                <TouchableOpacity style={[styles.tabBtn, mode === "view" && styles.tabBtnActive]} onPress={() => setMode("view")}>
                  <Text style={[styles.tabBtnText, mode === "view" && styles.tabBtnTextActive]}>👁️ Modo Lectura</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tabBtn, mode === "edit" && styles.tabBtnActive]} onPress={() => setMode("edit")}>
                  <Text style={[styles.tabBtnText, mode === "edit" && styles.tabBtnTextActive]}>✏️ Modo Edición / Agregar</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.metaBanner}>
                <Text style={styles.metaBannerText}>
                  {cart?.lastUpdatedBy
                    ? `Última actualización por ${cart.lastUpdatedBy}${cart.updatedAt ? ` (${new Date(cart.updatedAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })})` : ""}`
                    : "Lista compartida en tiempo real con todo tu equipo"}
                </Text>
              </View>

              <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner} keyboardShouldPersistTaps="handled">
                {mode === "edit" && (
                  <View style={styles.addSectionBox}>
                    <Text style={styles.sectionHeading}>➕ Agregar Insumo a la Lista</Text>
                    <View style={styles.addInputsRow}>
                      <View style={{ flex: 2, position: "relative", zIndex: 1000 }}>
                        <TextInput
                          style={styles.textInput}
                          placeholder="Buscar o escribir insumo..."
                          value={searchQuery}
                          onChangeText={(t) => { setSearchQuery(t); setSelectedIngredient(null); setShowDropdown(true); setAddUnit(""); }}
                          onFocus={() => setShowDropdown(true)}
                        />
                        {showDropdown && filteredInventory.length > 0 && (
                          <View style={styles.dropdownList}>
                            <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                              {filteredInventory.map((ing) => (
                                <TouchableOpacity key={ing.id} style={styles.dropdownItem} onPress={() => handleSelectIngredient(ing)}>
                                  <Text style={styles.dropdownItemName}>{ing.name}</Text>
                                  <Text style={styles.dropdownItemSub}>{ing.category || "General"} • Stock: {ing.currentStock} {ing.unit}</Text>
                                </TouchableOpacity>
                              ))}
                            </ScrollView>
                          </View>
                        )}
                      </View>
                      <View style={{ flex: 1.5, marginLeft: 8, flexDirection: "row", gap: 4 }}>
                        <TextInput
                          style={[styles.textInput, { flex: 1, textAlign: "center", paddingHorizontal: 4 }]}
                          placeholder="Cant."
                          keyboardType="numeric"
                          value={addQty}
                          onChangeText={setAddQty}
                        />
                        {Platform.OS === "web" ? (
                          <select
                            value={addUnit || (selectedIngredient?.unit || "u")}
                            onChange={(e) => setAddUnit(e.target.value)}
                            style={{ flex: 1, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, fontSize: 13, color: "#0f172a", minWidth: 60 }}
                          >
                            <option value="">U.M.</option>
                            {Object.keys(UNITS).map((u) => (
                              <option key={u} value={u}>
                                {UNITS[u].symbol || u} - {UNITS[u].name || u}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <TextInput
                            style={[styles.textInput, { flex: 1, textAlign: "center", paddingHorizontal: 4 }]}
                            placeholder="u"
                            value={addUnit}
                            onChangeText={setAddUnit}
                          />
                        )}
                      </View>
                      <TouchableOpacity style={[styles.addBtn, { backgroundColor: areaColor }]} onPress={handleAddItemToCart}>
                        <Text style={styles.addBtnText}>+ Agregar</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                <View style={styles.itemsListContainer}>
                  <View style={styles.itemsListHeader}>
                    <Text style={styles.itemsListTitle}>Insumos Acumulados ({items.length})</Text>
                    {mode === "edit" && items.length > 0 && (
                      <TouchableOpacity onPress={handleClearCart}>
                        <Text style={styles.clearListText}>Vaciar Lista</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {items.length === 0 ? (
                    <View style={styles.emptyContainer}>
                      <Text style={styles.emptyIcon}>🧺</Text>
                      <Text style={styles.emptyTitle}>No hay insumos en el carrito de {activeArea}</Text>
                      <Text style={styles.emptySub}>
                        {mode === "view"
                          ? "Pasa al Modo Edición o añade insumos desde el Inventario/Dashboard para armar la lista."
                          : "Usa el buscador de arriba para agregar productos."}
                      </Text>
                      {mode === "view" && (
                        <TouchableOpacity style={[styles.switchModeBtn, { borderColor: areaColor }]} onPress={() => setMode("edit")}>
                          <Text style={[styles.switchModeBtnText, { color: areaColor }]}>✏️ Ir a Modo Edición</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : (
                    items.map((item, index) => (
                      <View key={item.ingredientId || index} style={styles.itemCard}>
                        <View style={styles.itemMainInfo}>
                          <Text style={styles.itemNameText}>{item.name}</Text>
                          {item.category ? <Text style={styles.itemCategoryText}>{item.category}</Text> : null}
                          {item.addedBy && <Text style={styles.itemAuthorText}>👤 {item.addedBy}</Text>}
                        </View>
                        {mode === "view" ? (
                          <View style={styles.readOnlyQtyBadge}>
                            <Text style={styles.readOnlyQtyNumber}>{Number(item.orderedQty).toFixed(2)}</Text>
                            <Text style={styles.readOnlyQtyUnit}>{item.unit}</Text>
                          </View>
                        ) : (
                          <View style={styles.editControlsGroup}>
                            <TouchableOpacity style={styles.qtyStepBtn} onPress={() => updateCartItemQty(item.ingredientId, Math.max(0.1, item.orderedQty - 1))}>
                              <Text style={styles.qtyStepText}>-</Text>
                            </TouchableOpacity>
                            <TextInput
                              style={styles.qtyInputInline}
                              keyboardType="numeric"
                              value={String(item.orderedQty)}
                              onChangeText={(val) => updateCartItemQty(item.ingredientId, val)}
                            />
                            
{Platform.OS === "web" ? (
  <select
    value={item.unit || "u"}
    onChange={(e) => updateCartItemUnit(item.ingredientId, e.target.value)}
    style={{ backgroundColor: "transparent", border: "none", fontSize: 12, fontWeight: "600", color: "#64748b", outline: "none", minWidth: 40, cursor: "pointer" }}
  >
    {Object.keys(UNITS).map((u) => (
      <option key={u} value={u}>{UNITS[u].symbol || u}</option>
    ))}
  </select>
) : (
  <Text style={styles.unitInlineText}>{item.unit}</Text>
)}

                            <TouchableOpacity style={styles.qtyStepBtn} onPress={() => updateCartItemQty(item.ingredientId, item.orderedQty + 1)}>
                              <Text style={styles.qtyStepText}>+</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.deleteItemBtn} onPress={() => removeFromCart(item.ingredientId)}>
                              <Text style={styles.deleteItemBtnText}>✕</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    ))
                  )}
                </View>

                {mode === "edit" && items.length > 0 && (
                  <View style={styles.checkoutSection}>
                    <TouchableOpacity style={styles.confirmCheckoutBtn} onPress={handlePrepareOrders}>
                      <Text style={styles.confirmCheckoutBtnText}>🚀 Preparar y Generar Pedidos Oficiales</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {mode === "view" && items.length > 0 && (
                  <View style={{ marginTop: 20, marginBottom: 10 }}>
                    <TouchableOpacity style={[styles.confirmCheckoutBtn, { backgroundColor: areaColor }]} onPress={() => setMode("edit")}>
                      <Text style={styles.confirmCheckoutBtnText}>✏️ Ir a Modo Edición / Generar Pedidos</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            </>
          )}

          {/* Render Step 2: Assign missing suppliers */}
          {checkoutStep === 2 && (
            <View style={{ flex: 1 }}>
              <View style={styles.missingHeaderBanner}>
                <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
                  <Text style={{ fontSize: 18, marginRight: 6 }}>⚠️</Text>
                  <Text style={styles.missingBannerTitle}>
                    ITEMS NO REGISTRADOS / SIN PROVEEDOR ({unassignedItems.length})
                  </Text>
                </View>
                <Text style={styles.missingBannerSub}>
                  Los siguientes insumos no existen en el inventario o no tienen un proveedor asociado. Asigna a quién se los vas a pedir para guardarlos permanentemente.
                </Text>
              </View>

              <ScrollView style={styles.missingScroll} showsVerticalScrollIndicator={true}>
                {unassignedItems.map((item) => {
                  const assignment = missingAssignments[item.ingredientId] || {
                    supplier: "MERCADO",
                    customSupplier: "",
                    unit: item.unit || "u",
                  };
                  const isCustom = assignment.supplier === "__CUSTOM__";

                  return (
                    <View key={item.ingredientId} style={styles.missingItemCard}>
                      <View style={styles.missingItemTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.missingItemName}>
                            📌 {item.name}
                          </Text>
                          <Text style={styles.missingItemQty}>
                            Cantidad a pedir: <Text style={{ fontWeight: "bold", color: "#0f172a" }}>{item.orderedQty} {assignment.unit || item.unit}</Text>
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => handleRemoveUnassignedItem(item.ingredientId)} style={styles.missingItemDeleteBtn}>
                          <Text style={styles.missingItemDeleteText}>✕ Quitar del pedido</Text>
                        </TouchableOpacity>
                      </View>

                      {/* Unit Selector */}
                      {!item.invMatch && (
                        <View style={styles.missingFieldRow}>
                          <Text style={styles.missingFieldLabel}>Unidad de medida:</Text>
                          {Platform.OS === "web" ? (
                            <select
                              value={assignment.unit || "u"}
                              onChange={(e) => handleUpdateMissingAssignment(item.ingredientId, { unit: e.target.value })}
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
                              onChangeText={(v) => handleUpdateMissingAssignment(item.ingredientId, { unit: v })}
                            />
                          )}
                        </View>
                      )}

                      {/* Supplier Dropdown */}
                      <View style={styles.missingFieldRow}>
                        <Text style={styles.missingFieldLabel}>Proveedor:</Text>
                        {Platform.OS === "web" ? (
                          <select
                            value={assignment.supplier || ""}
                            onChange={(e) => handleUpdateMissingAssignment(item.ingredientId, { supplier: e.target.value })}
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
                            placeholder="Nombre del proveedor..."
                            value={assignment.supplier}
                            onChangeText={(v) => handleUpdateMissingAssignment(item.ingredientId, { supplier: v })}
                          />
                        )}
                      </View>

                      {isCustom && (
                        <View style={styles.customSupplierRow}>
                          <TextInput
                            style={styles.customSupplierInput}
                            placeholder="Escribe el nombre del nuevo proveedor..."
                            placeholderTextColor="#94a3b8"
                            value={assignment.customSupplier || ""}
                            onChangeText={(v) => handleUpdateMissingAssignment(item.ingredientId, { customSupplier: v })}
                          />
                        </View>
                      )}

                      <View style={styles.chipsContainer}>
                        <Text style={styles.chipsTitle}>Sugerencias rápidas:</Text>
                        <View style={styles.chipsRow}>
                          {allSupplierSuggestions.slice(0, 6).map((sup) => {
                            const isSelected = assignment.supplier === sup;
                            return (
                              <TouchableOpacity
                                key={sup}
                                style={[styles.chipBtn, isSelected && styles.chipBtnActive]}
                                onPress={() => handleUpdateMissingAssignment(item.ingredientId, { supplier: sup, customSupplier: "" })}
                              >
                                <Text style={[styles.chipBtnText, isSelected && styles.chipBtnTextActive]}>{sup}</Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              <View style={styles.actionsRow}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setCheckoutStep(1)} disabled={isSavingInventory}>
                  <Text style={styles.backBtnText}>← Volver</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.approveBtn, (!canSaveMissingItems || isSavingInventory) && styles.btnDisabled]}
                  onPress={handleSaveMissingAndContinue}
                  disabled={!canSaveMissingItems || isSavingInventory}
                >
                  {isSavingInventory ? <ActivityIndicator color="#ffffff" size="small" /> : <Text style={styles.approveBtnText}>✓ Guardar y Continuar →</Text>}
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Render Step 3: Confirm Orders Grouped */}
          {checkoutStep === 3 && (
            <View style={{ flex: 1 }}>
              <Text style={styles.mainTitle}>Generando Pedidos ({groupedOrders.length})</Text>
              <Text style={styles.subtitleText}>El sistema agrupará estos insumos en pedidos separados por proveedor.</Text>

              <ScrollView style={styles.previewScroll} showsVerticalScrollIndicator={true}>
                {groupedOrders.map((group) => (
                  <View key={group.supplier} style={styles.orderGroupCard}>
                    <View style={styles.orderGroupHeader}>
                      <Text style={styles.orderGroupTitle}>🏢 Proveedor: {group.supplier}</Text>
                      <View style={styles.orderGroupBadge}>
                        <Text style={styles.orderGroupBadgeText}>{group.items.length} items</Text>
                      </View>
                    </View>
                    <View style={styles.orderGroupItemList}>
                      {group.items.map((item, idx) => (
                        <View key={idx} style={styles.orderGroupItemRow}>
                          <Text style={styles.orderGroupItemName}>• {item.name}</Text>
                          <Text style={styles.orderGroupItemQty}>{item.orderedQty} {item.unit}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ))}
                
                <View style={styles.checkoutSection}>
                  <Text style={styles.inputLabel}>Notas / Observaciones Globales (Opcional)</Text>
                  <TextInput
                    style={[styles.textInput, { minHeight: 60, textAlignVertical: "top" }]}
                    multiline
                    numberOfLines={2}
                    placeholder="Ej. Entregar antes de las 10am..."
                    value={globalNotes}
                    onChangeText={setGlobalNotes}
                  />
                </View>
              </ScrollView>

              {checkoutError ? (
                <View style={{ backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fca5a5", borderRadius: 8, padding: 10, marginBottom: 10 }}>
                  <Text style={{ color: "#b91c1c", fontSize: 12.5, fontWeight: "700" }}>
                    ⚠️ {checkoutError}
                  </Text>
                </View>
              ) : null}

              <View style={styles.actionsRow}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setCheckoutStep(1)} disabled={isSubmitting}>
                  <Text style={styles.backBtnText}>← Modificar Lista</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.confirmCheckoutBtn, { flex: 2, marginTop: 0 }, isSubmitting && styles.btnDisabled]}
                  onPress={handleCheckoutFinal}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? <ActivityIndicator color="#ffffff" size="small" /> : <Text style={styles.confirmCheckoutBtnText}>🚀 Confirmar {groupedOrders.length} Pedido(s)</Text>}
                </TouchableOpacity>
              </View>
            </View>
          )}

        </View>
      </View>
    </Modal>
  );
}

// ----------------- Extra Styles for Steps 2 & 3 -----------------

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
  // Original styles
  overlay: { flex: 1, backgroundColor: "rgba(15, 23, 42, 0.65)", justifyContent: "center", alignItems: "center", padding: 16 },
  modalContainer: { width: "100%", maxWidth: 620, backgroundColor: "#ffffff", borderRadius: 16, padding: 20, maxHeight: "92%", display: "flex", flexDirection: "column", shadowColor: "#000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.15, shadowRadius: 20, elevation: 8 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  headerTitleGroup: { flexDirection: "row", alignItems: "center", gap: 8 },
  mainTitle: { fontSize: 20, fontWeight: "700", color: "#0f172a" },
  areaBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  areaBadgeText: { fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },
  closeBtn: { padding: 6, borderRadius: 8, backgroundColor: "#f1f5f9" },
  closeBtnText: { fontSize: 16, fontWeight: "bold", color: "#64748b" },
  areaSwitchRow: { flexDirection: "row", alignItems: "center", backgroundColor: "#f8fafc", padding: 8, borderRadius: 8, marginBottom: 12, borderWidth: 1, borderColor: "#e2e8f0" },
  areaSwitchLabel: { fontSize: 12, fontWeight: "600", color: "#64748b", marginRight: 8 },
  areaOptionBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#cbd5e1", marginRight: 6 },
  areaOptionBtnActiveCocina: { backgroundColor: "#fef3c7", borderColor: "#d97706" },
  areaOptionBtnActiveBarra: { backgroundColor: "#dbeafe", borderColor: "#2563eb" },
  areaOptionText: { fontSize: 12, fontWeight: "600", color: "#475569" },
  areaOptionTextActive: { color: "#0f172a", fontWeight: "700" },
  tabContainer: { flexDirection: "row", backgroundColor: "#f1f5f9", borderRadius: 10, padding: 4, marginBottom: 12 },
  tabBtn: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 8 },
  tabBtnActive: { backgroundColor: "#ffffff", shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2, elevation: 2 },
  tabBtnText: { fontSize: 13, fontWeight: "600", color: "#64748b" },
  tabBtnTextActive: { color: "#0f172a", fontWeight: "700" },
  metaBanner: { backgroundColor: "#f8fafc", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: "#3b82f6" },
  metaBannerText: { fontSize: 12, color: "#475569", fontStyle: "italic" },
  scrollContent: { flex: 1 },
  scrollInner: { paddingBottom: 16 },
  addSectionBox: { backgroundColor: "#f8fafc", padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#e2e8f0", marginBottom: 16 },
  sectionHeading: { fontSize: 14, fontWeight: "700", color: "#1e293b", marginBottom: 8 },
  addInputsRow: { flexDirection: "row", alignItems: "center" },
  textInput: { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: "#0f172a" },
  dropdownList: { position: "absolute", top: 44, left: 0, right: 0, backgroundColor: "#ffffff", borderRadius: 8, borderWidth: 1, borderColor: "#cbd5e1", maxHeight: 180, zIndex: 9999, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 6 },
  dropdownItem: { padding: 10, borderBottomWidth: 1, borderBottomColor: "#f1f5f9" },
  dropdownItemName: { fontSize: 14, fontWeight: "600", color: "#0f172a" },
  dropdownItemSub: { fontSize: 11, color: "#64748b" },
  addBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, marginLeft: 8, alignItems: "center", justifyContent: "center" },
  addBtnText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
  itemsListContainer: { marginBottom: 16 },
  itemsListHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  itemsListTitle: { fontSize: 14, fontWeight: "700", color: "#334155" },
  clearListText: { fontSize: 12, fontWeight: "600", color: "#ef4444" },
  emptyContainer: { alignItems: "center", justifyContent: "center", paddingVertical: 32, paddingHorizontal: 16, backgroundColor: "#f8fafc", borderRadius: 12, borderWidth: 1, borderColor: "#f1f5f9" },
  emptyIcon: { fontSize: 36, marginBottom: 8 },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: "#334155", textAlign: "center", marginBottom: 4 },
  emptySub: { fontSize: 13, color: "#64748b", textAlign: "center", maxWidth: 320, marginBottom: 12 },
  switchModeBtn: { borderWidth: 1.5, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  switchModeBtnText: { fontSize: 13, fontWeight: "700" },
  itemCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, padding: 12, marginBottom: 8 },
  itemMainInfo: { flex: 1, marginRight: 12 },
  itemNameText: { fontSize: 15, fontWeight: "600", color: "#0f172a" },
  itemCategoryText: { fontSize: 12, color: "#64748b" },
  itemAuthorText: { fontSize: 11, color: "#94a3b8", marginTop: 2 },
  readOnlyQtyBadge: { backgroundColor: "#f1f5f9", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, alignItems: "center" },
  readOnlyQtyNumber: { fontSize: 16, fontWeight: "700", color: "#0f172a" },
  readOnlyQtyUnit: { fontSize: 11, fontWeight: "600", color: "#64748b" },
  editControlsGroup: { flexDirection: "row", alignItems: "center", gap: 4 },
  qtyStepBtn: { width: 28, height: 28, borderRadius: 6, backgroundColor: "#f1f5f9", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#cbd5e1" },
  qtyStepText: { fontSize: 16, fontWeight: "700", color: "#334155" },
  qtyInputInline: { width: 46, paddingVertical: 4, paddingHorizontal: 2, textAlign: "center", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 6, fontSize: 13, fontWeight: "600", backgroundColor: "#ffffff", color: "#0f172a" },
  unitInlineText: { fontSize: 12, color: "#64748b", fontWeight: "600", minWidth: 20 },
  deleteItemBtn: { padding: 6, borderRadius: 6, backgroundColor: "#fee2e2", marginLeft: 4 },
  deleteItemBtnText: { color: "#dc2626", fontSize: 12, fontWeight: "bold" },
  checkoutSection: { backgroundColor: "#f8fafc", padding: 14, borderRadius: 12, borderWidth: 1, borderColor: "#e2e8f0", marginTop: 8 },
  inputLabel: { fontSize: 13, fontWeight: "600", color: "#334155", marginBottom: 4, marginTop: 8 },
  confirmCheckoutBtn: { backgroundColor: "#059669", paddingVertical: 12, borderRadius: 10, alignItems: "center", marginTop: 14, shadowColor: "#059669", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4, elevation: 3 },
  confirmCheckoutBtnText: { color: "#ffffff", fontSize: 14, fontWeight: "700" },

  // New Step 2 styles
  subtitleText: { fontSize: 14, color: "#64748b", marginBottom: 12 },
  missingHeaderBanner: { backgroundColor: "#fffbeb", borderWidth: 1, borderColor: "#fde68a", borderRadius: 12, padding: 14, marginBottom: 14 },
  missingBannerTitle: { fontSize: 14, fontWeight: "800", color: "#92400e" },
  missingBannerSub: { fontSize: 12.5, color: "#78350f", lineHeight: 18 },
  missingScroll: { flex: 1, maxHeight: 360, marginVertical: 4 },
  missingItemCard: { backgroundColor: "#ffffff", borderWidth: 1.5, borderColor: "#fed7aa", borderRadius: 12, padding: 14, marginBottom: 12 },
  missingItemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 },
  missingItemName: { fontSize: 15, fontWeight: "800", color: "#1e293b" },
  missingItemQty: { fontSize: 13, color: "#64748b", marginTop: 2 },
  missingItemDeleteBtn: { paddingHorizontal: 10, paddingVertical: 4, backgroundColor: "#fee2e2", borderRadius: 6 },
  missingItemDeleteText: { fontSize: 11, fontWeight: "700", color: "#dc2626" },
  missingFieldRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  missingFieldLabel: { fontSize: 13, fontWeight: "700", color: "#334155", width: 130 },
  missingInput: { flex: 1, backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, color: "#0f172a" },
  missingInputSmall: { width: 80, backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12, color: "#0f172a", textAlign: "center" },
  customSupplierRow: { marginBottom: 8, marginLeft: 140 },
  customSupplierInput: { backgroundColor: "#f0fdf4", borderWidth: 1.5, borderColor: "#86efac", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7, fontSize: 13, color: "#166534", fontWeight: "600" },
  chipsContainer: { marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#f1f5f9" },
  chipsTitle: { fontSize: 11, fontWeight: "700", color: "#64748b", marginBottom: 6 },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chipBtn: { backgroundColor: "#f1f5f9", borderWidth: 1, borderColor: "#e2e8f0", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  chipBtnActive: { backgroundColor: "#eff6ff", borderColor: "#3b82f6" },
  chipBtnText: { fontSize: 11, fontWeight: "700", color: "#475569" },
  chipBtnTextActive: { color: "#1d4ed8" },
  
  // New Actions Row and Step 3 Styles
  actionsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 16, gap: 12 },
  backBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: "#f1f5f9", alignItems: "center" },
  backBtnText: { color: "#475569", fontWeight: "600", fontSize: 14 },
  approveBtn: { flex: 2, paddingVertical: 12, borderRadius: 10, backgroundColor: "#0f172a", alignItems: "center" },
  approveBtnText: { color: "#ffffff", fontWeight: "600", fontSize: 14 },
  btnDisabled: { opacity: 0.5 },
  previewScroll: { flex: 1, maxHeight: 380 },
  orderGroupCard: { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 12, padding: 14, marginBottom: 12 },
  orderGroupHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#f1f5f9", paddingBottom: 8, marginBottom: 8 },
  orderGroupTitle: { fontSize: 15, fontWeight: "700", color: "#0f172a" },
  orderGroupBadge: { backgroundColor: "#e0f2fe", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  orderGroupBadgeText: { color: "#0369a1", fontSize: 11, fontWeight: "700" },
  orderGroupItemList: { paddingLeft: 4 },
  orderGroupItemRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  orderGroupItemName: { fontSize: 13, color: "#334155", flex: 1 },
  orderGroupItemQty: { fontSize: 13, fontWeight: "700", color: "#0f172a" }
});
