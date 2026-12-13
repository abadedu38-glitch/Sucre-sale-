const fs = require('fs');
let code = fs.readFileSync('src/context/InventoryContext.jsx', 'utf8');

const regex = /(const newItems = \(order\.items \|\| \[\]\)\.map\(\(i\) => \(\{)([\s\S]*?)(\}\)\);)/;
// Wait, there are multiple occurrences (in the transaction and outside). Let's do a replace with a function.

const replacementFunc = `
            const resolveArea = (iArea, oRole, oName) => {
              if (iArea === "cocina" || iArea === "barra") return iArea;
              const r = (oRole || "").toLowerCase();
              if (r === "cocina" || r === "barra") return r;
              const n = (oName || "").toLowerCase();
              if (n.includes('eduardo') || n.includes('andrea') || n.includes('naty')) return 'cocina';
              if (n.includes('david') || n.includes('harold') || n.includes('michael') || n.includes('elvis')) return 'barra';
              return null;
            };

            const validatedItems = (order.items || []).map((i) => {
              const finalArea = resolveArea(i.area, order.createdByRole, order.createdByName);
              if (!finalArea) {
                throw new Error("Área no definida. Los usuarios administrativos deben seleccionar explícitamente Cocina o Barra.");
              }
              return {
                 ...i,
                 receivedQty: i.receivedQty || 0,
                 cost: i.cost || 0,
                 id: i.id || \`item_\${Date.now()}_\${Math.random().toString(36).substring(2, 6)}\`,
                 area: finalArea,
                 createdByRole: order.createdByRole || "unknown",
                 createdByName: order.createdByName || "unknown",
                 addedAt: new Date().toISOString(),
              };
            });
`

// Let's replace the existing definitions:
code = code.replace(/const newItems = \(order\.items \|\| \[\]\)\.map\(\(i\) => \(\{[\s\S]*?\}\)\);/g, replacementFunc + '\n            const newItems = validatedItems;');
code = code.replace(/items: \(order\.items \|\| \[\]\)\.map\(\(i\) => \(\{[\s\S]*?\}\)\),/g, 'items: validatedItems,');

// Wait, the second one is inside `const newOrder = { ... }`.
// If I inject `validatedItems` computation before `newOrder`, that will work.
fs.writeFileSync('src/context/InventoryContext.jsx', code);
