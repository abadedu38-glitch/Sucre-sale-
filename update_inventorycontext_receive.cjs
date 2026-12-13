const fs = require('fs');
let code = fs.readFileSync('src/context/InventoryContext.jsx', 'utf8');

// 1. Update updatedItems map to include item-level receivedAt, receivedBy, receivedByName
const updatedItemsRegex = /const updatedItems = currentItems\.map\(item => \{\s*const delta = deltas\[item\.id\];\s*if \(delta\) \{\s*\/\/ Se suman los DELTAS al valor fresco del servidor\s*const newReceivedQty = Number\(\(item\.receivedQty \|\| 0\)\) \+ Number\(delta\.receivingNow\);\s*const orderedQty = Number\(item\.orderedQty \|\| 0\);\s*const diferencia = newReceivedQty - orderedQty;\s*let estadoItem = "COMPLETO";\s*if \(diferencia < 0\) estadoItem = "INCOMPLETO";\s*else if \(diferencia > 0\) estadoItem = "SOBRANTE";\s*return \{\s*\.\.\.item,\s*receivedQty: newReceivedQty,\s*estado: estadoItem,\s*diferencia: diferencia,\s*\};\s*\}\s*return item;\s*\}\);/;

const updatedItemsReplacement = `const updatedItems = currentItems.map(item => {
          const delta = deltas[item.id];
          if (delta) {
            const newReceivedQty = Number((item.receivedQty || 0)) + Number(delta.receivingNow);
            const orderedQty = Number(item.orderedQty || 0);
            const diferencia = newReceivedQty - orderedQty;
            
            let estadoItem = "COMPLETO";
            if (diferencia < 0) estadoItem = "INCOMPLETO";
            else if (diferencia > 0) estadoItem = "SOBRANTE";
            
            return {
              ...item,
              receivedQty: newReceivedQty,
              estado: estadoItem,
              diferencia: diferencia,
              receivedAt: new Date().toISOString(),
              receivedBy: userDetails.email || "",
              receivedByName: userDetails.name || userDetails.email || "Usuario"
            };
          }
          return item;
        });`;

code = code.replace(updatedItemsRegex, updatedItemsReplacement);

// 2. Update global status calculation to preserve incidence
const finalStatusRegex = /let finalStatus;\s*if \(hasIncidence\) \{\s*finalStatus = "Recibido con Incidencia";\s*\} else \{\s*finalStatus = isFullyReceived \? "Completado" : \(isPartiallyReceived \? "Incompleto" : "Pendiente"\);\s*\}/;

const finalStatusReplacement = `let finalStatus;
        const previousStatus = orderData.status;
        if (hasIncidence || previousStatus === "Recibido con Incidencia") {
          finalStatus = "Recibido con Incidencia";
        } else {
          finalStatus = isFullyReceived ? "Completado" : (isPartiallyReceived ? "Incompleto" : "Pendiente");
        }`;

code = code.replace(finalStatusRegex, finalStatusReplacement);

fs.writeFileSync('src/context/InventoryContext.jsx', code);
