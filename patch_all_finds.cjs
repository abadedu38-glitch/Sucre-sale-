const fs = require('fs');
const glob = require('glob');

const files = [
  'src/screens/ProductionScreen.jsx',
  'src/screens/RecipesScreen.jsx',
  'src/components/SharedCartModal.jsx',
  'src/screens/PurchasesScreen.jsx'
];

files.forEach(file => {
  if (fs.existsSync(file)) {
    let code = fs.readFileSync(file, 'utf8');
    
    // Replace i.id === something
    code = code.replace(/inventory\.find\(\(\s*([a-zA-Z0-9_]+)\s*\) => \1\.id === ([a-zA-Z0-9_.]+)\)/g, 'inventory.find(($1) => String($1.id) === String($2))');
    // Replace without parenthesis if present e.g. i => i.id === 
    code = code.replace(/inventory\.find\(\s*([a-zA-Z0-9_]+)\s*=> \1\.id === ([a-zA-Z0-9_.]+)\)/g, 'inventory.find(($1) => String($1.id) === String($2))');

    fs.writeFileSync(file, code);
  }
});
console.log("Patched all strict id comparisons in inventory.find");
