const resolveArea = (iArea, oRole, oName) => {
  if (iArea === "cocina" || iArea === "barra") return iArea;
  const r = (oRole || "").toLowerCase();
  if (r === "cocina" || r === "barra") return r;
  const n = (oName || "").toLowerCase();
  if (n.includes('eduardo') || n.includes('andrea') || n.includes('naty')) return 'cocina';
  if (n.includes('david') || n.includes('harold') || n.includes('michael') || n.includes('elvis')) return 'barra';
  return null;
};

const cases = [
  { desc: "Naty (Staff -> Cocina via name)", iArea: null, oRole: "staff", oName: "Naty" },
  { desc: "Michael (Staff -> Barra via name)", iArea: null, oRole: "staff", oName: "Michael" },
  { desc: "Elvis (Staff -> Barra via name)", iArea: null, oRole: "staff", oName: "Elvis" },
  { desc: "Eduardo (Cocina)", iArea: null, oRole: "cocina", oName: "Eduardo Abad" },
  { desc: "David (Barra)", iArea: null, oRole: "barra", oName: "David" },
  { desc: "Bodega (Bloqueado)", iArea: null, oRole: "bodega", oName: "Sra Patricia" },
  { desc: "Admin sin área (Bloqueado)", iArea: null, oRole: "admin", oName: "Jempe" },
  { desc: "item.area explícita se respeta", iArea: "cocina", oRole: "admin", oName: "Jempe" }
];
cases.forEach(c => console.log(`${c.desc.padEnd(45)} -> ${resolveArea(c.iArea, c.oRole, c.oName) || "BLOQUEADO"}`));
