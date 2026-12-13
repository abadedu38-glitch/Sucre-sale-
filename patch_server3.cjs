const fs = require('fs');
let content = fs.readFileSync('server.ts', 'utf8');

const targetLogicOld = `      const usersSnap = await db.collection("users").get();
      usersSnap.forEach(doc => {
        const u = doc.data();
        if (u.status !== "Activo") return;
        const uRole = (u.role || "").toLowerCase();
        const uAreas = (u.areas || []).map((a: string) => a.toLowerCase());
        
        // targetRole is either 'bodega', 'cocina', or 'barra'.
        // Admins/Super Admins only receive it if they explicitly have the target area in their \`areas\` array.
        if (targetRole === "bodega" && (uRole === "bodega" || uAreas.includes("bodega"))) {
          targetEmails.add(doc.id);
        } else if (targetRole === "cocina" && (uRole === "cocina" || uAreas.includes("cocina"))) {
          targetEmails.add(doc.id);
        } else if (targetRole === "barra" && (uRole === "barra" || uAreas.includes("barra"))) {
          targetEmails.add(doc.id);
        }
      });`;

const targetLogicNew = `      const cocinaEmails = ["abadedu38@gmail.com", "andrea.cocina@sucresale.com", "naty.cocina@sucresale.com"];
      const barraEmails = ["david.salon@sucresale.com", "harold.salon@sucresale.com", "michael.salon@sucresale.com", "elvisvacu@gmail.con", "elvisvacu@gmail.com"];

      const usersSnap = await db.collection("users").get();
      usersSnap.forEach(doc => {
        const u = doc.data();
        if (u.status !== "Activo") return;
        const uRole = (u.role || "").toLowerCase();
        const email = doc.id.toLowerCase();
        
        if (targetRole === "bodega" && uRole === "bodega") {
          targetEmails.add(doc.id);
        } else if (targetRole === "cocina" && cocinaEmails.includes(email)) {
          targetEmails.add(doc.id);
        } else if (targetRole === "barra" && barraEmails.includes(email)) {
          targetEmails.add(doc.id);
        }
      });`;

if (content.includes(targetLogicOld)) {
  content = content.replace(targetLogicOld, targetLogicNew);
  fs.writeFileSync('server.ts', content);
  console.log("Patched server.ts recipient logic");
} else {
  console.log("Could not find old logic in server.ts");
}
