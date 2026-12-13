const fs = require('fs');
let code = fs.readFileSync('src/context/InventoryContext.jsx', 'utf8');

code = code.replace(/inventory\.find\(\(i\) => i\.id === ([a-zA-Z0-9_.]+)\)/g, 'inventory.find((i) => String(i.id) === String($1))');
code = code.replace(/inventory\.find\(\(ing\) => ing\.id === ([a-zA-Z0-9_.]+)\)/g, 'inventory.find((ing) => String(ing.id) === String($1))');
code = code.replace(/inventory\.find\(\s*\(\w+\) => \w+\.id === ([a-zA-Z0-9_.]+)\s*\)/g, 'inventory.find((i) => String(i.id) === String($1))');

fs.writeFileSync('src/context/InventoryContext.jsx', code);
console.log("Patched InventoryContext.jsx");
