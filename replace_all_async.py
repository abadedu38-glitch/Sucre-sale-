import re

with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# For addDirectStock
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*await supabase\s*\.from\("ingredients"\)[\s\S]*?\}\)\(\);',
    r'''(async () => {
      try {
        await setDoc(doc(db, "inventory", ingredientId), { currentStock: newStock, unitCost: newUnitCost }, { merge: true });
        const purOrder = {
          id: tempId,
          supplier,
          date: timestamp,
          status: "Completado",
          items: [{
            id: itemTempId,
            ingredientId: ingredientId,
            orderedQty: amount,
            receivedQty: amount,
            cost: cost,
            unit: unit
          }]
        };
        await setDoc(doc(db, "purchases", tempId), purOrder);
      } catch (err) {
        console.error("Error", err);
      }
    })();''',
    content
)

# For nested addProduction (ingredients insert)
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*await supabase\.from\("ingredients"\)\.insert\(\{[\s\S]*?\}\)\(\);',
    r'''(async () => {
        try {
          await setDoc(doc(db, "inventory", newProd.id), newProd);
        } catch (err) {
          console.error("Error creating production product in Firestore:", err);
        }
      })();''',
    content
)

# For registerSale (the huge one)
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*let sale = null;[\s\S]*?\}\)\(\);',
    r'''(async () => {
      try {
        await setDoc(doc(db, "sales", newSaleRecord.id), newSaleRecord);
      } catch (err) {
        console.error("Error al guardar venta en Firestore:", err);
      }
    })();''',
    content
)

# For updateSaleStatus
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*await supabase\s*\.from\("sales"\)[\s\S]*?\}\)\(\);',
    r'''(async () => {
      try {
        await setDoc(doc(db, "sales", id), { status: "ANULADA" }, { merge: true });
      } catch (err) {
        console.error("Error updating sale status:", err);
      }
    })();''',
    content
)

# For deleteHistory
content = re.sub(
    r'\(async \(\) => \{\s*try \{\s*await supabase\.from\("history"\)\.delete\(\)\.eq\("id", id\);[\s\S]*?\}\)\(\);',
    r'''(async () => {
      try {
        await deleteDoc(doc(db, "history", id));
      } catch (err) {
        console.error("Error deleting history log:", err);
      }
    })();''',
    content
)


# Re-check anything else with supabase
# Wait, are there any other async blocks?
with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)

