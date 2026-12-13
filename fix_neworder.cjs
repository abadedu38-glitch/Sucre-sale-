const fs = require('fs');
let code = fs.readFileSync('src/context/InventoryContext.jsx', 'utf8');
code = code.replace(/area: \(order\.createdByRole === "barra" \|\| order\.createdByRole === "cocina"\) \? order\.createdByRole : "cocina",\n\s*createdByRole: order\.createdByRole \|\| "unknown",/g, 'createdByRole: order.createdByRole || "unknown",');
fs.writeFileSync('src/context/InventoryContext.jsx', code);
