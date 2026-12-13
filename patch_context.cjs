const fs = require('fs');
const content = fs.readFileSync('src/context/InventoryContext.jsx', 'utf-8');

const targetRegex = /const receiveItemsInOrder = async \([\s\S]*?throw e;\n    \}\n  \};/m;

const replacement = `const receiveItemsInOrder = async (orderId, deltas, userDetails, notes, hasIncidence, receptionId) => {
    try {
      const orderRef = doc(db, "purchases", String(orderId));
      
      await runTransaction(db, async (transaction) => {
        // 1. LECTURAS
        const orderDoc = await transaction.get(orderRef);
        if (!orderDoc.exists()) {
          throw new Error("El pedido no existe.");
        }
        const orderData = orderDoc.data();

        // Idempotency check: Evitar procesar dos veces el mismo envío (receptionId)
        const processedReceptions = orderData.processedReceptions || [];
        if (processedReceptions.includes(receptionId)) {
          return; // Ya procesado, ignorar silenciosamente y reportar éxito (idempotente)
        }

        // Extraer IDs únicos de ingredientes para leer cada uno UNA sola vez
        const uniqueIngIds = [...new Set(Object.values(deltas).map(d => String(d.ingredientId)))];
        const inventoryCache = {};
        for (const ingId of uniqueIngIds) {
          const ingRef = doc(db, "inventory", ingId);
          const ingSnap = await transaction.get(ingRef);
          if (ingSnap.exists()) {
            inventoryCache[ingId] = { ref: ingRef, data: ingSnap.data() };
          }
        }

        // 2. ACUMULACIÓN Y CÁLCULOS EN MEMORIA (Transaccional)
        const ingUpdates = {}; // ingId -> { addedStock, addedCost, reqAmountSum, unit }
        
        for (const itemId in deltas) {
          const delta = deltas[itemId];
          const targetInv = inventoryCache[String(delta.ingredientId)];
          if (targetInv) {
            const ingData = targetInv.data;
            const reqAmount = delta.receivingNow;
            
            // Misma lógica de conversión de addPurchase
            const effectivePkgSize = ingData.purchasePackageSize || getFallbackPackageSize(ingData.name);
            let addedAmountInStockUnit = 0;
            if (effectivePkgSize && effectivePkgSize > 0 && delta.unit !== ingData.unit) {
              addedAmountInStockUnit = reqAmount * effectivePkgSize;
            } else {
              addedAmountInStockUnit = convertQuantity(reqAmount, delta.unit, ingData.unit, {
                density: ingData.density,
                pieceWeight: ingData.pieceWeight || getFallbackPieceWeight(ingData.name),
                purchasePackageSize: effectivePkgSize,
                ingredientName: ingData.name,
              });
            }
            
            if (!ingUpdates[delta.ingredientId]) {
              ingUpdates[delta.ingredientId] = { addedStock: 0, addedCost: 0, reqAmountSum: 0, unit: delta.unit };
            }
            ingUpdates[delta.ingredientId].addedStock += addedAmountInStockUnit;
            ingUpdates[delta.ingredientId].addedCost += delta.proportionalCost;
            ingUpdates[delta.ingredientId].reqAmountSum += reqAmount;
          }
        }

        // 3. DIAGNÓSTICO FRESCO DEL PEDIDO (Order)
        const currentItems = orderData.items || [];
        const updatedItems = currentItems.map(item => {
          const delta = deltas[item.id];
          if (delta) {
            // Se suman los DELTAS al valor fresco del servidor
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
            };
          }
          return item;
        });

        // Autodiagnóstico del estatus basado en el resultado fresco
        const isFullyReceived = updatedItems.every(i => (i.receivedQty || 0) >= (i.orderedQty || 0));
        const isPartiallyReceived = updatedItems.some(i => (i.receivedQty || 0) > 0);
        
        let finalStatus;
        if (hasIncidence) {
          finalStatus = "Recibido con Incidencia";
        } else {
          finalStatus = isFullyReceived ? "Completado" : (isPartiallyReceived ? "Incompleto" : "Pendiente");
        }

        const extraPayload = {};
        if (finalStatus === "Completado" || finalStatus === "Recibido con Incidencia" || finalStatus === "Incompleto") {
          extraPayload.received = true;
          extraPayload.receivedAt = Timestamp.now();
          extraPayload.receivedBy = userDetails.email || "";
          extraPayload.receivedByName = userDetails.name || userDetails.email || "Usuario";
        }

        // 4. ESCRITURAS (Order, Inventory, History)
        
        // A) Actualizar Inventario y crear Registros de Historial (History)
        for (const ingId in ingUpdates) {
          const updates = ingUpdates[ingId];
          const invData = inventoryCache[ingId].data;
          const invRef = inventoryCache[ingId].ref;
          
          const oldStock = Number(invData.currentStock || 0);
          const newStock = Number((oldStock + updates.addedStock).toFixed(4));
          const previousTotalValue = oldStock * Number(invData.unitCost || 0);
          const newTotalCost = previousTotalValue + updates.addedCost;
          const newUnitCost = newStock > 0 ? newTotalCost / newStock : Number(invData.unitCost || 0);

          // Escribir a inventario
          transaction.update(invRef, {
            currentStock: newStock,
            unitCost: newUnitCost
          });

          // Escribir a historial
          const newLogId = \`log_\${Date.now()}_\${Math.random().toString(36).substring(2, 7)}\`;
          const newLog = {
            id: newLogId,
            timestamp: new Date().toISOString(),
            user: userDetails.name || "Usuario",
            user_name: userDetails.name || "Usuario",
            action: "COMPRA",
            ingredientId: ingId,
            ingredientName: invData.name,
            change: Number(updates.reqAmountSum),
            unit: updates.unit || "u",
            newStock: Number(newStock),
            details: \`Ingreso por compra de \${orderData.supplier || "Proveedor"}\`,
          };
          const logRef = doc(db, "history", newLogId);
          transaction.set(logRef, newLog);
        }

        // B) Actualizar el Pedido
        const updatePayload = {
          status: finalStatus,
          items: updatedItems,
          processedReceptions: [...processedReceptions, receptionId],
          ...extraPayload
        };
        if (notes !== undefined) {
          updatePayload.notes = notes;
        }

        transaction.update(orderRef, updatePayload);
      });
      
      return true;
    } catch (e) {
      console.error("Error receiving items via transaction:", e);
      throw e;
    }
  };`;

const newContent = content.replace(targetRegex, replacement);
fs.writeFileSync('src/context/InventoryContext.jsx', newContent);
