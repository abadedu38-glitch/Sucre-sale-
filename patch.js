const fs = require('fs');
const content = fs.readFileSync('src/screens/PurchasesScreen.jsx', 'utf-8');

const targetRegex = /const handleReceiveItems = \(\) => \{[\s\S]*?hasIncidence \? "warning" : "success"\n    \);\n  \};/m;

const replacement = `const handleReceiveItems = async () => {
    if (isReceiving) return;
    const parseNumber = (val) => {
      if (!val) return 0;
      const clean = String(val).replace(',', '.');
      const parsed = parseFloat(clean);
      return isNaN(parsed) ? 0 : parsed;
    };

    let anyReceived = false;
    const receivedItemsMap = {};
    const inventoryUpdates = [];

    try {
      activePurchase.items.forEach((item) => {
        const receivingNow = parseNumber(receiveData[item.id]);

        if (receivingNow > 0) {
          anyReceived = true;
          // Costo proporcional a la cantidad recibida
          const proportionalCost = (item.cost / item.orderedQty) * receivingNow;

          // Check if ingredient exists in inventory
          const existsInInventory = inventory.some(ing => String(ing.id) === String(item.ingredientId));
          
          // Preparamos la suma al inventario global a través del Contexto SOLO si existe
          if (existsInInventory) {
            inventoryUpdates.push({
              item,
              receivingNow,
              proportionalCost
            });
          }
        }

        const newReceivedQty = item.receivedQty + receivingNow;
        const diferencia = newReceivedQty - item.orderedQty;
        
        let estadoItem = "COMPLETO";
        if (diferencia < 0) estadoItem = "INCOMPLETO";
        else if (diferencia > 0) estadoItem = "SOBRANTE";

        receivedItemsMap[item.id] = {
          receivedQty: newReceivedQty,
          estado: estadoItem,
          diferencia: diferencia,
        };
      });
    } catch (e) {
      showAlert("Error al recibir insumos", e.message || "Ocurrió un error en la conversión de unidades.", "danger");
      return;
    }

    if (!anyReceived && !hasIncidence && !receiveNotes.trim()) {
      showAlert("Atención", "No se ingresó ninguna cantidad ni observación de incidencia.", "warning");
      return;
    }

    // Calcular nuevo estado de la orden
    const isFullyReceived = activePurchase.items.every(
      (item) => receivedItemsMap[item.id].receivedQty >= item.orderedQty
    );
    const isPartiallyReceived = activePurchase.items.some(
      (item) => receivedItemsMap[item.id].receivedQty > 0
    );

    let finalStatus;
    if (hasIncidence) {
      finalStatus = "Recibido con Incidencia";
    } else {
      finalStatus = isFullyReceived
        ? "Completado"
        : isPartiallyReceived
          ? "Incompleto"
          : "Pendiente";
    }

    const trimmedNotes = receiveNotes.trim();
    
    const extraPayload = {};
    if (finalStatus === "Completado" || finalStatus === "Recibido con Incidencia" || finalStatus === "Incompleto") {
      extraPayload.received = true;
      extraPayload.receivedAt = Timestamp.now();
      extraPayload.receivedBy = user?.email || "";
      extraPayload.receivedByName = user?.displayName || user?.email || "Usuario";
    }

    setIsReceiving(true);
    try {
      await receiveItemsInOrder(activePurchase.id, receivedItemsMap, finalStatus, extraPayload, trimmedNotes);
      
      // Actualizar el inventario localmente una vez que la transacción fue exitosa
      const currentUserName = role === 'super_admin' ? 'Eduardo Abad' : 'Staff';
      inventoryUpdates.forEach(({ item, receivingNow, proportionalCost }) => {
        addPurchase(
          {
            ingredientId: item.ingredientId,
            amount: receivingNow,
            unit: item.unit,
            totalCost: proportionalCost,
            supplier: activePurchase.supplier,
            notes: trimmedNotes,
          },
          currentUserName,
          true // skipPurchaseRecord
        );
      });

      setReceiveModalVisible(false);
      showAlert(
        hasIncidence ? "Recibido con Incidencia" : "Stock actualizado exitosamente",
        hasIncidence
          ? "Recepción registrada con incidencia y observaciones guardadas."
          : "El inventario ha sido actualizado con las cantidades recibidas.",
        hasIncidence ? "warning" : "success"
      );
    } catch (e) {
      console.error("Error confirmando recepción:", e);
      showAlert("Error", "Ocurrió un error al guardar la recepción. Intente nuevamente.", "danger");
    } finally {
      setIsReceiving(false);
    }
  };`;

const newContent = content.replace(targetRegex, replacement);
fs.writeFileSync('src/screens/PurchasesScreen.jsx', newContent);
