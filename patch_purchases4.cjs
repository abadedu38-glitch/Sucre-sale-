const fs = require('fs');
let content = fs.readFileSync('src/screens/PurchasesScreen.jsx', 'utf8');

const enviarTargetOld = `if (!pendingMsgIdRef.current) {
                                            pendingMsgIdRef.current = 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6);
                                          }
                                          const msgId = pendingMsgIdRef.current;
                                          const createdAt = new Date().toISOString();
                                          await addPurchaseOrderIssueMessage(msgId, createdAt, item.id, i.id, i.name, issueReplyText.trim(), role);`;

const enviarTargetNew = `if (!pendingMsgIdRef.current) {
                                            pendingMsgIdRef.current = {
                                              id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6),
                                              createdAt: new Date().toISOString()
                                            };
                                          }
                                          const msgId = pendingMsgIdRef.current.id;
                                          const createdAt = pendingMsgIdRef.current.createdAt;
                                          await addPurchaseOrderIssueMessage(msgId, createdAt, item.id, i.id, i.name, issueReplyText.trim(), role);`;

if (content.includes(enviarTargetOld)) {
  content = content.replace(enviarTargetOld, enviarTargetNew);
  console.log("Patched PurchasesScreen retry idempotency (createdAt)");
}

const openNovedadOld = `pendingMsgIdRef.current = 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6);`;
const openNovedadNew = `pendingMsgIdRef.current = {
                                        id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6),
                                        createdAt: new Date().toISOString()
                                      };`;

if (content.includes(openNovedadOld)) {
  content = content.replace(openNovedadOld, openNovedadNew);
}

fs.writeFileSync('src/screens/PurchasesScreen.jsx', content);
