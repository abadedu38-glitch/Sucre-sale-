const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

// The replacement targets this block in fulfillmentStats:
/*
      let incidenciasEnEstePedido = 0;

      (p.items || []).forEach((item) => {
        const invItem = inventory.find(i => String(i.id) === String(item.ingredientId));
        // ...
        if (received !== ordered) {
           incidenciasEnEstePedido++;
           totalIncidencias++;
           let sup = p.supplier || "Desconocido";
           supplierFaltas[sup] = (supplierFaltas[sup] || 0) + 1;
        }
      });
      
      // ✅ SOLO cuenta como completo si NO tiene incidencias y NO está vacío
      if (incidenciasEnEstePedido === 0 && (p.items && p.items.length > 0)) {
        pedidosCompletos++;
      }
*/

const oldStatsCode = `      let incidenciasEnEstePedido = 0;

      (p.items || []).forEach((item) => {
        const invItem = inventory.find(i => String(i.id) === String(item.ingredientId));
        const category = (invItem?.category || "").toLowerCase();
        const isBarra = category.includes("barra") || category.includes("bebida") || category.includes("licor");

        const ordered = Number(item.orderedQty) || 1;
        const received = Number(item.receivedQty) || 0;
        const itemFillRate = Math.min(1, received / ordered);

        if (isBarra) {
          barraCount++;
          barraFulfillment += itemFillRate;
        } else {
          cocinaCount++;
          cocinaFulfillment += itemFillRate;
        }

        if (received !== ordered) {
           incidenciasEnEstePedido++;
           totalIncidencias++;
           let sup = p.supplier || "Desconocido";
           supplierFaltas[sup] = (supplierFaltas[sup] || 0) + 1;
        }
      });
      
      // ✅ SOLO cuenta como completo si NO tiene incidencias y NO está vacío
      if (incidenciasEnEstePedido === 0 && (p.items && p.items.length > 0)) {
        pedidosCompletos++;
      }`;

const newStatsCode = `      let incidenciasRealesEnEstePedido = 0;
      let incidenciasNoJustificadasEnEstePedido = 0;

      (p.items || []).forEach((item) => {
        const invItem = inventory.find(i => String(i.id) === String(item.ingredientId));
        const category = (invItem?.category || "").toLowerCase();
        const isBarra = category.includes("barra") || category.includes("bebida") || category.includes("licor");

        const ordered = Number(item.orderedQty) || 1;
        const received = Number(item.receivedQty) || 0;
        const itemFillRate = Math.min(1, received / ordered);

        if (isBarra) {
          barraCount++;
          barraFulfillment += itemFillRate;
        } else {
          cocinaCount++;
          cocinaFulfillment += itemFillRate;
        }

        if (received !== ordered) {
           incidenciasRealesEnEstePedido++;
           
           if (!item.justificacion) {
             incidenciasNoJustificadasEnEstePedido++;
             totalIncidencias++; // Solo penalizamos el proveedor / global si no está justificado, o podemos dejarlos. El usuario dice "Cumplimiento Justificado (+ faltas autorizadas)". Mantendré sumando totalIncidencias solo para las no justificadas.
             let sup = p.supplier || "Desconocido";
             supplierFaltas[sup] = (supplierFaltas[sup] || 0) + 1;
           }
        }
      });
      
      // ✅ SOLO cuenta como completo REAL si no tiene NINGUNA incidencia
      if (incidenciasRealesEnEstePedido === 0 && (p.items && p.items.length > 0)) {
        pedidosCompletos++;
      }
      
      // ✅ Cuenta como completo JUSTIFICADO si sus incidencias están autorizadas
      if (incidenciasNoJustificadasEnEstePedido === 0 && (p.items && p.items.length > 0)) {
        // We will store this in a new property
        p.isCompletadoJustificado = true;
      }`;

code = code.replace(oldStatsCode, newStatsCode);

code = code.replace(
  'let pedidosCompletos = 0;',
  'let pedidosCompletos = 0;\n    let pedidosCompletosJustificados = 0;'
);

code = code.replace(
  'p.isCompletadoJustificado = true;',
  'pedidosCompletosJustificados++;'
);

code = code.replace(
  'const pctCompletos = totalPedidosRecibidos > 0 ? Math.round((pedidosCompletos / totalPedidosRecibidos) * 100) : 0;',
  `const pctCompletos = totalPedidosRecibidos > 0 ? Math.round((pedidosCompletos / totalPedidosRecibidos) * 100) : 0;
    const pctJustificados = totalPedidosRecibidos > 0 ? Math.round((pedidosCompletosJustificados / totalPedidosRecibidos) * 100) : 0;`
);

code = code.replace(
  'completosPct: pctCompletos,',
  'completosPct: pctCompletos,\n        justificadosPct: pctJustificados,\n        pedidosCompletosJustificados,'
);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched step 2!");
