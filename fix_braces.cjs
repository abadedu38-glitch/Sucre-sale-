const fs = require('fs');
const acorn = require('acorn');

try {
  const content = fs.readFileSync('src/context/InventoryContext.jsx', 'utf8');
  acorn.parse(content, { ecmaVersion: 'latest', sourceType: 'module' });
  console.log("Parse success");
} catch (e) {
  console.log(e.message);
}
