import re

with open('src/App.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Add isBodega
content = content.replace(
    'const isAdmin = role === "admin" || role === "super_admin";',
    'const isAdmin = role === "admin" || role === "super_admin";\n  const isBodega = role === "bodega";'
)

# Update the useEffect for auto-area
content = content.replace(
    'if (user && !isAdmin && !selectedArea) {',
    'if (user && !isAdmin && !isBodega && !selectedArea) {'
)

# Update area selection render
content = content.replace(
    'if (!isAdmin && !selectedArea) {',
    'if (!isAdmin && !isBodega && !selectedArea) {'
)

# Available tabs
available_tabs = """  let availableTabs: string[] = [];
  if (isAdmin) {
    availableTabs = Object.keys(screens);
  } else if (isBodega) {
    availableTabs = ["Pedidos", "Historial", "Inventario"];
  } else if (selectedArea && areaTabs[selectedArea as keyof typeof areaTabs]) {
    availableTabs = areaTabs[selectedArea as keyof typeof areaTabs];
  } else {
    availableTabs = ["Ventas"];
  }"""
content = re.sub(r'let availableTabs: string\[\] = \[\];.*?\} else \{\s*availableTabs = \["Ventas"\];\s*\}', available_tabs, content, flags=re.DOTALL)

# Default route for bodega when they log in. Since setCurrentRoute defaults to Dashboard which isn't allowed, they will fall back to availableTabs[0] which is "Pedidos".

# Header text
content = content.replace(
    '{isAdmin ? `Sucré Salé — ${currentRoute}` : `Sucré Salé — ${selectedArea}`}',
    '{isAdmin || isBodega ? `Sucré Salé — ${currentRoute}` : `Sucré Salé — ${selectedArea}`}'
)

with open('src/App.tsx', 'w', encoding='utf-8') as f:
    f.write(content)
