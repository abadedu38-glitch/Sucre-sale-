import re

with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

def replace_async_block(content, func_name, new_async_body):
    func_start = content.find(f"const {func_name} =")
    if func_start == -1: return content
    async_idx = content.find("(async () => {", func_start)
    if async_idx == -1: return content
    end_idx = content.find("})();", async_idx)
    if end_idx == -1: return content
    end_idx += 5
    return content[:async_idx] + new_async_body + content[end_idx:]

# 5. deleteAllPurchaseOrders
del_all_start = content.find("const deleteAllPurchaseOrders = async () => {")
if del_all_start != -1:
    try_idx = content.find("try {", del_all_start)
    if try_idx != -1:
        # find matching catch
        catch_idx = content.find("catch (e) {", try_idx)
        brace_count = 1
        curr = catch_idx + 10
        while brace_count > 0 and curr < len(content):
            if content[curr] == '{': brace_count += 1
            if content[curr] == '}': brace_count -= 1
            curr += 1
        
        new_try = """try {
      // In Firestore, we would need to get all documents and delete them one by one or via batch
      const snapshot = await getDocs(collection(db, "purchases"));
      const batch = writeBatch(db);
      snapshot.forEach(docSnap => batch.delete(docSnap.ref));
      await batch.commit();
      return true;
    } catch (e) {
      console.error("Error deleting all purchase orders:", e);
      if (previousPurchases) setPurchases(previousPurchases);
      return false;
    }"""
        content = content[:try_idx] + new_try + content[curr:]


# 6. addProduction
content = replace_async_block(content, "addProduction", """(async () => {
      try {
        await setDoc(doc(db, "production", newProd.id), newProd);
      } catch (err) {
        console.error("Error adding production to Firestore:", err);
      }
    })();""")

# 7. registerSale
# For registerSale, there is a big try/catch inside an async block
# It calculates deductive stuff, let's just save newSaleRecord to Firestore!
content = replace_async_block(content, "registerSale", """(async () => {
      try {
        await setDoc(doc(db, "sales", newSaleRecord.id), newSaleRecord);
      } catch (err) {
        console.error("Error al guardar venta en Firestore:", err);
      }
    })();""")


# 8. deleteSale
del_sale = content.find("const deleteSale = async (id) => {")
if del_sale != -1:
    try_idx = content.find("try {", del_sale)
    if try_idx != -1:
        catch_idx = content.find("catch (err) {", try_idx)
        if catch_idx == -1: catch_idx = content.find("catch (e) {", try_idx)
        brace_count = 1
        curr = catch_idx + 10
        while brace_count > 0 and curr < len(content):
            if content[curr] == '{': brace_count += 1
            if content[curr] == '}': brace_count -= 1
            curr += 1
        
        new_try = """try {
      await deleteDoc(doc(db, "sales", id));
      return true;
    } catch (err) {
      console.error("Error en deleteSale:", err);
      return false;
    }"""
        content = content[:try_idx] + new_try + content[curr:]

with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)
