import re

with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

def replace_async_block(content, start_marker, end_marker, new_code):
    start = content.find(start_marker)
    if start == -1: return content
    # find the enclosing async block
    async_idx = content.rfind("(async () => {", 0, start)
    if async_idx == -1: return content
    end_idx = content.find("})();", start)
    if end_idx == -1: return content
    end_idx += 5
    return content[:async_idx] + new_code + content[end_idx:]

# deductStock DB update
content = replace_async_block(content, 'await supabase\n          .from("ingredients")\n          .update({ current_stock: newStock })', "})();", """(async () => {
      try {
        await setDoc(doc(db, "inventory", ingredientId), { currentStock: newStock }, { merge: true });
      } catch (err) {
        console.error("Error updating ingredient stock:", err);
      }
    })();""")

# addDirectStock (which has two await supabases inside)
# Find the start of addDirectStock
add_dir_start = content.find("const addDirectStock = (")
if add_dir_start != -1:
    async_idx = content.find("(async () => {", add_dir_start)
    if async_idx != -1:
        end_idx = content.find("})();", async_idx)
        if end_idx != -1:
            end_idx += 5
            new_code = """(async () => {
      try {
        await setDoc(doc(db, "inventory", ingredientId), { currentStock: newStock, unitCost: newUnitCost }, { merge: true });
        
        // Save the purchase order to Firestore
        const purOrder = {
          id: tempId,
          supplier,
          date: timestamp,
          status: "Completado",
          items: [
            {
              id: itemTempId,
              ingredientId: ingredientId,
              orderedQty: amount,
              receivedQty: amount,
              cost: cost,
              unit: unit
            }
          ]
        };
        await setDoc(doc(db, "purchases", tempId), purOrder);
      } catch (err) {
        console.error("Error adding direct stock:", err);
      }
    })();"""
            content = content[:async_idx] + new_code + content[end_idx:]


# addProduction: there is a nested async inside `if (needsNewProduct) {` and another main one.
# Wait, I previously replaced `addProduction` using `const addProduction =`. Did it not replace both?
# Ah, `addProduction` had two `(async () => {` blocks!
# Let's fix addProduction by rewriting it completely up to its end.
# It's easier to just find the remaining supabase in addProduction and replace the block
add_prod_start = content.find("const addProduction = (")
if add_prod_start != -1:
    # First async block (creating new product)
    async1 = content.find("(async () => {", add_prod_start)
    if async1 != -1 and content.find("await supabase.from(\"ingredients\").insert", async1, async1+300) != -1:
        end1 = content.find("})();", async1) + 5
        content = content[:async1] + """(async () => {
        try {
          await setDoc(doc(db, "inventory", newProd.id), newProd);
        } catch (err) {
          console.error("Error creating production product in Firestore:", err);
        }
      })();""" + content[end1:]
    
    # Second async block (recording production)
    # Re-evaluate because string length changed
    add_prod_start = content.find("const addProduction = (")
    async2 = content.find("(async () => {", add_prod_start)
    # The first one might be replaced, so find the one with productions
    async2 = content.find("await supabase.from(\"productions\").insert", add_prod_start)
    if async2 != -1:
        actual_async = content.rfind("(async () => {", add_prod_start, async2)
        end2 = content.find("})();", async2) + 5
        content = content[:actual_async] + """(async () => {
      try {
        await setDoc(doc(db, "production", newProduction.id), newProduction);
      } catch (err) {
        console.error("Error saving production to Firestore:", err);
      }
    })();""" + content[end2:]

# updateSaleStatus
upd_sale_start = content.find("const updateSaleStatus = (")
if upd_sale_start != -1:
    async_idx = content.find("(async () => {", upd_sale_start)
    if async_idx != -1:
        end_idx = content.find("})();", async_idx) + 5
        content = content[:async_idx] + """(async () => {
      try {
        await setDoc(doc(db, "sales", id), { status: "ANULADA" }, { merge: true });
      } catch (err) {
        console.error("Error updating sale status:", err);
      }
    })();""" + content[end_idx:]


# deleteHistory
del_hist_start = content.find("const deleteHistory = async (id) => {")
if del_hist_start != -1:
    async_idx = content.find("(async () => {", del_hist_start)
    if async_idx != -1:
        end_idx = content.find("})();", async_idx) + 5
        content = content[:async_idx] + """(async () => {
      try {
        await deleteDoc(doc(db, "history", id));
      } catch (err) {
        console.error("Error deleting history log:", err);
      }
    })();""" + content[end_idx:]


# clearSalesHistory
clear_sales = content.find("const clearSalesHistory = async () => {")
if clear_sales != -1:
    try_idx = content.find("try {", clear_sales)
    if try_idx != -1:
        catch_idx = content.find("catch (err) {", try_idx)
        brace_count = 1
        curr = catch_idx + 10
        while brace_count > 0 and curr < len(content):
            if content[curr] == '{': brace_count += 1
            if content[curr] == '}': brace_count -= 1
            curr += 1
        new_try = """try {
      const snapshot = await getDocs(collection(db, "sales"));
      const batch = writeBatch(db);
      snapshot.forEach(docSnap => batch.delete(docSnap.ref));
      await batch.commit();
    } catch (err) {
      console.error("Error clearing sales history in Firestore:", err);
    }"""
        content = content[:try_idx] + new_try + content[curr:]


# Lastly, registerSale which had a very complicated block.
# Actually I replaced registerSale before. Did it fail?
# Let's search for registerSale again and see if it has supabase.
reg_sale = content.find("const registerSale = (")
if reg_sale != -1:
    supa = content.find("await supabase", reg_sale)
    if supa != -1 and supa < content.find("const updateSaleStatus = (", reg_sale):
        async_idx = content.rfind("(async () => {", reg_sale, supa)
        end_idx = content.find("})();", supa) + 5
        content = content[:async_idx] + """(async () => {
      try {
        await setDoc(doc(db, "sales", newSaleRecord.id), newSaleRecord);
      } catch (err) {
        console.error("Error al guardar venta en Firestore:", err);
      }
    })();""" + content[end_idx:]


with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)
