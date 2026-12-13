const fs = require('fs');
let code = fs.readFileSync('src/screens/PurchasesScreen.jsx', 'utf8');

const helperCode = `
  const getItemArea = (item) => {
    if (item.area === "cocina" || item.area === "barra") return item.area;
    const r = (item.createdByRole || "").toLowerCase();
    if (r === "cocina" || r === "barra") return r;
    const n = (item.createdByName || "").toLowerCase();
    if (n.includes('eduardo') || n.includes('andrea') || n.includes('naty')) return 'cocina';
    if (n.includes('david') || n.includes('harold') || n.includes('michael') || n.includes('elvis')) return 'barra';
    return 'cocina';
  };

  const isItemVisibleForUser = (item) => {
    if (isAdmin) return true;
    const itemArea = getItemArea(item);
    const currentUserArea = getCorrectRole(user?.displayName || user?.email, role);
    return itemArea === currentUserArea;
  };
`;

code = code.replace(/(const isAdmin = userRole === "admin" \|\| userRole === "super_admin";)/, '$1\n' + helperCode);

code = code.replace(/order\.items\.forEach\(\(item\) => \{\n\s*const remaining = item\.orderedQty - item\.receivedQty;\n\s*if \(remaining > 0\) \{\n\s*initialReceiveData\[item\.id\] = String\(remaining\);\n\s*\}\n\s*\}\);/,
`order.items.forEach((item) => {
      if (isItemVisibleForUser(item)) {
        const remaining = item.orderedQty - item.receivedQty;
        if (remaining > 0) {
          initialReceiveData[item.id] = String(remaining);
        }
      }
    });`);

code = code.replace(/activePurchase\.items\.forEach\(\(item\) => \{\n\s*const receivingNow = parseNumber\(receiveData\[item\.id\]\);/,
`activePurchase.items.forEach((item) => {
        if (!isItemVisibleForUser(item)) return;
        const receivingNow = parseNumber(receiveData[item.id]);`);

code = code.replace(/data=\{activePurchase\.items\.filter\(\s*\(i\) => i\.receivedQty < i\.orderedQty,?\s*\)\}/,
`data={activePurchase.items.filter(
                    (i) => i.receivedQty < i.orderedQty && isItemVisibleForUser(i)
                  )}`);

fs.writeFileSync('src/screens/PurchasesScreen.jsx', code);
