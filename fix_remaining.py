import re

with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# deletePurchaseOrder
content = re.sub(
    r'const \{ error: itemsErr \} = await supabase\s*\.from\("purchase_items"\)\s*\.delete\(\)\s*\.eq\("purchase_id", id\);[\s\S]*?if \(purErr\) \{\s*console\.error\("Error real de Supabase al eliminar la orden de compra:", purErr\);\s*throw new Error\(`Fallo al eliminar la orden: \$\{purErr.message \|\| JSON.stringify\(purErr\)\}`\);\s*\}',
    r'await deleteDoc(doc(db, "purchases", id));', content
)

# updatePurchaseOrderStatus - there is an async block inside a condition for "Completado"
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*await supabase\s*\.from\("ingredients"\)\s*\.update\(\{ current_stock: newStock, unit_cost: newUnitCost \}\)[\s\S]*?\}\)\(\);',
    r'''(async () => {
      try {
        await setDoc(doc(db, "inventory", ingredientId), { currentStock: newStock, unitCost: newUnitCost }, { merge: true });
        const tempId = `PO-${Date.now()}`;
        const purOrder = {
          id: tempId, supplier, date: timestamp, status: "Completado",
          items: [{ id: Math.random().toString(), ingredientId, orderedQty: amount, receivedQty: amount, cost, unit }]
        };
        await setDoc(doc(db, "purchases", tempId), purOrder);
      } catch (err) {
        console.error("Error saving complete purchase order:", err);
      }
    })();''', content
)

# addProduction nested
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*await supabase\.from\("productions"\)\.insert\(\{[\s\S]*?\}\)\(\);',
    r'''(async () => {
      try {
        await setDoc(doc(db, "production", newProduction.id), newProduction);
      } catch (err) {
        console.error("Error saving production to Firestore:", err);
      }
    })();''', content
)

# registerSale nested
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*let sale = null;[\s\S]*?\}\)\(\);',
    r'''(async () => {
      try {
        await setDoc(doc(db, "sales", newSaleRecord.id), newSaleRecord);
      } catch (err) {
        console.error("Error al guardar venta en Firestore:", err);
      }
    })();''', content
)

# updateSaleStatus
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*await supabase\s*\.from\("sales"\)\s*\.update\(\{ status: "ANULADA" \}\)[\s\S]*?\}\)\(\);',
    r'''(async () => {
      try {
        await setDoc(doc(db, "sales", id), { status: "ANULADA" }, { merge: true });
      } catch (err) {
        console.error("Error updating sale status:", err);
      }
    })();''', content
)

with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)
