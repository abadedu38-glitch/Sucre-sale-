const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

const oldKPI = `<View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Text style={{ fontSize: 14, color: '#333' }}>Pedidos Completos:</Text>
                        <Text style={{ fontWeight: 'bold', fontSize: 18, color: '#333' }}>
                          {kpi.completosPct}%
                        </Text>
                      </View>
                      
                      <Text style={{ fontSize: 12, color: '#999', marginBottom: 8 }}>
                        {kpi.pedidosCompletos} de {kpi.totalPedidosRecibidos} pedidos sin incidencias
                      </Text>`;

const newKPI = `<View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ fontSize: 14, color: '#333' }}>Cumplimiento Real:</Text>
                        <Text style={{ fontWeight: 'bold', fontSize: 18, color: '#333' }}>
                          {kpi.completosPct}%
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11, color: '#999', marginBottom: 12 }}>
                        {kpi.pedidosCompletos} de {kpi.totalPedidosRecibidos} sin incidencias
                      </Text>

                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ fontSize: 14, color: '#333' }}>Cumplimiento Justificado:</Text>
                        <Text style={{ fontWeight: 'bold', fontSize: 18, color: '#4CAF50' }}>
                          {kpi.justificadosPct}%
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11, color: '#999', marginBottom: 12 }}>
                        {kpi.pedidosCompletosJustificados} de {kpi.totalPedidosRecibidos} (con autorizadas)
                      </Text>`;

code = code.replace(oldKPI, newKPI);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched KPI UI!");
