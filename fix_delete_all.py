import re

with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

content = re.sub(
    r'try \{\s*// Find IDs that exist in DB[\s\S]*?if \(purErr\) \{[\s\S]*?\}\s*\}',
    r'''try {
      const snapshot = await getDocs(collection(db, "purchases"));
      const batch = writeBatch(db);
      snapshot.forEach(docSnap => batch.delete(docSnap.ref));
      await batch.commit();
    }''', content
)

with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)
