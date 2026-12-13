const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

const simulateButtonCode = `
  const handleSimulate = async () => {
    try {
      const pendingPurchases = purchases.filter(p => p.status === "Pendiente");
      if (pendingPurchases.length === 0) {
        alert("Crea algunos pedidos primero (en estado Pendiente) para simular su recepción.");
        return;
      }
      
      alert("Simulando recepción de " + pendingPurchases.length + " pedidos...");
      
      // Update them
      // Note: we can't easily call updatePurchaseOrder in a loop perfectly without passing the right context, but we have access to it!
      // Actually, we don't have updatePurchaseOrder in the destructured useInventory() in Dashboard!
      // Let's add it.
    } catch(e) {
      console.error(e);
    }
  };
`;

// I will just add updatePurchaseOrder to the useInventory destructuring
code = code.replace(
  'const { inventory, recipes, purchases, addPurchase, addPurchaseOrder } = useInventory();',
  'const { inventory, recipes, purchases, addPurchase, addPurchaseOrder, updatePurchaseOrder } = useInventory();'
);

const simulateFunc = `
  const handleSimulate = async () => {
    try {
      const pendingPurchases = purchases.filter(p => p.status === "Pendiente");
      if (pendingPurchases.length === 0) {
        alert("⚠️ No tienes compras Pendientes. Ve a Pedidos, crea 1 o 2 compras, y vuelve a presionar este botón para simular su recepción y ver el Dashboard en acción.");
        return;
      }
      
      for (let i = 0; i < pendingPurchases.length; i++) {
        const p = pendingPurchases[i];
        
        // Simular que algunos llegan completos y otros con faltantes
        const isComplete = i % 2 === 0; 
        
        const updatedItems = p.items.map((item, idx) => {
           const qty = Number(item.orderedQty) || 1;
           const received = (isComplete || idx !== 0) ? qty : Math.max(0, qty - 1);
           const diff = received - qty;
           
           let estado = "COMPLETO";
           if (diff < 0) estado = "INCOMPLETO";
           if (diff > 0) estado = "SOBRANTE";
           
           return {
             ...item,
             receivedQty: received,
             estado,
             diferencia: diff
           };
        });
        
        const finalStatus = isComplete ? "Completado" : "Recibido con Incidencia";
        
        const extraPayload = {
          received: true,
          receivedAt: new Date(), // using JS date, context will handle or we can just pass it
          receivedBy: "Simulador",
          receivedByName: "Simulador Demo"
        };
        
        await updatePurchaseOrder(p.id, finalStatus, updatedItems, "Recepción simulada automáticamente", undefined, extraPayload);
      }
      
      alert("✅ ¡Simulación completada! Se han recibido los pedidos pendientes. Revisa el Dashboard.");
    } catch(e) {
      alert("Error: " + e.message);
    }
  };
`;

code = code.replace('const [timeRange, setTimeRange] = useState("Diario");', 'const [timeRange, setTimeRange] = useState("Diario");\n' + simulateFunc);

const simulateUI = `
      <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20}}>
        <Text style={[styles.title, {marginBottom: 0}]}>Dashboard de Control</Text>
        <TouchableOpacity style={{backgroundColor: '#8b5cf6', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8}} onPress={handleSimulate}>
          <Text style={{color: '#fff', fontWeight: 'bold', fontSize: 12}}>🚀 Simular Recepción</Text>
        </TouchableOpacity>
      </View>
`;

code = code.replace('<Text style={styles.title}>Dashboard de Control</Text>', simulateUI);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched simulate button");
