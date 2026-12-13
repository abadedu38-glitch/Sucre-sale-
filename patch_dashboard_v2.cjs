const fs = require('fs');

let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

// Replace fulfillmentStats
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
    
    // Para Semanal: últimos 7 días
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6); 
    
    // Para Mensual: mes actual
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    (purchases || []).forEach((p) => {
      // Ignorar pedidos "Pendiente"
      if (p.status === "Pendiente") return;

      // Determinar la fecha de recepción (corte)
      let rDate;
      if (p.receivedAt) {
        rDate = typeof p.receivedAt.toDate === 'function' ? p.receivedAt.toDate() : new Date(p.receivedAt);
      } else {
        rDate = new Date(p.date || p.createdAt || now);
      }

      let inRange = false;
      if (timeRange === "Diario" && rDate >= startOfToday) inRange = true;
      else if (timeRange === "Semanal" && rDate >= startOfWeek) inRange = true;
      else if (timeRange === "Mensual" && rDate >= startOfMonth) inRange = true;

      if (!inRange) return;

      totalPedidosRecibidos++;
      if (p.status === "Completado") {
         pedidosCompletos++;
      }

      // Calculate time
      let cDate = p.createdAt ? (typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt)) : new Date(p.date);
      if (rDate && cDate && rDate >= cDate) {
         let diffMins = (rDate - cDate) / (1000 * 60);
         totalTimeMins += diffMins;
         pedidosConTiempo++;
      }

      (p.items || []).forEach((item) => {
        // Encontrar categoría en inventario
        const invItem = inventory.find(i => String(i.id) === String(item.ingredientId));
        const category = (invItem?.category || "").toLowerCase();
        const isBarra = category.includes("barra") || category.includes("bebida") || category.includes("licor");

        const ordered = item.orderedQty || 1;
        const received = item.receivedQty || 0;
        const itemFillRate = Math.min(1, received / ordered); // Cap at 100% per item for fair average

        if (isBarra) {
          barraCount++;
          barraFulfillment += itemFillRate;
        } else {
          cocinaCount++;
          cocinaFulfillment += itemFillRate;
        }

        // Incidencias
        if (received !== ordered) {
           totalIncidencias++;
           let sup = p.supplier || "Desconocido";
           supplierFaltas[sup] = (supplierFaltas[sup] || 0) + 1;
        }
      });
    });

    const barraAvg = barraCount > 0 ? Math.round((barraFulfillment / barraCount) * 100) : (totalPedidosRecibidos > 0 ? 0 : 0);
    const cocinaAvg = cocinaCount > 0 ? Math.round((cocinaFulfillment / cocinaCount) * 100) : (totalPedidosRecibidos > 0 ? 0 : 0);
    const allCount = barraCount + cocinaCount;
    const allAvg = allCount > 0 ? Math.round(((barraFulfillment + cocinaFulfillment) / allCount) * 100) : 0;
    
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
        incidenciasCount: totalIncidencias,
        incidenciasPct: allCount > 0 ? Math.round((totalIncidencias / allCount) * 100) : 0,
        topSupplier: topFaltaSup,
        avgTime: avgTimeStr
      }
    };
  }, [purchases, inventory, timeRange]);`;

const oldFulfillmentRegex = /const fulfillmentStats = React\.useMemo\(\(\) => \{[\s\S]*?\}, \[purchases, inventory, timeRange\]\);/;
code = code.replace(oldFulfillmentRegex, newFulfillmentStats);

// Replace incidencias
const newIncidencias = `  const incidencias = React.useMemo(() => {
    const list = [];
    (purchases || []).forEach((p) => {
      const isPedidoPendiente = p.status === "Pendiente";

      p.items?.forEach((item) => {
        if (isPedidoPendiente && !item.isPreviousPending) return;

        let diff = 0;
        let estado = "COMPLETO";

        if (item.diferencia !== undefined) {
          diff = item.diferencia;
          estado = item.estado || "COMPLETO";
        } else {
          diff = (item.receivedQty || 0) - (item.orderedQty || 0);
          if (diff < 0) estado = "INCOMPLETO";
          else if (diff > 0) estado = "SOBRANTE";
        }

        if (isPedidoPendiente && item.isPreviousPending && diff < 0) {
          estado = "REZAGADO (NO COMPRADO)";
        }

        if (diff !== 0) {
          let cRole = item.createdByRole || p.createdByRole || "Desconocido";
          let cName = item.createdByName || p.createdByName || "";
          cRole = getCorrectRole(cName, cRole);
          
          const invItem = inventory.find(i => String(i.id) === String(item.ingredientId));
          const category = (invItem?.category || "").toLowerCase();
          const isBarra = category.includes("barra") || category.includes("bebida") || category.includes("licor");

          let rTimeStr = "N/A";
          if (p.receivedAt) {
             let rDate = typeof p.receivedAt.toDate === 'function' ? p.receivedAt.toDate() : new Date(p.receivedAt);
             let cDate = p.createdAt ? (typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt)) : new Date(p.date);
             let diffMins = (rDate - cDate) / (1000 * 60);
             if (diffMins > 0) {
                let h = Math.floor(diffMins / 60);
                let m = Math.round(diffMins % 60);
                rTimeStr = h > 0 ? (m > 0 ? \`\${h}h \${m}m\` : \`\${h}h\`) : \`\${m}m\`;
             }
          }

          list.push({
            id: \`\${p.id}-\${item.id}\`,
            pedidoId: p.id,
            supplier: p.supplier,
            date: p.date,
            createdByRole: cRole,
            createdByName: item.createdByName || p.createdByName || "Usuario",
            name: item.name,
            orderedQty: item.orderedQty,
            receivedQty: item.receivedQty,
            unit: item.unit,
            estado,
            diferencia: diff,
            isPreviousPending: item.isPreviousPending,
            isBarra,
            rTimeStr
          });
        }
      });
    });
    return list.sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [purchases, inventory]);`;

const oldIncidenciasRegex = /const incidencias = React\.useMemo\(\(\) => \{[\s\S]*?\}, \[purchases\]\);/;
code = code.replace(oldIncidenciasRegex, newIncidencias);

// Also ScrollView instead of View for main container
// No, let's keep View to preserve flex: 1 for the FlatList, we will just wrap the top content in ScrollView.
const uiReplacement = `    <View style={styles.container}>
      <Text style={styles.title}>Dashboard de Control</Text>
      
      <View style={{flex: 1}}>
        <FlatList
          ListHeaderComponent={
            <View>
              <Text style={styles.sectionTitle}>📊 Estado Operacional</Text>
              <View style={styles.executiveBlock}>
                <View style={styles.execRow}>
                  <TouchableOpacity style={styles.execStat} onPress={handleOpenLowStock}>
                    <Text style={styles.execStatTitle}>Por Reponer</Text>
                    <Text style={styles.execStatValue}>{lowStockItems.length} <Text style={{fontSize: 20}}>{lowStockItems.length > 0 ? '⚠️' : '✅'}</Text></Text>
                    <Text style={styles.execStatSub}>insumos bajo mínimo</Text>
                  </TouchableOpacity>
                  <View style={styles.execDivider} />
                  <View style={styles.execStat}>
                    <Text style={styles.execStatTitle}>Producción</Text>
                    <Text style={styles.execStatValue}>{pendingProductions} <Text style={{fontSize: 20}}>{pendingProductions > 0 ? '⚠️' : '✅'}</Text></Text>
                    <Text style={styles.execStatSub}>tareas pendientes</Text>
                  </View>
                  <View style={styles.execDivider} />
                  <View style={styles.execStat}>
                    <Text style={styles.execStatTitle}>Activos</Text>
                    <Text style={styles.execStatValue}>{recipes.length} <Text style={{fontSize: 20}}>📋</Text></Text>
                    <Text style={styles.execStatSub}>platos activos</Text>
                  </View>
                </View>
              </View>

              <View style={styles.executiveBlock}>
                <View style={styles.fulfillmentHeader}>
                  <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>📈 Tasa de Cumplimiento</Text>
                  <View style={styles.timeRangeTabs}>
                    {['Diario', 'Semanal', 'Mensual'].map(tab => (
                      <TouchableOpacity 
                        key={tab} 
                        style={[styles.timeTab, timeRange === tab && styles.timeTabActive]}
                        onPress={() => setTimeRange(tab)}
                      >
                        <Text style={[styles.timeTabText, timeRange === tab && styles.timeTabTextActive]}>{tab}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {fulfillmentStats.hasData ? (
                  <View style={styles.barsContainer}>
                    <View style={styles.barRow}>
                      <Text style={styles.barLabel}>COCINA</Text>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: \`\${fulfillmentStats.cocina.avg}%\`, backgroundColor: fulfillmentStats.cocina.avg >= 90 ? '#10b981' : fulfillmentStats.cocina.avg >= 70 ? '#f59e0b' : '#ef4444' }]} />
                      </View>
                      <Text style={styles.barValue}>{fulfillmentStats.cocina.avg}%</Text>
                    </View>
                    
                    <View style={styles.barRow}>
                      <Text style={styles.barLabel}>BARRA</Text>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: \`\${fulfillmentStats.barra.avg}%\`, backgroundColor: fulfillmentStats.barra.avg >= 90 ? '#10b981' : fulfillmentStats.barra.avg >= 70 ? '#f59e0b' : '#ef4444' }]} />
                      </View>
                      <Text style={styles.barValue}>{fulfillmentStats.barra.avg}%</Text>
                    </View>
                    
                    <View style={styles.barRow}>
                      <Text style={styles.barLabel}>PROMEDIO</Text>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: \`\${fulfillmentStats.promedio}%\`, backgroundColor: '#3b82f6' }]} />
                      </View>
                      <Text style={styles.barValue}>{fulfillmentStats.promedio}%</Text>
                    </View>
                  </View>
                ) : (
                  <Text style={styles.noDataText}>No hay recepciones registradas para este periodo.</Text>
                )}
              </View>

              <Text style={styles.sectionTitle}>🛒 Desempeño de Compras</Text>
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
              </View>

              <Text style={styles.sectionTitle}>⚠️ Incidencias Pendientes ({incidencias.length})</Text>
            </View>
          }
          data={incidencias}
          keyExtractor={(i) => i.id}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <Text style={{ textAlign: "center", color: "#6b7280", marginTop: 20 }}>No hay incidencias reportadas.</Text>
          }
          contentContainerStyle={{ paddingBottom: 100 }}
          renderItem={({ item, index }) => {
            let icon = '🔴';
            let actionText = 'REZAGADO';
            if (!item.isPreviousPending) {
              if (item.diferencia < 0) {
                icon = '🟠';
                actionText = \`FALTA \${Math.abs(item.diferencia)} \${item.unit}\`;
              } else {
                icon = '🟡';
                actionText = \`SOBRANTE \${item.diferencia} \${item.unit}\`;
              }
            }
            
            let d = new Date(item.date);
            let dateStr = d.getDate() + ' ' + d.toLocaleString('es-ES', { month: 'short' });
            
            return (
              <TouchableOpacity 
                style={[styles.inciRow, index === 0 ? styles.inciRowFirst : null]}
                onPress={() => navigation.navigate("Pedidos", { highlightOrderId: item.pedidoId })}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                  <Text style={{ fontSize: 14 }}>{icon}</Text>
                  <Text style={styles.inciTitle}> {dateStr} - {actionText}</Text>
                </View>
                <Text style={styles.inciProduct} numberOfLines={1}>{item.name} | {item.supplier}</Text>
                <Text style={styles.inciFooter}>Rol: {item.isBarra ? 'BARRA' : 'COCINA'} | Recibido: {item.rTimeStr}</Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* MODAL: STOCK BAJO */}
`;

const oldUIRegex = /<View style=\{styles\.container\}>\s*<Text style=\{styles\.title\}>Dashboard de Control<\/Text>[\s\S]*?\{\/\* MODAL: STOCK BAJO \*\/\}/;
code = code.replace(oldUIRegex, uiReplacement);

// Add styles
const newStyles = `
  executiveBlock: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: "#000",
    shadowOpacity: 0.02,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 1,
  },
  execRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  execStat: {
    flex: 1,
    alignItems: 'center'
  },
  execDivider: {
    width: 1,
    height: '60%',
    backgroundColor: '#e2e8f0'
  },
  execStatTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#64748b',
    marginBottom: 8
  },
  execStatValue: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0f172a',
    marginBottom: 4
  },
  execStatSub: {
    fontSize: 11,
    color: '#94a3b8',
    textAlign: 'center'
  },
  barsContainer: {
    marginTop: 16,
    gap: 12
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  barLabel: {
    width: 75,
    fontSize: 11,
    fontWeight: 'bold',
    color: '#334155'
  },
  barTrack: {
    flex: 1,
    height: 12,
    backgroundColor: '#f1f5f9',
    borderRadius: 6,
    overflow: 'hidden'
  },
  barFill: {
    height: '100%',
    borderRadius: 6
  },
  barValue: {
    width: 40,
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1e293b',
    textAlign: 'right'
  },
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9'
  },
  kpiLabel: {
    fontSize: 14,
    color: '#475569'
  },
  kpiValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#0f172a'
  },
  inciRow: {
    backgroundColor: '#fff',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  inciRowFirst: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  inciTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#334155'
  },
  inciProduct: {
    fontSize: 14,
    color: '#0f172a',
    marginLeft: 22,
    marginBottom: 4,
    fontWeight: '500'
  },
  inciFooter: {
    fontSize: 12,
    color: '#64748b',
    marginLeft: 22
  },
`;

code = code.replace(/cardsContainer: \{[\s\S]*?\},/, '');
code = code.replace(/card: \{[\s\S]*?\},/, '');
code = code.replace(/cardAlert: \{[\s\S]*?\},/, '');
code = code.replace(/cardWarning: \{[\s\S]*?\},/, '');
code = code.replace(/cardSuccess: \{[\s\S]*?\},/, '');
code = code.replace(/cardTitle: \{[\s\S]*?\},/, '');
code = code.replace(/cardValue: \{[\s\S]*?\},/, '');
code = code.replace(/cardSub: \{[\s\S]*?\},/, newStyles);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched v2");
