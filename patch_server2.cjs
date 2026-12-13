const fs = require('fs');
let content = fs.readFileSync('server.ts', 'utf8');

const oldLogic = `        if (uRole === "super_admin") {
          targetEmails.add(doc.id);
        } else if (targetRole === "bodega" && uRole === "bodega") {
          targetEmails.add(doc.id);
        } else if (targetRole === "cocina" && (uRole === "cocina" || uAreas.includes("cocina"))) {
          targetEmails.add(doc.id);
        } else if (targetRole === "barra" && (uRole === "barra" || uAreas.includes("barra"))) {
          targetEmails.add(doc.id);
        }`;

const newLogic = `        // targetRole is either 'bodega', 'cocina', or 'barra'.
        // Admins/Super Admins only receive it if they explicitly have the target area in their \`areas\` array.
        if (targetRole === "bodega" && (uRole === "bodega" || uAreas.includes("bodega"))) {
          targetEmails.add(doc.id);
        } else if (targetRole === "cocina" && (uRole === "cocina" || uAreas.includes("cocina"))) {
          targetEmails.add(doc.id);
        } else if (targetRole === "barra" && (uRole === "barra" || uAreas.includes("barra"))) {
          targetEmails.add(doc.id);
        }`;

content = content.replace(oldLogic, newLogic);
fs.writeFileSync('server.ts', content);
console.log("Patched server.ts role logic");
