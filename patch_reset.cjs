const fs = require('fs');
let code = fs.readFileSync('src/components/SharedCartModal.jsx', 'utf8');

code = code.replace(
  'setSearchQuery("");\n    setAddQty("1");',
  'setSearchQuery("");\n    setAddQty("1");\n    setAddUnit("");'
);

fs.writeFileSync('src/components/SharedCartModal.jsx', code);
