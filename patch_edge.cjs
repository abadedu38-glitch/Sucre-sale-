const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

// Fix 1: Type Coercion
code = code.replace(
  'const ordered = item.orderedQty || 1;\n        const received = item.receivedQty || 0;',
  'const ordered = Number(item.orderedQty) || 1;\n        const received = Number(item.receivedQty) || 0;'
);

// Fix 2: Empty Orders (Ghost 100%)
code = code.replace(
  '// ✅ SOLO cuenta como completo si NO tiene incidencias (Fórmula Correcta)\n      if (incidenciasEnEstePedido === 0) {',
  '// ✅ SOLO cuenta como completo si NO tiene incidencias y NO está vacío\n      if (incidenciasEnEstePedido === 0 && (p.items && p.items.length > 0)) {'
);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched edge cases!");
