import re

with open('src/screens/HistoryScreen.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Add useAuth
if "useAuth" not in content:
    content = content.replace('import { useInventory } from "../context/InventoryContext";', 'import { useInventory } from "../context/InventoryContext";\nimport { useAuth } from "../context/AuthContext";')

# Get role
if "const { role } = useAuth();" not in content:
    content = content.replace('const { history, deleteHistoryLog } = useInventory();', 'const { history, deleteHistoryLog } = useInventory();\n  const { role } = useAuth();')

# Hide deleteBtn
delete_btn = """            <TouchableOpacity onPress={() => setDeleteId(item.id)} style={styles.deleteBtn}>
              <Text style={styles.deleteBtnText}>Eliminar</Text>
            </TouchableOpacity>"""
content = content.replace(delete_btn, "{role !== 'bodega' && (\n" + delete_btn + "\n            )}")

with open('src/screens/HistoryScreen.jsx', 'w', encoding='utf-8') as f:
    f.write(content)

