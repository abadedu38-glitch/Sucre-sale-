import re

with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

def replace_async_block(content, func_name, new_async_body):
    # Find the function definition
    func_start = content.find(f"const {func_name} =")
    if func_start == -1:
        return content
    
    # Find the (async () => { block inside the function
    async_idx = content.find("(async () => {", func_start)
    if async_idx == -1:
        return content
    
    # Find the matching })();
    end_idx = content.find("})();", async_idx)
    if end_idx == -1:
        return content
    
    end_idx += 5 # include })();
    
    return content[:async_idx] + new_async_body + content[end_idx:]

# 1. logMovement
content = replace_async_block(content, "logMovement", """(async () => {
      try {
        await setDoc(doc(db, "history", newLog.id), newLog);
      } catch (err) {
        console.error("Error logging movement to Firestore:", err);
      }
    })();""")

# 2. addPurchaseOrder
content = replace_async_block(content, "addPurchaseOrder", """(async () => {
      try {
        await setDoc(doc(db, "purchases", newOrder.id), newOrder);
      } catch (err) {
        console.error("Error adding purchase order to Firestore:", err);
      }
    })();""")

# 3. updatePurchaseOrder
content = replace_async_block(content, "updatePurchaseOrder", """(async () => {
      try {
        // Obtenemos la orden completa del estado (como se actualizó sincrónicamente)
        // Para asegurar que guardamos todo en Firestore
        const updatedOrder = { 
          id, 
          status: newStatus, 
          items: updatedItems, 
          notes: notes !== undefined ? notes : (prev && prev.find(p => p.id === id)?.notes)
        };
        await setDoc(doc(db, "purchases", id), updatedOrder, { merge: true });
      } catch (e) {
        console.error("Error updating purchase order:", e);
      }
    })();""")

# 4. deletePurchaseOrder
# This one doesn't use (async () => { ... })(); directly, it's an async function itself.
# Let's replace the whole try/catch block inside deletePurchaseOrder
del_pur_start = content.find("const deletePurchaseOrder = async (id) => {")
if del_pur_start != -1:
    try_idx = content.find("try {", del_pur_start)
    catch_idx = content.find("catch (e) {", try_idx)
    end_catch = content.find("};", catch_idx) # end of function
    
    if try_idx != -1 and catch_idx != -1:
        new_try_catch = """try {
      await deleteDoc(doc(db, "purchases", id));
      return true;
    } catch (e) {
      console.error("Error en deletePurchaseOrder:", e);
      if (previousPurchases) {
        setPurchases(previousPurchases);
      }
      return false;
    }"""
        # Find the closing brace of catch block
        brace_count = 1
        curr = catch_idx + 10
        while brace_count > 0 and curr < len(content):
            if content[curr] == '{': brace_count += 1
            if content[curr] == '}': brace_count -= 1
            curr += 1
            
        content = content[:try_idx] + new_try_catch + content[curr:]

with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)

