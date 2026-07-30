import re
with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    c = f.read()

c = re.sub(
    r'await batch\.commit\(\);\s*\}\s*return true;\s*\} catch \(e\) \{',
    r'await batch.commit();\n      return true;\n    } catch (e) {',
    c
)

with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(c)
