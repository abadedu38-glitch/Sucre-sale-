const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'src', 'screens', 'DashboardScreen.jsx');
let content = fs.readFileSync(file, 'utf8');

const target1 = `const { user, role } = useAuth();`;
const replacement1 = `const { user, role } = useAuth();
  const isBodega = (role || "").toLowerCase() === "bodega";`;

if (content.includes(target1) && !content.includes('const isBodega')) {
  content = content.replace(target1, replacement1);
}

const handleComprarTodosTarget = `  const handleComprarTodos = () => {`;
const handleComprarTodosReplacement = `  const handleComprarTodos = () => {
    if (isBodega) return;`;

if (content.includes(handleComprarTodosTarget)) {
  content = content.replace(handleComprarTodosTarget, handleComprarTodosReplacement);
}

const handleComprarUnicoTarget = `    const handleComprarUnico = () => {`;
const handleComprarUnicoReplacement = `    const handleComprarUnico = () => {
      if (isBodega) return;`;

if (content.includes(handleComprarUnicoTarget)) {
  content = content.replace(handleComprarUnicoTarget, handleComprarUnicoReplacement);
}

// Block UI buttons
const renderComprarButtonTarget = `<TouchableOpacity
            style={[styles.actionBtn, isAdded && styles.actionBtnDisabled]}
            onPress={handleComprarUnico}
            disabled={isAdded}
          >`;
const renderComprarButtonReplacement = `<TouchableOpacity
            style={[styles.actionBtn, (isAdded || isBodega) && styles.actionBtnDisabled]}
            onPress={handleComprarUnico}
            disabled={isAdded || isBodega}
          >`;

if (content.includes(renderComprarButtonTarget)) {
  content = content.replace(renderComprarButtonTarget, renderComprarButtonReplacement);
}

const modalComprarTarget = `<TouchableOpacity style={[styles.modalActionBtn, styles.modalBuyBtn]} onPress={handleComprarTodos}>
              <Text style={styles.modalActionBtnText}>🛒 Comprar Todo</Text>
            </TouchableOpacity>`;
const modalComprarReplacement = `{!isBodega && (
            <TouchableOpacity style={[styles.modalActionBtn, styles.modalBuyBtn]} onPress={handleComprarTodos}>
              <Text style={styles.modalActionBtnText}>🛒 Comprar Todo</Text>
            </TouchableOpacity>
            )}`;

if (content.includes(modalComprarTarget)) {
  content = content.replace(modalComprarTarget, modalComprarReplacement);
}

fs.writeFileSync(file, content);
console.log("Patched DashboardScreen");
