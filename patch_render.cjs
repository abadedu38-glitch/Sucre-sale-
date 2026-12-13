const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

const oldRenderItem = `return (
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
            );`;

const newRenderItem = `return (
              <TouchableOpacity 
                style={[styles.inciRow, index === 0 ? styles.inciRowFirst : null, item.justificacion ? { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' } : null]}
                onPress={() => navigation.navigate("Pedidos", { highlightOrderId: item.pedidoId })}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={{ fontSize: 14 }}>{icon}</Text>
                      <Text style={styles.inciTitle}> {dateStr} - {actionText}</Text>
                    </View>
                    <Text style={styles.inciProduct} numberOfLines={1}>{item.name} | {item.supplier}</Text>
                    <Text style={styles.inciFooter}>Rol: {item.isBarra ? 'BARRA' : 'COCINA'} | Recibido: {item.rTimeStr}</Text>
                    
                    {item.justificacion && (
                      <View style={{ marginTop: 8, padding: 8, backgroundColor: '#dcfce7', borderRadius: 6, marginLeft: 22 }}>
                        <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#166534' }}>✅ Justificado por: {item.justificacion.por}</Text>
                        <Text style={{ fontSize: 11, color: '#166534', marginTop: 2 }}>Motivo: {item.justificacion.motivo}</Text>
                        {item.justificacion.notas ? <Text style={{ fontSize: 11, color: '#15803d', marginTop: 2 }}>Notas: {item.justificacion.notas}</Text> : null}
                      </View>
                    )}
                  </View>
                  
                  {!item.justificacion && isJustificador && (
                     <TouchableOpacity 
                       style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#0038A8', borderRadius: 6, alignSelf: 'center' }}
                       onPress={() => handleOpenJustificar(item)}
                     >
                       <Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>Justificar</Text>
                     </TouchableOpacity>
                  )}
                </View>
              </TouchableOpacity>
            );`;

code = code.replace(oldRenderItem, newRenderItem);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched list item!");
