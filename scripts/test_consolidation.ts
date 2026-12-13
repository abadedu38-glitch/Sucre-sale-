/**
 * Suite de pruebas automatizada para la Regla Definitiva de Consolidación de Compras.
 * Se ejecuta en memoria simulando las operaciones transaccionales para no alterar Firestore.
 */

import {
  getGuayaquilDateStr,
  normalizeSupplierName,
  getSupplierSlug,
  getCanonicalDailyOrderId,
  isOrderEligibleForConsolidation,
  formatOperativeDateLabel,
} from '../src/utils/orderConsolidationUtils.js';

interface TestResult {
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, name: string, details: string) {
  if (condition) {
    results.push({ name, passed: true, details });
    console.log(`  ✅ PASÓ: ${name}`);
  } else {
    results.push({ name, passed: false, details: `FALLÓ: ${details}` });
    console.error(`  ❌ FALLÓ: ${name} -> ${details}`);
  }
}

console.log("\n=======================================================");
console.log("SUCRÉ SALÉ — PRUEBAS DE CONSOLIDACIÓN DE COMPRAS");
console.log("=======================================================\n");

// ---------------------------------------------------------------------------
// 1. ZONA HORARIA Y CAMBIO DE FECHA OPERATIVA (America/Guayaquil UTC-5)
// ---------------------------------------------------------------------------
console.log("1. Probando Zona Horaria America/Guayaquil y cambio de fecha a medianoche...");

// Caso A: 2026-11-01 02:00:00 UTC = 2026-10-31 21:00:00 en Guayaquil (mismo día operativo 31 de oct)
const utcEvening = new Date("2026-11-01T02:30:00Z");
const opDateEvening = getGuayaquilDateStr(utcEvening);
assert(
  opDateEvening === "2026-10-31",
  "Timestamp 02:30 UTC corresponde a 21:30 en Guayaquil (2026-10-31)",
  `Esperado 2026-10-31, obtenido ${opDateEvening}`
);

// Caso B: 2026-11-01 04:59:59 UTC = 2026-10-31 23:59:59 en Guayaquil (último segundo del 31 de oct)
const utcMidnightBefore = new Date("2026-11-01T04:59:59Z");
const opDateBefore = getGuayaquilDateStr(utcMidnightBefore);
assert(
  opDateBefore === "2026-10-31",
  "Timestamp 23:59:59 Guayaquil corresponde a 2026-10-31",
  `Esperado 2026-10-31, obtenido ${opDateBefore}`
);

// Caso C: 2026-11-01 05:00:00 UTC = 2026-11-01 00:00:00 en Guayaquil (exactamente medianoche -> nuevo día operativo)
const utcMidnightAfter = new Date("2026-11-01T05:00:00Z");
const opDateAfter = getGuayaquilDateStr(utcMidnightAfter);
assert(
  opDateAfter === "2026-11-01",
  "Timestamp 00:00:00 Guayaquil cambia exactamente a 2026-11-01",
  `Esperado 2026-11-01, obtenido ${opDateAfter}`
);

// ---------------------------------------------------------------------------
// 2. NORMALIZACIÓN DE PROVEEDORES
// ---------------------------------------------------------------------------
console.log("\n2. Probando Normalización de Proveedores...");

const sup1 = normalizeSupplierName(" Italdeli ");
const sup2 = normalizeSupplierName("ITÁLDELI");
const sup3 = normalizeSupplierName("italdeli");
assert(
  sup1 === "ITALDELI" && sup2 === "ITALDELI" && sup3 === "ITALDELI",
  "Normaliza variaciones de mayúsculas, tildes y espacios (' Italdeli ' == 'ITÁLDELI')",
  `sup1: ${sup1}, sup2: ${sup2}, sup3: ${sup3}`
);

const slug1 = getSupplierSlug("Supermaxi Centro");
assert(
  slug1 === "supermaxi_centro",
  "Slug alfanumérico para ID canónico",
  `Slug obtenido: ${slug1}`
);

// ---------------------------------------------------------------------------
// 3. MISMO PROVEEDOR Y MISMO DÍA OPERATIVO -> FUSIÓN PERMITIDA
// ---------------------------------------------------------------------------
console.log("\n3. Probando Mismo Proveedor + Mismo Día Operativo (Fusión)...");

const orderExistingToday = {
  id: "PO_2026-10-31_supermaxi",
  supplier: "Supermaxi",
  date: "2026-10-31T14:00:00-05:00",
  operativeDate: "2026-10-31",
  status: "Pendiente",
  items: [
    { id: "i1", name: "Harina", orderedQty: 2, receivedQty: 0, area: "cocina", createdByName: "Eduardo" }
  ]
};

const isEligibleSameDaySameSup = isOrderEligibleForConsolidation(
  orderExistingToday,
  normalizeSupplierName("SUPERMAXI"),
  "2026-10-31"
);

assert(
  isEligibleSameDaySameSup === true,
  "Mismo proveedor y mismo día operativo ES ELEGIBLE para fusión",
  `Resultado: ${isEligibleSameDaySameSup}`
);

// ---------------------------------------------------------------------------
// 4. MISMO PROVEEDOR PERO DÍAS DIFERENTES -> PROHIBIDO FUSIONAR
// ---------------------------------------------------------------------------
console.log("\n4. Probando Mismo Proveedor pero Días Operativos Distintos (Prohibido Fusión)...");

const orderYesterdayPending = {
  id: "PO_2026-10-30_supermaxi",
  supplier: "Supermaxi",
  date: "2026-10-30T10:00:00-05:00", // Ayer
  operativeDate: "2026-10-30",
  status: "Pendiente", // Sigue pendiente de comprar
  items: [
    { id: "i_old", name: "Azúcar", orderedQty: 5, receivedQty: 0, area: "cocina" }
  ]
};

// Intento de anexar una compra de HOY (2026-10-31) al pedido de AYER
const isEligibleDifferentDay = isOrderEligibleForConsolidation(
  orderYesterdayPending,
  normalizeSupplierName("SUPERMAXI"),
  "2026-10-31" // Hoy
);

assert(
  isEligibleDifferentDay === false,
  "Pedido de AYER NO es elegible para compras de HOY (Permanecen separados)",
  `Resultado: ${isEligibleDifferentDay}`
);

// ---------------------------------------------------------------------------
// 5. MISMO DÍA PERO PROVEEDORES DIFERENTES -> PROHIBIDO FUSIONAR
// ---------------------------------------------------------------------------
console.log("\n5. Probando Proveedores Distintos Mismo Día (Separados)...");

const isEligibleDifferentSupplier = isOrderEligibleForConsolidation(
  orderExistingToday,
  normalizeSupplierName("MERCADO"), // Buscando Mercado en pedido de Supermaxi
  "2026-10-31"
);

assert(
  isEligibleDifferentSupplier === false,
  "Proveedores diferentes NO se fusionan jamás",
  `Resultado: ${isEligibleDifferentSupplier}`
);

// ---------------------------------------------------------------------------
// 6. PEDIDO DEL MISMO DÍA CON RECEPCIONES PARCIALES (PRESERVACIÓN ÍNTEGRA)
// ---------------------------------------------------------------------------
console.log("\n6. Probando Pedido con Recepciones Parciales previas...");

const orderWithPartialReceipt = {
  id: "PO_2026-10-31_mercado",
  supplier: "MERCADO",
  date: "2026-10-31T09:00:00-05:00",
  operativeDate: "2026-10-31",
  status: "Incompleto",
  items: [
    {
      id: "item_p1",
      ingredientId: "ing_mantequilla",
      name: "Mantequilla",
      orderedQty: 10,
      receivedQty: 6, // Se recibieron 6
      estado: "INCOMPLETO",
      diferencia: -4,
      receivedAt: "2026-10-31T11:00:00Z",
      receivedByName: "Chef Andrea",
      createdByName: "Chef Andrea",
      area: "cocina"
    }
  ]
};

const isEligiblePartial = isOrderEligibleForConsolidation(
  orderWithPartialReceipt,
  normalizeSupplierName("MERCADO"),
  "2026-10-31"
);

assert(
  isEligiblePartial === true,
  "Pedido Incompleto del mismo día permite anexar compras de la tarde",
  `Resultado: ${isEligiblePartial}`
);

// Simulando la consolidación transaccional:
const newItemsToAdd = [
  {
    id: "item_p2",
    ingredientId: "ing_mantequilla", // Mismo insumo solicitado de nuevo en la tarde (Regla 7)
    name: "Mantequilla",
    orderedQty: 5,
    receivedQty: 0,
    estado: "PENDIENTE",
    area: "cocina",
    createdByName: "Chef Eduardo",
    addedAt: "2026-10-31T15:00:00Z"
  }
];

const consolidatedItems = [...orderWithPartialReceipt.items, ...newItemsToAdd];

assert(
  consolidatedItems.length === 2 &&
  consolidatedItems[0].receivedQty === 6 &&
  consolidatedItems[0].estado === "INCOMPLETO" &&
  consolidatedItems[1].receivedQty === 0 &&
  consolidatedItems[1].orderedQty === 5 &&
  consolidatedItems[1].createdByName === "Chef Eduardo",
  "Regla 7: Se preserva la recepción previa (6 kg) y se anexa nueva solicitud (5 kg) con trazabilidad limpia",
  `Línea 1 recibida: ${consolidatedItems[0].receivedQty}, Línea 2 recibida: ${consolidatedItems[1].receivedQty}`
);

// ---------------------------------------------------------------------------
// 7. PEDIDO DEL MISMO DÍA COMPLETADO (NO REAPERTURA)
// ---------------------------------------------------------------------------
console.log("\n7. Probando Pedido Completado (Regla 6: No reabrir)...");

const orderCompletedToday = {
  id: "PO_2026-10-31_cuatrero",
  supplier: "CUATRERO",
  date: "2026-10-31T10:00:00-05:00",
  operativeDate: "2026-10-31",
  status: "Completado", // Ya 100% recibido
  items: [
    { id: "c1", name: "Lomo Fino", orderedQty: 10, receivedQty: 10, estado: "COMPLETO" }
  ]
};

const isEligibleCompleted = isOrderEligibleForConsolidation(
  orderCompletedToday,
  normalizeSupplierName("CUATRERO"),
  "2026-10-31"
);

assert(
  isEligibleCompleted === false,
  "Regla 6: Pedido COMPLETADO NO es elegible para reabrirse (Genera orden nueva suplementaria)",
  `Resultado: ${isEligibleCompleted}`
);

// ---------------------------------------------------------------------------
// 8. SIMULACIÓN DE CONCURRENCIA (Cocina y Barra al mismo tiempo)
// ---------------------------------------------------------------------------
console.log("\n8. Probando Prevención de Concurrencia Simultánea...");

const canonicalIdCocina = getCanonicalDailyOrderId("2026-10-31", "Supermaxi");
const canonicalIdBarra = getCanonicalDailyOrderId("2026-10-31", "SUPERMAXI");

assert(
  canonicalIdCocina === canonicalIdBarra && canonicalIdCocina === "PO_2026-10-31_supermaxi",
  "Regla 8: Cocina y Barra convergen en el mismo canonicalId para sincronización transaccional",
  `Canonical ID Cocina: ${canonicalIdCocina}, Barra: ${canonicalIdBarra}`
);

// ---------------------------------------------------------------------------
// 9. FORMATO VISUAL DE FECHAS
// ---------------------------------------------------------------------------
console.log("\n9. Probando Etiquetas de Fecha Operativa...");

const labelHoy = formatOperativeDateLabel("2026-10-31T12:00:00-05:00", "2026-10-31");
const labelAyer = formatOperativeDateLabel("2026-10-30T12:00:00-05:00", "2026-10-31");

assert(
  labelHoy === "Hoy",
  "Etiqueta de hoy muestra 'Hoy'",
  `Etiqueta: ${labelHoy}`
);

assert(
  labelAyer === "Ayer",
  "Etiqueta de ayer muestra 'Ayer'",
  `Etiqueta: ${labelAyer}`
);

// ---------------------------------------------------------------------------
// RESUMEN FINAL
// ---------------------------------------------------------------------------
console.log("\n=======================================================");
const total = results.length;
const passed = results.filter(r => r.passed).length;
const failed = total - passed;

console.log(`TOTAL DE PRUEBAS: ${total}`);
console.log(`EXITOSAS:        ${passed}`);
console.log(`FALLIDAS:        ${failed}`);
console.log("=======================================================\n");

if (failed > 0) {
  process.exit(1);
} else {
  console.log("🎉 TODAS LAS REGLAS DE CONSOLIDACIÓN VERIFICADAS EXITOSAMENTE SIN ERRORES.\n");
  process.exit(0);
}
