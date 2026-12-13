const fs = require('fs');

let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

const newFulfillmentStats = `  const fulfillmentStats = React.useMemo(() => {
    let barraCount = 0;
    let barraFulfillment = 0;
    let cocinaCount = 0;
    let cocinaFulfillment = 0;

    let totalPedidosRecibidos = 0;
    let pedidosCompletos = 0;
    let totalIncidencias = 0;
    let supplierFaltas = {};
    let totalTimeMins = 0;
    let pedidosConTiempo = 0;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6); 
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    (purchases || []).forEach((p) => {
      if (p.status === "Pendiente") return;

      let rDate;
      if (p.receivedAt) {
        rDate = typeof p.receivedAt.toDate === 'function' ? p.receivedAt.toDate() : new Date(p.receivedAt);
      } else if (p.date) {
        rDate = new Date(p.date);
      } else if (p.createdAt) {
        rDate = typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt);
      } else {
        rDate = now;
      }

      let inRange = false;
      if (timeRange === "Diario" && rDate >= startOfToday) inRange = true;
      else if (timeRange === "Semanal" && rDate >= startOfWeek) inRange = true;
      else if (timeRange === "Mensual" && rDate >= startOfMonth) inRange = true;

      if (!inRange) return;

      totalPedidosRecibidos++;

      let cDate = p.createdAt ? (typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt)) : (p.date ? new Date(p.date) : now);
      if (rDate && cDate && rDate >= cDate) {
         let diffMins = (rDate - cDate) / (1000 * 60);
         totalTimeMins += diffMins;
         pedidosConTiempo++;
      }

      let incidenciasEnEstePedido = 0;

      (p.items || []).forEach((item) => {
        const invItem = inventory.find(i => String(i.id) === String(item.ingredientId));
        const category = (invItem?.category || "").toLowerCase();
        const isBarra = category.includes("barra") || category.includes("bebida") || category.includes("licor");

        const ordered = item.orderedQty || 1;
        const received = item.receivedQty || 0;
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
      
      // ✅ SOLO cuenta como completo si NO tiene incidencias (Fórmula Correcta)
      if (incidenciasEnEstePedido === 0) {
        pedidosCompletos++;
      }
    });

    const barraAvg = barraCount > 0 ? Math.round((barraFulfillment / barraCount) * 100) : (totalPedidosRecibidos > 0 ? 0 : 0);
    const cocinaAvg = cocinaCount > 0 ? Math.round((cocinaFulfillment / cocinaCount) * 100) : (totalPedidosRecibidos > 0 ? 0 : 0);
    const allCount = barraCount + cocinaCount;
    const allAvg = allCount > 0 ? Math.round(((barraFulfillment + cocinaFulfillment) / allCount) * 100) : 0;
    
    // Fórmula correcta global
    const pctCompletos = totalPedidosRecibidos > 0 ? Math.round((pedidosCompletos / totalPedidosRecibidos) * 100) : 0;
    
    let topFaltaSup = "N/A";
    let maxFaltas = 0;
    Object.entries(supplierFaltas).forEach(([sup, faltas]) => {
       if (faltas > maxFaltas) {
          maxFaltas = faltas;
          topFaltaSup = sup;
       }
    });

    let avgTimeStr = "N/A";
    if (pedidosConTiempo > 0) {
       let avgMins = Math.round(totalTimeMins / pedidosConTiempo);
       if (avgMins < 60) avgTimeStr = avgMins + "m";
       else {
          let h = Math.floor(avgMins / 60);
          let m = avgMins % 60;
          avgTimeStr = m > 0 ? \`\${h}h \${m}m\` : \`\${h}h\`;
       }
    }

    return {
      barra: { avg: barraAvg, count: barraCount },
      cocina: { avg: cocinaAvg, count: cocinaCount },
      promedio: allAvg,
      hasData: barraCount > 0 || cocinaCount > 0,
      kpi: {
        completosPct: pctCompletos,
        pedidosCompletos,
        totalPedidosRecibidos,
        incidenciasCount: totalIncidencias,
        incidenciasPct: allCount > 0 ? Math.round((totalIncidencias / allCount) * 100) : 0,
        topSupplier: topFaltaSup,
        avgTime: avgTimeStr
      }
    };
  }, [purchases, inventory, timeRange]);`;

const oldFulfillmentRegex = /const fulfillmentStats = React\.useMemo\(\(\) => \{[\s\S]*?\}, \[purchases, inventory, timeRange\]\);/;
code = code.replace(oldFulfillmentRegex, newFulfillmentStats);

const oldUI = `<Text style={styles.sectionTitle}>🛒 Desempeño de Compras</Text>
              <View style={styles.executiveBlock}>
                <View style={styles.kpiRow}>
                  <Text style={styles.kpiLabel}>Pedidos Completos:</Text>
                  <Text style={styles.kpiValue}>{fulfillmentStats.kpi.completosPct}%</Text>
                </View>
                <View style={styles.kpiRow}>
                  <Text style={styles.kpiLabel}>Incidencias:</Text>
                  <Text style={styles.kpiValue}>{fulfillmentStats.kpi.incidenciasCount} ({fulfillmentStats.kpi.incidenciasPct}%)</Text>
                </View>
                <View style={styles.kpiRow}>
                  <Text style={styles.kpiLabel}>Proveedor con más faltas:</Text>
                  <Text style={styles.kpiValue}>{fulfillmentStats.kpi.topSupplier}</Text>
                </View>
                <View style={[styles.kpiRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.kpiLabel}>Tiempo prom. recepción:</Text>
                  <Text style={styles.kpiValue}>{fulfillmentStats.kpi.avgTime}</Text>
                </View>
              </View>`;

const newUI = `{(() => {
                const kpi = fulfillmentStats.kpi;
                // Perfect is true if there is at least one order and 100% completion
                const isPerfect = kpi.completosPct === 100 && kpi.totalPedidosRecibidos > 0;
                
                return (
                  <View style={{
                    backgroundColor: isPerfect ? '#E8F5E9' : '#FFF3E0',
                    borderLeftWidth: 4,
                    borderLeftColor: isPerfect ? '#4CAF50' : '#FF9800',
                    padding: 16,
                    borderRadius: 8,
                    marginBottom: 24,
                    shadowColor: "#000", shadowOpacity: 0.02, shadowOffset: { width: 0, height: 2 }, shadowRadius: 4, elevation: 1
                  }}>
                    <Text style={{ fontSize: 12, color: '#666', fontWeight: 'bold' }}>
                      📊 DESEMPEÑO DE COMPRAS
                    </Text>
                    
                    <View style={{ marginTop: 12 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Text style={{ fontSize: 14, color: '#333' }}>Pedidos Completos:</Text>
                        <Text style={{ fontWeight: 'bold', fontSize: 18, color: '#333' }}>
                          {kpi.completosPct}%
                        </Text>
                      </View>
                      
                      <Text style={{ fontSize: 12, color: '#999', marginBottom: 8 }}>
                        {kpi.pedidosCompletos} de {kpi.totalPedidosRecibidos} pedidos sin incidencias
                      </Text>
                      
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ fontSize: 14, color: '#333' }}>Incidencias Totales:</Text>
                        <Text style={{ fontWeight: 'bold', color: '#FF9800' }}>
                          {kpi.incidenciasCount}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#666' }}>Proveedor con más faltas:</Text>
                        <Text style={{ fontWeight: 'bold', fontSize: 12, color: '#333' }}>
                          {kpi.topSupplier}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })()}`;

code = code.replace(oldUI, newUI);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched KPIs logic");
