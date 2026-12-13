const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

code = code.replace(
  'isPreviousPending: item.isPreviousPending,\n            isBarra,\n            rTimeStr\n          });',
  `isPreviousPending: item.isPreviousPending,
            isBarra,
            rTimeStr,
            ingredientId: item.ingredientId,
            justificacion: item.justificacion
          });`
);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched step 3!");
