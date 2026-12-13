const fs = require('fs');
let content = fs.readFileSync('src/screens/PurchasesScreen.jsx', 'utf8');

// 1. Add useRef
const stateTarget = `const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);`;
const stateReplacement = `const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);
  const pendingMsgIdRef = React.useRef(null);`;

if (content.includes(stateTarget) && !content.includes('pendingMsgIdRef')) {
  content = content.replace(stateTarget, stateReplacement);
}

// 2. Fix the "⚠️ Novedad" button to initialize the ID
const openNovedadTarget = `onPress={() => setActiveIssueReply({ orderId: item.id, itemId: i.id, itemName: i.name })}`;
const openNovedadReplacement = `onPress={() => {
                                      pendingMsgIdRef.current = 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6);
                                      setActiveIssueReply({ orderId: item.id, itemId: i.id, itemName: i.name });
                                    }}`;
if (content.includes(openNovedadTarget)) {
  content = content.replace(openNovedadTarget, openNovedadReplacement);
}

// 3. Fix the Enviar button
const enviarTarget = `onPress={async () => {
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
                                    }}`;

const enviarReplacement = `onPress={async () => {
                                      if (issueReplyText.trim() && !isSubmittingIssue) {
                                        setIsSubmittingIssue(true);
                                        try {
                                          if (!pendingMsgIdRef.current) {
                                            pendingMsgIdRef.current = 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2,6);
                                          }
                                          const msgId = pendingMsgIdRef.current;
                                          const createdAt = new Date().toISOString();
                                          await addPurchaseOrderIssueMessage(msgId, createdAt, item.id, i.id, i.name, issueReplyText.trim(), effectiveArea);
                                          
                                          // Only clear on absolute success
                                          pendingMsgIdRef.current = null;
                                          setIssueReplyText("");
                                          setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                        } catch (e) {
                                          console.error("Failed to send issue message:", e);
                                        } finally {
                                          setIsSubmittingIssue(false);
                                        }
                                      }
                                    }}`;

if (content.includes(enviarTarget)) {
  content = content.replace(enviarTarget, enviarReplacement);
}

// 4. Fix the Cancelar button (X)
const cancelTarget = `onPress={() => {
                                      if (!isSubmittingIssue) {
                                        setIssueReplyText("");
                                        setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                      }
                                    }}`;

const cancelReplacement = `onPress={() => {
                                      if (!isSubmittingIssue) {
                                        pendingMsgIdRef.current = null;
                                        setIssueReplyText("");
                                        setActiveIssueReply({ orderId: null, itemId: null, itemName: null });
                                      }
                                    }}`;

if (content.includes(cancelTarget)) {
  content = content.replace(cancelTarget, cancelReplacement);
}

fs.writeFileSync('src/screens/PurchasesScreen.jsx', content);
console.log("Patched PurchasesScreen logic");
