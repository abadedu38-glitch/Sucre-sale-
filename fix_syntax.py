import re
with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    c = f.read()

c = c.replace(
    'await batch.commit();\n    }\n      return true;\n    } catch (e) {',
    'await batch.commit();\n      return true;\n    } catch (e) {'
)

# Line 1220
# Let's check around 1220
with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(c)
