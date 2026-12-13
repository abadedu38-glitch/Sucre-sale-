import sys

with open('src/context/InventoryContext.jsx', 'r') as f:
    content = f.read()

old_logic = """        if (existingDocSnap) {
          const docRef = doc(db, "purchases", existingDocSnap.id);
          
          await runTransaction(db, async (transaction) => {
            const freshDoc = await transaction.get(docRef);
            if (!freshDoc.exists()) {
              throw new Error("El pedido fue eliminado antes de consolidarlo.");
            }
            
            const existingData = freshDoc.data();
            if (existingData.status !== "Pendiente") {
              throw new Error("El pedido ya no está Pendiente.");
            }
            const nowTime = Date.now();
            
            const resolveArea = (iArea, oRole, oName) => {
              if (iArea === "cocina" || iArea === "barra") return iArea;
              const r = (oRole || "").toLowerCase();
              if (r === "cocina" || r === "barra") return r;
              const n = (oName || "").toLowerCase();
              if (n.includes('eduardo') || n.includes('abadedu38') || n.includes('andrea') || n.includes('naty')) return 'cocina';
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
                 id: i.id || `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, 
                 area: finalArea, 
                 createdByRole: order.createdByRole || "unknown", 
                 createdByName: order.createdByName || "unknown", 
                 addedAt: new Date().toISOString(),
              };
            });
            const newItems = validatedItems;"""

new_logic = """        const resolveArea = (iArea, oRole, oName) => {
          if (iArea === "cocina" || iArea === "barra") return iArea;
          const r = (oRole || "").toLowerCase();
          if (r === "cocina" || r === "barra") return r;
          const n = (oName || "").toLowerCase();
          if (n.includes('eduardo') || n.includes('abadedu38') || n.includes('andrea') || n.includes('naty')) return 'cocina';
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
             id: i.id || `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, 
             area: finalArea, 
             createdByRole: order.createdByRole || "unknown", 
             createdByName: order.createdByName || "unknown", 
             addedAt: new Date().toISOString(),
          };
        });

        if (existingDocSnap) {
          const docRef = doc(db, "purchases", existingDocSnap.id);
          
          await runTransaction(db, async (transaction) => {
            const freshDoc = await transaction.get(docRef);
            if (!freshDoc.exists()) {
              throw new Error("El pedido fue eliminado antes de consolidarlo.");
            }
            
            const existingData = freshDoc.data();
            if (existingData.status !== "Pendiente") {
              throw new Error("El pedido ya no está Pendiente.");
            }
            const nowTime = Date.now();
            
            const newItems = validatedItems;"""

if old_logic in content:
    with open('src/context/InventoryContext.jsx', 'w') as f:
        f.write(content.replace(old_logic, new_logic))
    print("Replaced successfully")
else:
    print("Old logic not found")
