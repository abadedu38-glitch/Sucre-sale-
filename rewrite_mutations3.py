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

# 9. addIngredient
content = replace_async_block(content, "addIngredient", """(async () => {
      try {
        await setDoc(doc(db, "inventory", newIng.id), newIng);
      } catch (err) {
        console.error("Error adding ingredient to Firestore:", err);
      }
    })();""")

# 10. updateIngredient
content = replace_async_block(content, "updateIngredient", """(async () => {
      try {
        await setDoc(doc(db, "inventory", id), payload, { merge: true });
      } catch (err) {
        console.error("Error updating ingredient in Firestore:", err);
      }
    })();""")

# 11. deleteIngredient
content = replace_async_block(content, "deleteIngredient", """(async () => {
      try {
        await deleteDoc(doc(db, "inventory", id));
      } catch (err) {
        console.error("Error deleting ingredient from Firestore:", err);
      }
    })();""")

# 12. addRecipe
content = replace_async_block(content, "addRecipe", """(async () => {
      try {
        await setDoc(doc(db, "recipes", newRec.id), newRec);
      } catch (err) {
        console.error("Error adding recipe to Firestore:", err);
      }
    })();""")

# 13. updateRecipe
content = replace_async_block(content, "updateRecipe", """(async () => {
      try {
        await setDoc(doc(db, "recipes", id), payload, { merge: true });
      } catch (err) {
        console.error("Error updating recipe in Firestore:", err);
      }
    })();""")

# 14. deleteRecipe
content = replace_async_block(content, "deleteRecipe", """(async () => {
      try {
        await deleteDoc(doc(db, "recipes", id));
      } catch (err) {
        console.error("Error deleting recipe from Firestore:", err);
      }
    })();""")


# 15. deleteAllHistory
del_history = content.find("const deleteAllHistory = async () => {")
if del_history != -1:
    try_idx = content.find("try {", del_history)
    if try_idx != -1:
        catch_idx = content.find("catch (e) {", try_idx)
        brace_count = 1
        curr = catch_idx + 10
        while brace_count > 0 and curr < len(content):
            if content[curr] == '{': brace_count += 1
            if content[curr] == '}': brace_count -= 1
            curr += 1
        
        new_try = """try {
      const snapshot = await getDocs(collection(db, "history"));
      const batch = writeBatch(db);
      snapshot.forEach(docSnap => batch.delete(docSnap.ref));
      await batch.commit();
      return true;
    } catch (e) {
      console.error("Error deleting all history:", e);
      return false;
    }"""
        content = content[:try_idx] + new_try + content[curr:]

# 16. deleteAllSales
del_sales = content.find("const deleteAllSales = async () => {")
if del_sales != -1:
    try_idx = content.find("try {", del_sales)
    if try_idx != -1:
        catch_idx = content.find("catch (e) {", try_idx)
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
      return true;
    } catch (e) {
      console.error("Error deleting all sales:", e);
      return false;
    }"""
        content = content[:try_idx] + new_try + content[curr:]

with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)
