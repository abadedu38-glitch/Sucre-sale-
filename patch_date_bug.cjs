const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

// Fix rDate
code = code.replace(
  `let rDate;
      if (p.receivedAt) {
        rDate = typeof p.receivedAt.toDate === 'function' ? p.receivedAt.toDate() : new Date(p.receivedAt);
      } else {
        rDate = new Date(p.date || p.createdAt || now);
      }`,
  `let rDate;
      if (p.receivedAt) {
        rDate = typeof p.receivedAt.toDate === 'function' ? p.receivedAt.toDate() : new Date(p.receivedAt);
      } else if (p.date) {
        rDate = new Date(p.date);
      } else if (p.createdAt) {
        rDate = typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt);
      } else {
        rDate = now;
      }`
);

// Fix cDate
code = code.replace(
  `let cDate = p.createdAt ? (typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt)) : new Date(p.date);`,
  `let cDate = p.createdAt ? (typeof p.createdAt.toDate === 'function' ? p.createdAt.toDate() : new Date(p.createdAt)) : (p.date ? new Date(p.date) : now);`
);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched date parsing");
