import React, { createContext, useContext, useState, useEffect } from "react";
import { Alert, Platform } from "react-native";
import { convertQuantity, getFallbackPieceWeight, getFallbackPackageSize } from "../utils/unitConverter.js";
import { supabase } from "../lib/supabase.js";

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
  const [inventory, setInventory] = useState(() => {
    try {
      const saved = localStorage.getItem("sucre_inventory");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return DEFAULT_INVENTORY;
  });

  const [recipes, setRecipes] = useState(() => {
    try {
      const saved = localStorage.getItem("sucre_recipes");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return DEFAULT_RECIPES;
  });

  const [purchases, setPurchases] = useState(() => {
    try {
      const saved = localStorage.getItem("sucre_purchases");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [production, setProduction] = useState(() => {
    try {
      const saved = localStorage.getItem("sucre_production");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [sales, setSales] = useState(() => {
    try {
      const savedHistory = localStorage.getItem("sucre_sale_sales_history");
      if (savedHistory) return JSON.parse(savedHistory);
      const saved = localStorage.getItem("sucre_sales");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [history, setHistory] = useState(() => {
    try {
      const saved = localStorage.getItem("sucre_history");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [isLoaded, setIsLoaded] = useState(false);

  // Sync state to localStorage
  useEffect(() => {
    try { localStorage.setItem("sucre_inventory", JSON.stringify(inventory)); } catch (e) {}
  }, [inventory]);

  useEffect(() => {
    try { localStorage.setItem("sucre_recipes", JSON.stringify(recipes)); } catch (e) {}
  }, [recipes]);

  useEffect(() => {
    try { localStorage.setItem("sucre_purchases", JSON.stringify(purchases)); } catch (e) {}
  }, [purchases]);

  useEffect(() => {
    try { localStorage.setItem("sucre_production", JSON.stringify(production)); } catch (e) {}
  }, [production]);

  useEffect(() => {
    try {
      localStorage.setItem("sucre_sales", JSON.stringify(sales));
      localStorage.setItem("sucre_sale_sales_history", JSON.stringify(sales));
    } catch (e) {}
  }, [sales]);

  useEffect(() => {
    try { localStorage.setItem("sucre_history", JSON.stringify(history)); } catch (e) {}
  }, [history]);

  const fetchInitialData = async () => {
    try {
      const [
        { data: ingredientsData },
        { data: recipesData },
        { data: recipeIngredientsData },
        { data: purchasesData },
        { data: purchaseItemsData },
        { data: productionsData },
        { data: salesData },
        { data: saleItemsData },
        { data: historyData },
      ] = await Promise.all([
        supabase.from("ingredients").select("*").eq("status", "active"),
        supabase.from("recipes").select("*"),
        supabase.from("recipe_ingredients").select("*"),
        supabase.from("purchases").select("*").order("date", { ascending: false }),
        supabase.from("purchase_items").select("*"),
        supabase.from("productions").select("*"),
        supabase.from("sales").select("*").order("timestamp", { ascending: false }),
        supabase.from("sale_items").select("*"),
        supabase
          .from("history")
          .select("*")
          .order("timestamp", { ascending: false }),
      ]);

      if (ingredientsData) {
        setInventory(
          ingredientsData.map((ing) => ({
            id: ing.id,
            name: ing.name,
            category: ing.category,
            currentStock: Number(ing.current_stock),
            unit: ing.unit,
            minStock: Number(ing.min_stock),
            unitCost: Number(ing.unit_cost),
            density: ing.density ? Number(ing.density) : undefined,
            pieceWeight: ing.piece_weight ? Number(ing.piece_weight) : undefined,
            purchasePackageSize: ing.purchase_package_size ? Number(ing.purchase_package_size) : undefined,
            status: ing.status,
          })),
        );
      }

      if (recipesData && recipeIngredientsData) {
        const recipesWithIngredients = recipesData.map((recipe) => ({
          id: recipe.id,
          name: recipe.name,
          category: recipe.category,
          yields: Number(recipe.yields),
          yieldUnit: recipe.yield_unit,
          ingredients: recipeIngredientsData
            .filter((ri) => ri.recipe_id === recipe.id)
            .map((ri) => ({
              id: ri.id,
              ingredientId: ri.ingredient_id,
              amount: Number(ri.amount),
              unit: ri.unit,
            })),
        }));
        setRecipes(recipesWithIngredients);
      }

      if (purchasesData) {
        const fullPurchases = purchasesData.map(p => ({
          id: p.id,
          supplier: p.supplier,
          date: p.date,
          status: p.status,
          notes: p.notes || p.incident_note || "",
          items: (purchaseItemsData || []).filter(pi => pi.purchase_id === p.id).map(pi => {
            const ing = ingredientsData?.find(i => i.id === pi.ingredient_id);
            return {
              id: pi.id,
              ingredientId: pi.ingredient_id,
              name: ing ? ing.name : "Insumo Eliminado",
              orderedQty: Number(pi.ordered_qty),
              receivedQty: Number(pi.received_qty),
              cost: Number(pi.cost),
              unit: pi.unit,
            };
          })
        }));
        setPurchases(fullPurchases);
      }
      if (productionsData) setProduction(productionsData);
      if (salesData && salesData.length > 0) {
        setSales((prev) => {
          const supabaseSales = salesData.map((s) => {
            const matchedItems = (saleItemsData || [])
              .filter((si) => si.sale_id === s.id)
              .map((si) => {
                const r = recipesData?.find((rec) => rec.id === si.recipe_id);
                const rName = si.recipe_name || (r ? r.name : "Plato");
                return {
                  id: si.id,
                  recipeId: si.recipe_id,
                  name: rName,
                  recipeName: rName,
                  quantity: Number(si.quantity),
                };
              });

            const localExisting = prev.find((p) => p.id === s.id);

            return {
              id: s.id,
              timestamp: s.timestamp,
              user: s.user_name || "Mesero / Cajero",
              status: s.status || "PROCESADA",
              items:
                localExisting && localExisting.items && localExisting.items.length > 0
                  ? localExisting.items
                  : matchedItems,
              dishes:
                localExisting && localExisting.dishes && localExisting.dishes.length > 0
                  ? localExisting.dishes
                  : matchedItems,
              deductedIngredients:
                localExisting && localExisting.deductedIngredients
                  ? localExisting.deductedIngredients
                  : [],
            };
          });

          const supabaseIds = new Set(salesData.map((s) => s.id));
          const localOnlySales = prev.filter((p) => !supabaseIds.has(p.id));

          return [...localOnlySales, ...supabaseSales];
        });
      }

      if (historyData) {
        setHistory(
          historyData.map((h) => ({
            id: h.id,
            timestamp: h.timestamp,
            action: h.action,
            ingredientId: h.ingredient_id,
            ingredientName: h.ingredient_name,
            change: Number(h.change),
            newStock: Number(h.new_stock),
            unit: h.unit,
            user: h.user_name,
            details: h.details,
          })),
        );
      }

      setIsLoaded(true);
    } catch (err) {
      console.error("Error fetching initial data from Supabase:", err);
      setIsLoaded(true);
    }
  };

  useEffect(() => {
    fetchInitialData();

    // Suscripciones en tiempo real
    const channel = supabase
      .channel("schema-db-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ingredients" },
        fetchInitialData,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "recipes" },
        fetchInitialData,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "recipe_ingredients" },
        fetchInitialData,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "purchases" },
        fetchInitialData,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "productions" },
        fetchInitialData,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sales" },
        fetchInitialData,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "history" },
        fetchInitialData,
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const logMovement = (
    user,
    action,
    item,
    qty,
    oldStock,
    newStock,
    unit = "",
    details = "",
    ingredientId = null,
  ) => {
    const newLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      user: user || "Chef / Usuario",
      action,
      ingredientName: item,
      change: Number(qty),
      unit: unit || "u",
      newStock: Number(newStock),
      details,
    };

    setHistory((prev) => [newLog, ...prev]);

    // Async push to Supabase
    (async () => {
      try {
        await supabase.from("history").insert({
          timestamp: newLog.timestamp,
          action: newLog.action,
          ingredient_id: ingredientId,
          ingredient_name: newLog.ingredientName,
          change: newLog.change,
          new_stock: newLog.newStock,
          unit: newLog.unit,
          user_name: newLog.user,
          details: newLog.details,
        });
      } catch (err) {
        console.error("Error logging movement to Supabase:", err);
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
    allowNegative = false,
  ) => {
    const targetIngredient = inventory.find((ing) => ing.id === ingredientId);

    if (!targetIngredient) {
      return {
        blocked: true,
        reason: "INGREDIENT_NOT_FOUND",
        message: `El ingrediente no fue encontrado.`,
      };
    }

    const reqAmount = parseFloat(String(amount || "").replace(',', '.'));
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
        },
      );
    } catch (err) {
      requiredInStockUnit = reqAmount;
    }

    const currentStock = Number(targetIngredient.currentStock);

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
          },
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
          },
        );
      } catch (e) {
        totalToBuyInRequestedUnit = totalToBuyInStockUnit;
      }

      const estimatedCost =
        totalToBuyInStockUnit * (targetIngredient.unitCost || 0);

      const cleanQty = (n) => Math.abs(n - Math.round(n)) < 0.01 ? Math.round(n) : Number(n.toFixed(2));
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

    setInventory((prev) =>
      prev.map((ing) =>
        ing.id === ingredientId ? { ...ing, currentStock: newStock } : ing,
      ),
    );

    logMovement(
      user,
      action,
      targetIngredient.name,
      -reqAmount,
      currentStock,
      newStock,
      unit,
      `Deducción de ${reqAmount} ${unit}`,
      ingredientId,
    );

    // Async DB update
    (async () => {
      try {
        await supabase
          .from("ingredients")
          .update({ current_stock: newStock })
          .eq("id", ingredientId);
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

  const addPurchaseOrder = (order) => {
    const tempId = order.id || `PO-${Date.now()}`;
    const newOrder = {
      id: tempId,
      supplier: order.supplier || "Varios",
      date: order.date || new Date().toISOString(),
      status: order.status || "Pendiente",
      notes: order.notes || "",
      items: (order.items || []).map((i) => ({
        ...i,
        receivedQty: i.receivedQty || 0,
        cost: i.cost || 0,
        id: i.id || Math.random().toString(),
      })),
    };
    setPurchases((prev) => [newOrder, ...prev]);

    (async () => {
      try {
        const { data: pur, error: purErr } = await supabase
          .from("purchases")
          .insert({
            supplier: newOrder.supplier,
            date: newOrder.date,
            status: newOrder.status,
          })
          .select()
          .single();

        if (purErr) {
          console.error("Error al insertar orden de compra en Supabase:", purErr);
          return;
        }

        if (pur) {
          const insertedItems = [];
          for (const item of newOrder.items) {
            const { data: pi, error: itemErr } = await supabase
              .from("purchase_items")
              .insert({
                purchase_id: pur.id,
                ingredient_id: item.ingredientId,
                ordered_qty: item.orderedQty,
                received_qty: item.receivedQty || 0,
                cost: item.cost || 0,
                unit: item.unit,
              })
              .select()
              .single();

            if (itemErr) {
              console.error("Error al insertar item de compra en Supabase:", itemErr);
            }
            insertedItems.push({
              ...item,
              id: pi ? pi.id : item.id,
            });
          }

          // Actualizar estado local con ID real de Supabase inmediatamente
          setPurchases((prev) =>
            prev.map((p) =>
              p.id === tempId ? { ...p, id: pur.id, items: insertedItems } : p
            )
          );
        }
      } catch (err) {
        console.error("Error inesperado al agregar orden de compra:", err);
      }
    })();
  };

  const updatePurchaseOrder = (id, newStatus, updatedItems, notes) => {
    setPurchases((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: newStatus, items: updatedItems, notes: notes !== undefined ? notes : p.notes } : p))
    );
    (async () => {
      try {
        const updatePayload = { status: newStatus };
        const { error: purUpdateErr } = await supabase.from("purchases").update(updatePayload).eq("id", id);
        if (purUpdateErr) {
          console.error("Error actualizando orden de compra en Supabase:", purUpdateErr);
        }

        for (const item of updatedItems) {
          if (item.id && !String(item.id).includes('.')) {
            const { error: itemUpdateErr } = await supabase
              .from("purchase_items")
              .update({ received_qty: item.receivedQty })
              .eq("id", item.id);
            if (itemUpdateErr) {
              console.error("Error actualizando item de compra en Supabase:", itemUpdateErr);
            }
          }
        }
      } catch (e) {
        console.error("Error actualizando orden de compra:", e);
      }
    })();
  };

  const deletePurchaseOrder = async (id) => {
    let previousPurchases;
    setPurchases((prev) => {
      previousPurchases = prev;
      return prev.filter((p) => p.id !== id);
    });

    try {
      // Si la orden tiene ID de la BD (es un UUID o string que no empieza por PO- local), eliminamos en Supabase
      if (id && !String(id).startsWith("PO-")) {
        // 1. Eliminar ítems asociados en purchase_items
        const { error: itemsErr } = await supabase
          .from("purchase_items")
          .delete()
          .eq("purchase_id", id);

        if (itemsErr) {
          console.error("Error real de Supabase al eliminar purchase_items:", itemsErr);
          throw new Error(`Fallo al eliminar ítems asociados: ${itemsErr.message || JSON.stringify(itemsErr)}`);
        }

        // 2. Eliminar la orden principal de la tabla purchases
        const { error: purErr } = await supabase
          .from("purchases")
          .delete()
          .eq("id", id);

        if (purErr) {
          console.error("Error real de Supabase al eliminar la orden de compra:", purErr);
          throw new Error(`Fallo al eliminar la orden: ${purErr.message || JSON.stringify(purErr)}`);
        }
      }

      return true;
    } catch (e) {
      console.error("Error en deletePurchaseOrder:", e);
      // Revertir el estado local si la eliminación en Supabase falló
      if (previousPurchases) {
        setPurchases(previousPurchases);
      }
      return false;
    }
  };

  const deleteAllPurchaseOrders = async () => {
    let previousPurchases;
    setPurchases((prev) => {
      previousPurchases = prev;
      return [];
    });

    try {
      // Find IDs that exist in DB
      const dbPurchaseIds = previousPurchases.filter(p => p.id && !String(p.id).startsWith("PO-")).map(p => p.id);

      if (dbPurchaseIds.length > 0) {
        // Delete items
        const { error: itemsErr } = await supabase
          .from("purchase_items")
          .delete()
          .in("purchase_id", dbPurchaseIds);
          
        if (itemsErr) {
          throw new Error(`Fallo al vaciar ítems: ${itemsErr.message || JSON.stringify(itemsErr)}`);
        }

        // Delete orders
        const { error: purErr } = await supabase
          .from("purchases")
          .delete()
          .in("id", dbPurchaseIds);
          
        if (purErr) {
          throw new Error(`Fallo al vaciar pedidos: ${purErr.message || JSON.stringify(purErr)}`);
        }
      }

      return true;
    } catch (e) {
      console.error("Error en deleteAllPurchaseOrders:", e);
      if (previousPurchases) {
        setPurchases(previousPurchases);
      }
      return false;
    }
  };

  const addPurchase = (purchaseData, user = "Chef / Usuario") => {
    const { ingredientId, amount, unit, totalCost, supplier } = purchaseData;
    const reqAmount = parseFloat(String(amount || "").replace(',', '.'));
    if (isNaN(reqAmount) || reqAmount <= 0) {
      throw new Error(`Cantidad de compra inválida: ${amount}`);
    }
    
    const targetIngredient = inventory.find((ing) => ing.id === ingredientId);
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
          pieceWeight: targetIngredient.pieceWeight || getFallbackPieceWeight(targetIngredient.name),
          purchasePackageSize: effectivePkgSize,
          ingredientName: targetIngredient.name,
        },
      );
    }
    const oldStock = Number(targetIngredient.currentStock);
    const newStock = Number((oldStock + addedAmountInStockUnit).toFixed(4));

    const previousTotalValue = oldStock * (targetIngredient.unitCost || 0);
    const purchaseCost = Number(totalCost) || 0;
    const newTotalCost = previousTotalValue + purchaseCost;
    const newUnitCost =
      newStock > 0 ? newTotalCost / newStock : targetIngredient.unitCost;

    setInventory((prev) =>
      prev.map((ing) =>
        ing.id === ingredientId
          ? {
              ...ing,
              currentStock: newStock,
              unitCost: Number(newUnitCost.toFixed(4)),
            }
          : ing,
      ),
    );

    const timestamp = new Date().toISOString();
    logMovement(
      user,
      "COMPRA",
      targetIngredient.name,
      amount,
      oldStock,
      newStock,
      unit,
      `Ingreso por compra de ${supplier}`,
      ingredientId,
    );

    (async () => {
      try {
        await supabase
          .from("ingredients")
          .update({ current_stock: newStock, unit_cost: newUnitCost })
          .eq("id", ingredientId);

        const { data: pur } = await supabase
          .from("purchases")
          .insert({ supplier, date: timestamp, status: "Completado" })
          .select()
          .single();
        if (pur) {
          await supabase.from("purchase_items").insert({
            purchase_id: pur.id,
            ingredient_id: ingredientId,
            ordered_qty: amount,
            received_qty: amount,
            cost: purchaseCost,
            unit: unit,
          });
        }
      } catch (err) {
        console.error("Error adding purchase to Supabase:", err);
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

    for (const item of (recipe.ingredients || [])) {
      const ing = inventory.find((i) => i.id === item.ingredientId);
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
          },
        );
      } catch (e) {
        requiredInStockUnit = totalRequiredAmount;
      }

      if (ing.currentStock < requiredInStockUnit) {
        const missingInStock = requiredInStockUnit - ing.currentStock;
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
            },
          );
        } catch (e) {
          missingInReqUnit = missingInStock;
        }

        const cleanQty = (n) => Math.abs(n - Math.round(n)) < 0.01 ? Math.round(n) : Number(n.toFixed(2));
        missingIngredients.push({
          ingredientId: ing.id,
          ingredientName: ing.name,
          currentStockUnit: ing.unit,
          missingAmount: cleanQty(missingInReqUnit),
          estimatedCost: Number(
            (missingInStock * (ing.unitCost || 0)).toFixed(2),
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
      const ing = inventory.find((i) => i.id === plan.ingredientId);
      if (ing) {
        let reqInStockUnit = plan.amountToDeduct;
        try {
          reqInStockUnit = convertQuantity(plan.amountToDeduct, plan.unit, ing.unit, { density: ing.density });
        } catch (e) {}
        totalCostOfRawMaterials += reqInStockUnit * (ing.unitCost || 0);
      }
      deductStock(
        plan.ingredientId,
        plan.amountToDeduct,
        plan.unit,
        user,
        `PRODUCCIÓN (${recipe.name})`,
      );
    });

    // Registrar producto transformado en el Inventario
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
      const newUnitCost = newStock > 0 ? Number((newTotalValue / newStock).toFixed(4)) : targetProd.unitCost;

      setInventory((prev) =>
        prev.map((ing) =>
          ing.id === targetProd.id
            ? { ...ing, currentStock: newStock, unitCost: newUnitCost }
            : ing
        )
      );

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

      (async () => {
        try {
          await supabase
            .from("ingredients")
            .update({ current_stock: newStock, unit_cost: newUnitCost })
            .eq("id", targetProd.id);
        } catch (err) {
          console.error("Error updating production product in Supabase:", err);
        }
      })();
    } else {
      // Crear el plato / producto transformado en Inventario si no existía
      const unitCost = totalUnitsProduced > 0 ? Number((totalCostOfRawMaterials / totalUnitsProduced).toFixed(4)) : 0;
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

      setInventory((prev) => [newProd, ...prev]);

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

      (async () => {
        try {
          await supabase.from("ingredients").insert({
            id: newProd.id,
            name: newProd.name,
            category: newProd.category,
            current_stock: newProd.currentStock,
            unit: newProd.unit,
            min_stock: 0,
            unit_cost: newProd.unitCost,
            status: "active",
          });
        } catch (err) {
          console.error("Error creating production product in Supabase:", err);
        }
      })();
    }

    (async () => {
      try {
        await supabase.from("productions").insert({
          timestamp: new Date().toISOString(),
          recipe_id: recipeId,
          recipe_name: recipe.name,
          batches: numBatches,
          total_units_produced: recipe.yields * numBatches,
          yield_unit: recipe.yieldUnit,
          user_name: user,
        });
      } catch (err) {
        console.error("Error adding production to Supabase:", err);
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
        const invItem = inventory.find((i) => i.id === ing.ingredientId);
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
            },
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

    if (Object.keys(allRequired).length === 0) {
      // Proceed with sale even if no ingredient mapping succeeded
    }

    const missingIngredients = [];
    const deductionsPlan = [];

    for (const key in allRequired) {
      const req = allRequired[key];
      const invItem = inventory.find((i) => i.id === req.ingredientId);
      if (!invItem) continue;

      if (invItem.currentStock < req.totalRequiredAmount) {
        missingIngredients.push({
          ingredientId: invItem.id,
          ingredientName: invItem.name,
          currentStockUnit: invItem.unit,
          missingAmount: req.totalRequiredAmount - invItem.currentStock,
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
        true,
      );
    });

    const deductedIngredients = deductionsPlan.map((plan) => {
      const invItem = inventory.find((i) => i.id === plan.ingredientId);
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
          (r.name && item.name && r.name.toLowerCase().trim() === item.name.toLowerCase().trim())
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
      items: formattedSoldItems,
      dishes: formattedSoldItems,
      deductedIngredients,
      status: "PROCESADA",
    };

    setSales((prev) => {
      const updated = [newSaleRecord, ...prev];
      try {
        localStorage.setItem("sucre_sale_sales_history", JSON.stringify(updated));
        localStorage.setItem("sucre_sales", JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    (async () => {
      try {
        let sale = null;
        let saleErr = null;

        // Attempt 1: Full payload with timestamp, user_name, status
        const res1 = await supabase
          .from("sales")
          .insert({ timestamp: newSaleRecord.timestamp, user_name: user, status: "PROCESADA" })
          .select()
          .single();

        sale = res1.data;
        saleErr = res1.error;

        // Fallback 1: Try without status
        if (saleErr) {
          const res2 = await supabase
            .from("sales")
            .insert({ timestamp: newSaleRecord.timestamp, user_name: user })
            .select()
            .single();
          sale = res2.data;
          saleErr = res2.error;
        }

        // Fallback 2: Try with timestamp only
        if (saleErr) {
          const res3 = await supabase
            .from("sales")
            .insert({ timestamp: newSaleRecord.timestamp })
            .select()
            .single();
          sale = res3.data;
          saleErr = res3.error;
        }

        if (saleErr) {
          console.error("Error al guardar venta en Supabase:", saleErr);
        } else if (sale) {
          const isUuid = (val) =>
            typeof val === "string" &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

          for (const item of formattedSoldItems) {
            const recipeIdToUse = isUuid(item.recipeId) ? item.recipeId : null;
            const itemName = item.name || item.recipeName || "Plato";

            const itemRes1 = await supabase.from("sale_items").insert({
              sale_id: sale.id,
              recipe_id: recipeIdToUse,
              recipe_name: itemName,
              quantity: item.quantity,
            });

            if (itemRes1.error) {
              // Fallback without recipe_name
              const itemRes2 = await supabase.from("sale_items").insert({
                sale_id: sale.id,
                recipe_id: recipeIdToUse,
                quantity: item.quantity,
              });
              if (itemRes2.error) {
                console.error("Error al guardar ítem de venta en Supabase:", itemRes2.error);
              }
            }
          }
        }
      } catch (err) {
        console.error("Error al guardar venta en Supabase:", err);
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
          (r.name && item.name && r.name.toLowerCase() === item.name.toLowerCase()) ||
          (r.name && item.recipe_name && r.name.toLowerCase() === item.recipe_name.toLowerCase())
      );
      if (!recipe || !recipe.ingredients) continue;

      for (const ing of recipe.ingredients) {
        const invItem = inventory.find((i) => i.id === ing.ingredientId);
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
      return { success: false, message: "Esta venta ya fue anulada previamente." };
    }

    const itemsToRevert = getDeductedIngredientsForSale(saleToCancel);

    itemsToRevert.forEach((item) => {
      if (item.ingredientId && item.deductedAmount > 0) {
        const invItem = inventory.find((i) => i.id === item.ingredientId);
        if (invItem) {
          const newStock = Number((invItem.currentStock + item.deductedAmount).toFixed(2));
          setInventory((prev) =>
            prev.map((i) =>
              i.id === item.ingredientId ? { ...i, currentStock: newStock } : i
            )
          );
          logMovement(
            item.ingredientId,
            invItem.name,
            item.deductedAmount,
            newStock,
            item.unit,
            user,
            `ANULACION VENTA (${saleId})`,
            "reversion"
          );
        }
      }
    });

    setSales((prev) =>
      prev.map((s) => (s.id === saleId ? { ...s, status: "ANULADA" } : s))
    );

    (async () => {
      try {
        await supabase
          .from("sales")
          .update({ status: "ANULADA" })
          .eq("id", saleId);
      } catch (err) {
        console.error("Error updating sale status in Supabase:", err);
      }
    })();

    return {
      success: true,
      message: `Venta ${saleId} anulada exitosamente y stock devuelto al inventario.`,
    };
  };

  const addIngredient = (ingredientData) => {
    const resolvedPieceWeight = ingredientData.pieceWeight || getFallbackPieceWeight(ingredientData.name);
    const resolvedPkgSize = ingredientData.purchasePackageSize || getFallbackPackageSize(ingredientData.name);

    const newIng = {
      id: `ing_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: ingredientData.name,
      category: ingredientData.category || "General",
      currentStock: Number(ingredientData.currentStock || 0),
      unit: ingredientData.unit || "kg",
      minStock: Number(ingredientData.minStock || 0),
      unitCost: Number(ingredientData.unitCost || 0),
      supplier: ingredientData.supplier || "",
      density: ingredientData.density,
      pieceWeight: resolvedPieceWeight,
      purchasePackageSize: resolvedPkgSize,
      status: "active",
    };
    setInventory((prev) => [newIng, ...prev]);

    (async () => {
      try {
        await supabase.from("ingredients").insert({
          name: ingredientData.name,
          category: ingredientData.category || "General",
          current_stock: ingredientData.currentStock || 0,
          unit: ingredientData.unit || "kg",
          min_stock: ingredientData.minStock || 0,
          unit_cost: ingredientData.unitCost || 0,
          density: ingredientData.density,
          piece_weight: resolvedPieceWeight || null,
          purchase_package_size: resolvedPkgSize || null,
          status: "active",
        });
      } catch (err) {
        console.error("Error adding ingredient:", err);
      }
    })();
  };

  const updateIngredient = (id, updates) => {
    setInventory((prev) =>
      prev.map((ing) => (ing.id === id ? { ...ing, ...updates } : ing))
    );

    (async () => {
      try {
        const payload = {};
        if (updates.name) payload.name = updates.name;
        if (updates.category) payload.category = updates.category;
        if (updates.unit) payload.unit = updates.unit;
        if (updates.currentStock !== undefined) payload.current_stock = updates.currentStock;
        if (updates.minStock !== undefined) payload.min_stock = updates.minStock;
        if (updates.unitCost !== undefined) payload.unit_cost = updates.unitCost;
        if (updates.density !== undefined) payload.density = updates.density;
        if (updates.pieceWeight !== undefined) payload.piece_weight = updates.pieceWeight || null;
        if (updates.purchasePackageSize !== undefined) payload.purchase_package_size = updates.purchasePackageSize || null;

        await supabase.from("ingredients").update(payload).eq("id", id);
      } catch (err) {
        console.error("Error updating ingredient:", err);
      }
    })();
  };

  const deleteIngredient = (id) => {
    setInventory((prev) => prev.filter((ing) => ing.id !== id));

    (async () => {
      try {
        await supabase
          .from("ingredients")
          .update({ status: "deleted" })
          .eq("id", id);
      } catch (err) {
        console.error("Error deleting ingredient:", err);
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
    setRecipes((prev) => [newRec, ...prev]);

    (async () => {
      try {
        const { data: rec } = await supabase
          .from("recipes")
          .insert({
            name: recipeData.name,
            category: recipeData.category || "General",
            yields: recipeData.yields || 1,
            yield_unit: recipeData.yieldUnit || "u",
          })
          .select()
          .single();

        if (rec && recipeData.ingredients) {
          for (const ing of recipeData.ingredients) {
            await supabase.from("recipe_ingredients").insert({
              recipe_id: rec.id,
              ingredient_id: ing.ingredientId,
              amount: ing.amount,
              unit: ing.unit,
            });
          }
        }
      } catch (err) {
        console.error("Error adding recipe:", err);
      }
    })();
  };

  const updateRecipe = (id, recipeData) => {
    setRecipes((prev) =>
      prev.map((rec) =>
        rec.id === id
          ? {
              ...rec,
              name: recipeData.name !== undefined ? recipeData.name : rec.name,
              category: recipeData.category !== undefined ? recipeData.category : rec.category,
              yields: recipeData.yields !== undefined ? Number(recipeData.yields) : rec.yields,
              yieldUnit: recipeData.yieldUnit !== undefined ? recipeData.yieldUnit : rec.yieldUnit,
              ingredients: recipeData.ingredients !== undefined ? recipeData.ingredients : rec.ingredients,
            }
          : rec
      )
    );

    (async () => {
      try {
        const payload = {};
        if (recipeData.name !== undefined) payload.name = recipeData.name;
        if (recipeData.category !== undefined) payload.category = recipeData.category;
        if (recipeData.yields !== undefined) payload.yields = recipeData.yields;
        if (recipeData.yieldUnit !== undefined) payload.yield_unit = recipeData.yieldUnit;

        if (Object.keys(payload).length > 0) {
          await supabase.from("recipes").update(payload).eq("id", id);
        }

        if (recipeData.ingredients) {
          await supabase.from("recipe_ingredients").delete().eq("recipe_id", id);
          for (const ing of recipeData.ingredients) {
            await supabase.from("recipe_ingredients").insert({
              recipe_id: id,
              ingredient_id: ing.ingredientId,
              amount: ing.amount,
              unit: ing.unit,
            });
          }
        }
      } catch (err) {
        console.error("Error updating recipe:", err);
      }
    })();
  };

  const deleteRecipe = (id) => {
    setRecipes((prev) => prev.filter((r) => r.id !== id));

    (async () => {
      try {
        await supabase.from("recipes").delete().eq("id", id);
      } catch (err) {
        console.error("Error deleting recipe:", err);
      }
    })();
  };

  const deleteHistoryLog = (id) => {
    setHistory((prev) => prev.filter((h) => h.id !== id));

    (async () => {
      try {
        await supabase.from("history").delete().eq("id", id);
      } catch (err) {
        console.error("Error deleting history log:", err);
      }
    })();
  };

  const clearSalesHistory = async () => {
    setSales([]);
    try {
      localStorage.removeItem("sucre_sales");
      localStorage.removeItem("sucre_sale_sales_history");
    } catch (e) {}
    try {
      await supabase.from("sale_items").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      await supabase.from("sales").delete().neq("id", "00000000-0000-0000-0000-000000000000");
    } catch (err) {
      console.error("Error clearing sales history in Supabase:", err);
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
        deductStock,
        addPurchase,
        addPurchaseOrder,
        updatePurchaseOrder,
        deletePurchaseOrder,
        deleteAllPurchaseOrders,
        addProduction,
        addSale,
        cancelSale,
        getDeductedIngredientsForSale,
        clearSalesHistory,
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
      "useInventory debe ser usado dentro de un InventoryProvider",
    );
  return context;
};
