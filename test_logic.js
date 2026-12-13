const resolveArea = (iArea, oRole, oName) => {
  if (iArea === "cocina" || iArea === "barra") return iArea;
  const r = (oRole || "").toLowerCase();
  if (r === "cocina" || r === "barra") return r;
  const n = (oName || "").toLowerCase();
  if (n.includes('eduardo') || n.includes('andrea') || n.includes('naty')) return 'cocina';
  if (n.includes('david') || n.includes('harold') || n.includes('michael') || n.includes('elvis')) return 'barra';
  return null;
};

const testCases = [
  { desc: "Eduardo (Cocina)", oRole: "cocina", oName: "Eduardo Abad" },
  { desc: "David (Barra)", oRole: "barra", oName: "David" },
  { desc: "Andrea (Staff -> Cocina via name)", oRole: "staff", oName: "Andrea Ortega" },
  { desc: "Harold (Staff -> Barra via name)", oRole: "staff", oName: "Harold" },
  { desc: "Admin sin area (Jempe)", oRole: "admin", oName: "Jempe Moscoso" },
  { desc: "Bodega sin area", oRole: "bodega", oName: "Sra Patricia" },
  { desc: "Admin con area explicita (Boton Barra)", oRole: "barra", oName: "Jempe Moscoso" },
  { desc: "Item con area ya definida", iArea: "cocina", oRole: "admin", oName: "Admin" },
];

for (const t of testCases) {
  const area = resolveArea(t.iArea, t.oRole, t.oName);
  console.log(`${t.desc.padEnd(45)} -> ${area ? area : "BLOQUEADO"}`);
}
