const fs = require('fs');
let content = fs.readFileSync('src/context/InventoryContext.jsx', 'utf8');

const oldFuncRegex = /const addPurchaseOrderIssueMessage = async [\s\S]*?const addPurchaseOrderMessage = async/m;

const newFuncStr = `const addPurchaseOrderIssueMessage = async (msgId, createdAt, orderId, itemId, itemName, text, targetArea) => {
    try {
      const currentUserData = usersList.find(u => u.email.toLowerCase() === user.email.toLowerCase());
      const roleStr = currentUserData?.role || role || "Usuario";
      
      const message = {
        id: msgId,
        itemId: itemId,
        texto: text.trim(),
        createdBy: user.email,
        createdByName: user.displayName || currentUserData?.name || user.email.split('@')[0],
        createdByRole: roleStr,
        createdAt: createdAt
      };
      
      await updateDoc(doc(db, "purchases", String(orderId)), {
        issueMessages: arrayUnion(message)
      });
      
      let targetRole = "bodega";
      if (roleStr.toLowerCase() === "bodega") {
        targetRole = targetArea === "barra" ? "barra" : "cocina";
      }
      
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : "";
        fetch("/api/notifications/issue", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": \`Bearer \${token}\` },
          body: JSON.stringify({ orderId, itemName, text, targetRole })
        }).catch(err => console.warn("Failed to request push notification:", err));
      } catch (tokenErr) {
        console.warn("Failed to get auth token for issue push:", tokenErr);
      }
    } catch (err) {
      console.error("Error adding purchase order issue message:", err);
      throw err;
    }
  };

  const resolvePurchaseOrderIssue = async (orderId, itemId) => {
    try {
      const currentUserData = usersList.find(u => u.email.toLowerCase() === user.email.toLowerCase());
      const resolvedByName = user.displayName || currentUserData?.name || user.email.split('@')[0];
      
      await updateDoc(doc(db, "purchases", String(orderId)), {
        [\`issueStatus.\${itemId}\`]: {
          status: "resolved",
          resolvedAt: new Date().toISOString(),
          resolvedBy: user.email,
          resolvedByName: resolvedByName
        }
      });
    } catch (err) {
      console.error("Error resolving issue:", err);
      throw err;
    }
  };

  const addPurchaseOrderMessage = async`;

if (oldFuncRegex.test(content)) {
  content = content.replace(oldFuncRegex, newFuncStr);
} else {
  console.log("Could not find addPurchaseOrderIssueMessage in InventoryContext.jsx");
}

const contextExportTarget = `addPurchaseOrderIssueMessage,`;
const contextExportReplacement = `addPurchaseOrderIssueMessage,
        resolvePurchaseOrderIssue,`;
if (content.includes(contextExportTarget) && !content.includes('resolvePurchaseOrderIssue,')) {
  content = content.replace(contextExportTarget, contextExportReplacement);
}

fs.writeFileSync('src/context/InventoryContext.jsx', content);
console.log("Patched InventoryContext functions");
