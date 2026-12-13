const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'src', 'components', 'SharedCartModal.jsx');
let content = fs.readFileSync(file, 'utf8');

const target1 = `  const isAdmin = userRole === "admin" || userRole === "super_admin";`;
const replacement1 = `  const isAdmin = userRole === "admin" || userRole === "super_admin";
  const isBodega = userRole === "bodega";`;

if (content.includes(target1) && !content.includes('const isBodega')) {
  content = content.replace(target1, replacement1);
}

const handleCheckoutTarget = `  const handleCheckout = async () => {`;
const handleCheckoutReplacement = `  const handleCheckout = async () => {
    if (isBodega) {
      showAppAlert("Acceso Restringido", "Bodega no puede crear pedidos.", "danger");
      return;
    }`;

if (content.includes(handleCheckoutTarget)) {
  content = content.replace(handleCheckoutTarget, handleCheckoutReplacement);
}

// Disable create button
const createButtonTarget = `<TouchableOpacity style={[styles.checkoutBtn, (cart.items || []).length === 0 && styles.disabledBtn]} onPress={() => setCheckoutStep(2)} disabled={(cart.items || []).length === 0}>`;
const createButtonReplacement = `<TouchableOpacity style={[styles.checkoutBtn, ((cart.items || []).length === 0 || isBodega) && styles.disabledBtn]} onPress={() => setCheckoutStep(2)} disabled={(cart.items || []).length === 0 || isBodega}>`;

if (content.includes(createButtonTarget)) {
  content = content.replace(createButtonTarget, createButtonReplacement);
}

fs.writeFileSync(file, content);
console.log("Patched SharedCartModal");
