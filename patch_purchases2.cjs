const fs = require('fs');
let content = fs.readFileSync('src/screens/PurchasesScreen.jsx', 'utf8');

const useInventoryTarget = `const { inventory, purchases, addPurchase, addPurchaseOrder, addPurchaseOrderMessage, addPurchaseOrderIssueMessage, updatePurchaseOrder, receiveItemsInOrder, addPurchaseOrderIncident, deletePurchaseOrder, deleteAllPurchaseOrders } = useInventory();`;
const useInventoryReplacement = `const { inventory, purchases, addPurchase, addPurchaseOrder, addPurchaseOrderMessage, addPurchaseOrderIssueMessage, resolvePurchaseOrderIssue, updatePurchaseOrder, receiveItemsInOrder, addPurchaseOrderIncident, deletePurchaseOrder, deleteAllPurchaseOrders } = useInventory();`;
if (content.includes(useInventoryTarget)) {
  content = content.replace(useInventoryTarget, useInventoryReplacement);
}

const stateTarget = `const [activeIssueReply, setActiveIssueReply] = useState({ orderId: null, itemId: null, itemName: null });
  const [issueReplyText, setIssueReplyText] = useState("");`;
const stateReplacement = `const [activeIssueReply, setActiveIssueReply] = useState({ orderId: null, itemId: null, itemName: null });
  const [issueReplyText, setIssueReplyText] = useState("");
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);`;
if (content.includes(stateTarget)) {
  content = content.replace(stateTarget, stateReplacement);
}

const itemRenderTarget = `                    {/* Issues / Novedades para este item */}
                    {(() => {
                      const itemMessages = (item.issueMessages || []).filter(msg => msg.itemId === i.id);
                      const isResolved = itemMessages.length > 0 && itemMessages[itemMessages.length - 1].type === 'resolved';
                      const isReplying = activeIssueReply.orderId === item.id && activeIssueReply.itemId === i.id;
                      
                      return (
                        <View style={{ paddingLeft: 24, marginTop: 4, marginBottom: 8 }}>
                          {itemMessages.map(msg => (
                            <View key={msg.id} style={{ marginBottom: 4 }}>
                              {msg.type === 'resolved' ? (
                                <Text style={{ color: '#16a34a', fontWeight: 'bold', fontSize: 11, marginTop: 4 }}>🟢 RESUELTO</Text>
                              ) : (
                                <View style={{ backgroundColor: 'rgba(0,0,0,0.02)', padding: 6, borderRadius: 6 }}>
                                  <Text style={{ fontSize: 10, color: '#6b7280', fontWeight: 'bold' }}>
                                    {msg.createdByName} · {msg.createdByRole} · {new Date(msg.createdAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                                  </Text>
                                  <Text style={{ fontSize: 12, color: '#374151', marginTop: 2 }}>"{msg.texto}"</Text>
                                </View>
                              )}
                            </View>
                          ))}
                          
                          {!isResolved && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                              {!isReplying ? (
                                <>
                                  <TouchableOpacity 
                                    onPress={() => setActiveIssueReply({ orderId: item.id, itemId: i.id, itemName: i.name })}
                                    style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff3cd', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, marginRight: 8, borderWidth: 1, borderColor: '#ffe69c' }}
                                  >
                                    <Text style={{ fontSize: 11, color: '#856404', fontWeight: 'bold' }}>⚠️ Novedad</Text>
                                  </TouchableOpacity>
                                  {itemMessages.length > 0 && (
                                    <TouchableOpacity 
                                      onPress={() => addPurchaseOrderIssueMessage(item.id, i.id, i.name, "", "resolved")}
                                      style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#d1fae5', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: '#a7f3d0' }}
                                    >
                                      <Text style={{ fontSize: 11, color: '#065f46', fontWeight: 'bold' }}>✓ Resolver</Text>
                                    </TouchableOpacity>
                                  )}
                                </>
                              ) : (
                                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                                  <TextInput
                                    style={{ flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d1d5db', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12 }}
                                    placeholder="Escribe el problema o respuesta..."
                                    value={issueReplyText}
                                    onChangeText={setIssueReplyText}
                                    autoFocus
                                  />
                                  <TouchableOpacity 
                                    onPress={async () => {
                                      if (issueReplyText.trim()) {
                                        await addPurchaseOrderIssueMessage(item.id, i.id, i.name, issueReplyText.trim(), "message");
                                        setIssueReplyText("");
                                        setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                      }
                                    }}
                                    style={{ marginLeft: 6, backgroundColor: '#3b82f6', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4 }}
                                  >
                                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>Enviar</Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity 
                                    onPress={() => {
                                      setIssueReplyText("");
                                      setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                    }}
                                    style={{ marginLeft: 6, backgroundColor: '#e5e7eb', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4 }}
                                  >
                                    <Text style={{ color: '#4b5563', fontSize: 11, fontWeight: 'bold' }}>X</Text>
                                  </TouchableOpacity>
                                </View>
                              )}
                            </View>
                          )}
                        </View>
                      );
                    })()}`;

const itemRenderReplacement = `                    {/* Issues / Novedades para este item */}
                    {(() => {
                      const itemMessages = (item.issueMessages || []).filter(msg => msg.itemId === i.id && (!msg.type || msg.type !== 'resolved'));
                      const itemStatus = item.issueStatus?.[i.id];
                      const isResolved = itemStatus?.status === 'resolved';
                      const isReplying = activeIssueReply.orderId === item.id && activeIssueReply.itemId === i.id;
                      
                      return (
                        <View style={{ paddingLeft: 24, marginTop: 4, marginBottom: 8 }}>
                          {itemMessages.map(msg => (
                            <View key={msg.id} style={{ marginBottom: 4 }}>
                              <View style={{ backgroundColor: 'rgba(0,0,0,0.02)', padding: 6, borderRadius: 6 }}>
                                <Text style={{ fontSize: 10, color: '#6b7280', fontWeight: 'bold' }}>
                                  {msg.createdByName} · {msg.createdByRole} · {new Date(msg.createdAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                                </Text>
                                <Text style={{ fontSize: 12, color: '#374151', marginTop: 2 }}>"{msg.texto}"</Text>
                              </View>
                            </View>
                          ))}
                          
                          {isResolved && (
                            <Text style={{ color: '#16a34a', fontWeight: 'bold', fontSize: 11, marginTop: 4 }}>🟢 RESUELTO</Text>
                          )}
                          
                          {!isResolved && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                              {!isReplying ? (
                                <>
                                  <TouchableOpacity 
                                    onPress={() => setActiveIssueReply({ orderId: item.id, itemId: i.id, itemName: i.name })}
                                    style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff3cd', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, marginRight: 8, borderWidth: 1, borderColor: '#ffe69c' }}
                                  >
                                    <Text style={{ fontSize: 11, color: '#856404', fontWeight: 'bold' }}>⚠️ Novedad</Text>
                                  </TouchableOpacity>
                                  {itemMessages.length > 0 && (
                                    <TouchableOpacity 
                                      onPress={async () => {
                                        if (isSubmittingIssue) return;
                                        setIsSubmittingIssue(true);
                                        try {
                                          await resolvePurchaseOrderIssue(item.id, i.id);
                                        } finally {
                                          setIsSubmittingIssue(false);
                                        }
                                      }}
                                      disabled={isSubmittingIssue}
                                      style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#d1fae5', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: '#a7f3d0', opacity: isSubmittingIssue ? 0.5 : 1 }}
                                    >
                                      <Text style={{ fontSize: 11, color: '#065f46', fontWeight: 'bold' }}>✓ Resolver</Text>
                                    </TouchableOpacity>
                                  )}
                                </>
                              ) : (
                                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                                  <TextInput
                                    style={{ flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d1d5db', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12 }}
                                    placeholder="Escribe el problema o respuesta..."
                                    value={issueReplyText}
                                    onChangeText={setIssueReplyText}
                                    autoFocus
                                    editable={!isSubmittingIssue}
                                  />
                                  <TouchableOpacity 
                                    onPress={async () => {
                                      if (issueReplyText.trim() && !isSubmittingIssue) {
                                        setIsSubmittingIssue(true);
                                        try {
                                          const msgId = 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6);
                                          const createdAt = new Date().toISOString();
                                          await addPurchaseOrderIssueMessage(msgId, createdAt, item.id, i.id, i.name, issueReplyText.trim(), role);
                                          setIssueReplyText("");
                                          setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                        } finally {
                                          setIsSubmittingIssue(false);
                                        }
                                      }
                                    }}
                                    disabled={isSubmittingIssue}
                                    style={{ marginLeft: 6, backgroundColor: '#3b82f6', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4, opacity: isSubmittingIssue ? 0.5 : 1 }}
                                  >
                                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>Enviar</Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity 
                                    onPress={() => {
                                      if (!isSubmittingIssue) {
                                        setIssueReplyText("");
                                        setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                      }
                                    }}
                                    disabled={isSubmittingIssue}
                                    style={{ marginLeft: 6, backgroundColor: '#e5e7eb', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4, opacity: isSubmittingIssue ? 0.5 : 1 }}
                                  >
                                    <Text style={{ color: '#4b5563', fontSize: 11, fontWeight: 'bold' }}>X</Text>
                                  </TouchableOpacity>
                                </View>
                              )}
                            </View>
                          )}
                        </View>
                      );
                    })()}`;

if (content.includes(itemRenderTarget)) {
  content = content.replace(itemRenderTarget, itemRenderReplacement);
} else {
  console.log("Error: Target block not found in PurchasesScreen.jsx!");
}

fs.writeFileSync('src/screens/PurchasesScreen.jsx', content);
console.log("Patched PurchasesScreen UI properly");
