import re

with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Imports
content = content.replace(
    'import { supabase } from "../lib/supabase.js";',
    'import { db } from "../lib/firebase.js";\nimport { collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch, getDocs, updateDoc } from "firebase/firestore";'
)

# 2. fetchInitialData
pattern = re.compile(r'const fetchInitialData = async \(\) => \{.*?\n  \}, \[\]\);', re.DOTALL)
firebase_sync_code = """
  const autoMigrate = async (collectionName, localData) => {
    try {
      const colRef = collection(db, collectionName);
      const snap = await getDocs(colRef);
      if (snap.empty && localData && localData.length > 0) {
        console.log(`Auto-migrating ${collectionName} to Firestore...`);
        const batch = writeBatch(db);
        let count = 0;
        localData.forEach(item => {
          if (item && item.id) {
            batch.set(doc(db, collectionName, String(item.id)), item);
            count++;
          }
        });
        if (count > 0) await batch.commit();
      }
    } catch (e) {
      console.error(`Migration error for ${collectionName}:`, e);
    }
  };

  useEffect(() => {
    let unsubs = [];
    const initFirebase = async () => {
      await autoMigrate("inventory", inventory);
      await autoMigrate("recipes", recipes);
      await autoMigrate("purchases", purchases);
      await autoMigrate("production", production);
      await autoMigrate("sales", sales);
      await autoMigrate("history", history);

      unsubs.push(onSnapshot(collection(db, "inventory"), (snap) => {
        if (!snap.empty) setInventory(snap.docs.map(d => d.data()));
      }));
      unsubs.push(onSnapshot(collection(db, "recipes"), (snap) => {
        if (!snap.empty) setRecipes(snap.docs.map(d => d.data()));
      }));
      unsubs.push(onSnapshot(collection(db, "purchases"), (snap) => {
        if (!snap.empty) {
          const data = snap.docs.map(d => d.data());
          data.sort((a,b) => new Date(b.date) - new Date(a.date));
          setPurchases(data);
        }
      }));
      unsubs.push(onSnapshot(collection(db, "production"), (snap) => {
        if (!snap.empty) {
          const data = snap.docs.map(d => d.data());
          data.sort((a,b) => new Date(b.date) - new Date(a.date));
          setProduction(data);
        }
      }));
      unsubs.push(onSnapshot(collection(db, "sales"), (snap) => {
        if (!snap.empty) {
          const data = snap.docs.map(d => d.data());
          data.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));
          setSales(data);
        }
      }));
      unsubs.push(onSnapshot(collection(db, "history"), (snap) => {
        if (!snap.empty) {
          const data = snap.docs.map(d => d.data());
          data.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));
          setHistory(data);
        }
      }));
      setIsLoaded(true);
    };
    initFirebase();
    return () => unsubs.forEach(u => u());
  }, []);
"""
content = pattern.sub(firebase_sync_code.strip(), content)

def replace_in_func(content, func_name, new_code):
    func_start = content.find(f"const {func_name} = ")
    if func_start == -1: return content
    # Find the (async () => { that is strictly inside this function.
    async_idx = content.find("(async () => {", func_start)
    if async_idx == -1: return content
    
    # We find the matching })();
    end_idx = content.find("})();", async_idx)
    if end_idx == -1: return content
    end_idx += 5
    
    # Ensure this block actually contains supabase
    if "supabase" in content[async_idx:end_idx]:
        return content[:async_idx] + new_code + content[end_idx:]
    return content

content = replace_in_func(content, "deductStock", """(async () => {
      try {
        await setDoc(doc(db, "inventory", ingredientId), { currentStock: newStock }, { merge: true });
      } catch (err) {
        console.error("Error updating ingredient stock:", err);
      }
    })();""")

content = replace_in_func(content, "logMovement", """(async () => {
      try {
        await setDoc(doc(db, "history", newLog.id), newLog);
      } catch (err) {
        console.error("Error logging movement to Firestore:", err);
      }
    })();""")

content = replace_in_func(content, "addPurchaseOrder", """(async () => {
      try {
        await setDoc(doc(db, "purchases", newOrder.id), newOrder);
      } catch (err) {
        console.error("Error adding purchase order to Firestore:", err);
      }
    })();""")

content = replace_in_func(content, "addDirectStock", """(async () => {
      try {
        await setDoc(doc(db, "inventory", ingredientId), { currentStock: newStock, unitCost: newUnitCost }, { merge: true });
        const purOrder = {
          id: tempId, supplier, date: timestamp, status: "Completado",
          items: [{ id: itemTempId, ingredientId, orderedQty: amount, receivedQty: amount, cost, unit }]
        };
        await setDoc(doc(db, "purchases", tempId), purOrder);
      } catch (err) {
        console.error("Error adding direct stock to Firestore:", err);
      }
    })();""")

content = replace_in_func(content, "updatePurchaseOrder", """(async () => {
      try {
        const updatedOrder = { id, status: newStatus, items: updatedItems, notes: notes !== undefined ? notes : "" };
        await setDoc(doc(db, "purchases", id), updatedOrder, { merge: true });
      } catch (e) {
        console.error("Error updating purchase order:", e);
      }
    })();""")

# deletePurchaseOrder
# Here we replace the try/catch inside deletePurchaseOrder
start_idx = content.find("const deletePurchaseOrder = async (id) => {")
if start_idx != -1:
    content = re.sub(
        r'try \{\s*// Si la orden tiene ID de la BD[\s\S]*?return true;\s*\} catch \(e\) \{',
        r'''try {
      await deleteDoc(doc(db, "purchases", id));
      return true;
    } catch (e) {''', content, count=1
    )

# deleteAllPurchaseOrders
start_idx = content.find("const deleteAllPurchaseOrders = async () => {")
if start_idx != -1:
    content = re.sub(
        r'try \{\s*await supabase\.from\("purchase_items"\)\.delete\(\)\.neq\("id", -1\);\s*await supabase\.from\("purchases"\)\.delete\(\)\.neq\("id", -1\);\s*return true;\s*\} catch \(e\) \{',
        r'''try {
      const snapshot = await getDocs(collection(db, "purchases"));
      const batch = writeBatch(db);
      snapshot.forEach(docSnap => batch.delete(docSnap.ref));
      await batch.commit();
      return true;
    } catch (e) {''', content, count=1
    )

# addProduction
content = replace_in_func(content, "addProduction", """(async () => {
      try {
        await setDoc(doc(db, "production", newProduction.id), newProduction);
      } catch (err) {
        console.error("Error saving production to Firestore:", err);
      }
    })();""")
# Wait, addProduction had TWO supabase async blocks. The first one is inside `if (needsNewProduct) {`.
# Since `replace_in_func` only replaces the FIRST one it finds, I need to call it again!
content = replace_in_func(content, "addProduction", """(async () => {
      try {
        await setDoc(doc(db, "production", newProduction.id), newProduction);
      } catch (err) {
        console.error("Error saving production to Firestore:", err);
      }
    })();""")
# Wait, the first one should be `inventory`!
# Let's just use regex for addProduction nested block.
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


# registerSale
# we just search for the first (async () => { block inside registerSale and replace up to })();
content = replace_in_func(content, "registerSale", """(async () => {
      try {
        await setDoc(doc(db, "sales", newSaleRecord.id), newSaleRecord);
      } catch (err) {
        console.error("Error al guardar venta en Firestore:", err);
      }
    })();""")

# updateSaleStatus
content = replace_in_func(content, "updateSaleStatus", """(async () => {
      try {
        await setDoc(doc(db, "sales", id), { status: "ANULADA" }, { merge: true });
      } catch (err) {
        console.error("Error updating sale status:", err);
      }
    })();""")

# deleteHistoryLog
content = replace_in_func(content, "deleteHistoryLog", """(async () => {
      try {
        await deleteDoc(doc(db, "history", id));
      } catch (err) {
        console.error("Error deleting history log:", err);
      }
    })();""")

# clearSalesHistory
# This one has two try catches. The second one is supabase.
content = re.sub(
    r'try \{\s*await supabase\.from\("sale_items"\)\.delete\(\)\.neq\("id", "00000000-0000-0000-0000-000000000000"\);\s*await supabase\.from\("sales"\)\.delete\(\)\.neq\("id", "00000000-0000-0000-0000-000000000000"\);\s*\} catch \(err\) \{',
    r'''try {
      const snapshot = await getDocs(collection(db, "sales"));
      const batch = writeBatch(db);
      snapshot.forEach(docSnap => batch.delete(docSnap.ref));
      await batch.commit();
    } catch (err) {''', content
)

# addIngredient
content = replace_in_func(content, "addIngredient", """(async () => {
      try {
        await setDoc(doc(db, "inventory", newIng.id), newIng);
      } catch (err) {
        console.error("Error adding ingredient to Firestore:", err);
      }
    })();""")

# updateIngredient
content = replace_in_func(content, "updateIngredient", """(async () => {
      try {
        await setDoc(doc(db, "inventory", id), payload, { merge: true });
      } catch (err) {
        console.error("Error updating ingredient in Firestore:", err);
      }
    })();""")

# deleteIngredient
content = replace_in_func(content, "deleteIngredient", """(async () => {
      try {
        await deleteDoc(doc(db, "inventory", id));
      } catch (err) {
        console.error("Error deleting ingredient from Firestore:", err);
      }
    })();""")

# addRecipe
content = replace_in_func(content, "addRecipe", """(async () => {
      try {
        await setDoc(doc(db, "recipes", newRec.id), newRec);
      } catch (err) {
        console.error("Error adding recipe to Firestore:", err);
      }
    })();""")

# updateRecipe
content = replace_in_func(content, "updateRecipe", """(async () => {
      try {
        await setDoc(doc(db, "recipes", id), payload, { merge: true });
      } catch (err) {
        console.error("Error updating recipe in Firestore:", err);
      }
    })();""")

# deleteRecipe
content = replace_in_func(content, "deleteRecipe", """(async () => {
      try {
        await deleteDoc(doc(db, "recipes", id));
      } catch (err) {
        console.error("Error deleting recipe from Firestore:", err);
      }
    })();""")


with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)
