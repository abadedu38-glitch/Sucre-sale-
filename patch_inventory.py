import re

with open('src/screens/InventoryScreen.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Hide the FAB (Add Ingredient button)
fab = """      <TouchableOpacity style={styles.fab} onPress={() => handleOpenModal()}>
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>"""
content = content.replace(fab, "{role !== 'bodega' && (\n" + fab + "\n      )}")

# 2. Hide the edit/delete buttons on each item in the list
# Let's find the actions container.
actions_regex = r'<View style=\{styles\.actions\}>[\s\S]*?</View>'
matches = re.findall(actions_regex, content)
if matches:
    for m in matches:
        if "editBtn" in m:
            content = content.replace(m, "{role !== 'bodega' && (\n" + m + "\n        )}")

with open('src/screens/InventoryScreen.jsx', 'w', encoding='utf-8') as f:
    f.write(content)

