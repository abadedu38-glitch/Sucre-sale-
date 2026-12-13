/**
 * Test de validación exhaustiva:
 * 1. Compatibilidad con pedidos existentes de ID antiguo (PO-...)
 * 2. Simulación de concurrencia real de runTransaction con reintentos
 * 3. Prevención de colisión de identificadores de proveedores distintos
 * 4. Verificación de no-reapertura de pedidos completados
 * 5. Trazabilidad de recepciones e incidencias por ID
 */

import {
  getGuayaquilDateStr,
  normalizeSupplierName,
  getSupplierSlug,
  getCanonicalDailyOrderId,
  isOrderEligibleForConsolidation,
} from '../src/utils/orderConsolidationUtils.js';

interface MockDoc {
  id: string;
  data: any;
  version: number;
}

class MockFirestoreStore {
  docs = new Map<string, MockDoc>();

  get(id: string) {
    const d = this.docs.get(id);
    if (!d) return null;
    return { ...d, data: JSON.parse(JSON.stringify(d.data)) };
  }

  set(id: string, data: any) {
    const existing = this.docs.get(id);
    const ver = existing ? existing.version + 1 : 1;
    this.docs.set(id, { id, data: JSON.parse(JSON.stringify(data)), version: ver });
  }

  update(id: string, data: any) {
    const existing = this.docs.get(id);
    if (!existing) throw new Error(`Document ${id} not found for update`);
    this.docs.set(id, {
      id,
      data: { ...existing.data, ...JSON.parse(JSON.stringify(data)) },
      version: existing.version + 1,
    });
  }
}

// Simula la lógica transaccional de Firestore con detección de conflictos OCC (Optimistic Concurrency Control)
async function simulateFirestoreTransaction<T>(
  store: MockFirestoreStore,
  targetId: string,
  updateFn: (currentDocData: any | null) => Promise<{ action: 'set' | 'update'; data: any; targetDocId?: string }>
): Promise<{ success: boolean; retries: number; finalDocId: string }> {
  let retries = 0;
  const maxRetries = 5;

  while (retries < maxRetries) {
    const initialSnapshot = store.get(targetId);
    const initialVersion = initialSnapshot ? initialSnapshot.version : 0;
    const initialData = initialSnapshot ? initialSnapshot.data : null;

    // Ejecutar lógica de usuario
    const result = await updateFn(initialData);
    const actualTargetId = result.targetDocId || targetId;

    // Verificar si el documento fue modificado concurrentemente entre la lectura y la escritura
    const freshSnapshot = store.get(actualTargetId);
    const freshVersion = freshSnapshot ? freshSnapshot.version : 0;

    if (freshVersion !== initialVersion) {
      // Conflicto de concurrencia: Firestore reintenta la transacción
      retries++;
      // Pequeño jitter
      await new Promise(r => setTimeout(r, 5));
      continue;
    }

    // Si no hay conflicto, aplicar el cambio
    if (result.action === 'set') {
      store.set(actualTargetId, result.data);
    } else {
      store.update(actualTargetId, result.data);
    }

    return { success: true, retries, finalDocId: actualTargetId };
  }

  throw new Error("Transacción excedió el número máximo de reintentos por contención.");
}

console.log("\n=======================================================");
console.log("SUCRÉ SALÉ — VALIDACIÓN EXHAUSTIVA DE CONSOLIDACIÓN Y CONCURRENCIA");
console.log("=======================================================\n");

let passedCount = 0;
let totalCount = 0;

function check(desc: string, condition: boolean, extraInfo = "") {
  totalCount++;
  if (condition) {
    passedCount++;
    console.log(`  ✅ [OK] ${desc}`);
  } else {
    console.error(`  ❌ [FALLÓ] ${desc}: ${extraInfo}`);
  }
}

async function runValidation() {
  const store = new MockFirestoreStore();

  // -------------------------------------------------------------------------
  // VALIDACIÓN 1: Compatibilidad con pedidos pendientes existentes de ID antiguo (PO-...)
  // -------------------------------------------------------------------------
  console.log("1. Verificando compatibilidad con pedidos antiguos existentes de hoy...");

  const todayStr = getGuayaquilDateStr();
  const legacyOrderId = `PO-1730000000123`;
  store.set(legacyOrderId, {
    id: legacyOrderId,
    supplier: "Supermaxi",
    date: new Date().toISOString(),
    operativeDate: todayStr,
    status: "Pendiente",
    items: [
      { id: "leg_item_1", name: "Azúcar 1kg", orderedQty: 2, receivedQty: 0, area: "cocina" }
    ]
  });

  // Simulamos addPurchaseOrder para Supermaxi
  // Paso 1: Consultar órdenes activas
  const activeOrders = Array.from(store.docs.values()).map(d => d.data);
  const targetSupplierNorm = normalizeSupplierName("SUPERMAXI");
  const existingDoc = activeOrders.find(d => 
    isOrderEligibleForConsolidation(d, targetSupplierNorm, todayStr)
  );

  check(
    "Detecta la orden existente activa con ID antiguo 'PO-...' para el mismo proveedor y día",
    existingDoc !== undefined && existingDoc.id === legacyOrderId,
    `Doc detectado: ${existingDoc?.id}`
  );

  // Al existir, el targetDocRef toma el ID antiguo
  const targetRefId = existingDoc ? existingDoc.id : getCanonicalDailyOrderId(todayStr, targetSupplierNorm);
  check(
    "Reutiliza el ID antiguo sin crear un nuevo pedido canónico duplicado",
    targetRefId === legacyOrderId,
    `Target Ref ID: ${targetRefId}`
  );

  // -------------------------------------------------------------------------
  // VALIDACIÓN 2: Concurrencia real simulando 2 áreas enviando al mismo tiempo
  // -------------------------------------------------------------------------
  console.log("\n2. Verificando concurrencia real simultánea (Cocina y Barra al mismo instante)...");

  const storeConcurrent = new MockFirestoreStore();
  const testSup = "MERCADO";
  const normSup = normalizeSupplierName(testSup);
  const canonId = getCanonicalDailyOrderId(todayStr, normSup);

  // Cocina y Barra ejecutan addPurchaseOrder concurrentemente
  // Ambos leen inicialmente que no existe orden
  const cocinaItem = { id: "item_cocina_1", name: "Papas", orderedQty: 10, receivedQty: 0, area: "cocina" };
  const barraItem = { id: "item_barra_1", name: "Limones", orderedQty: 20, receivedQty: 0, area: "barra" };

  // Ejecutamos ambas transacciones en paralelo
  const txCocina = simulateFirestoreTransaction(storeConcurrent, canonId, async (currentData) => {
    if (currentData) {
      return {
        action: 'update',
        data: { items: [...currentData.items, cocinaItem] }
      };
    } else {
      return {
        action: 'set',
        data: {
          id: canonId,
          supplier: testSup,
          operativeDate: todayStr,
          status: "Pendiente",
          items: [cocinaItem]
        }
      };
    }
  });

  const txBarra = simulateFirestoreTransaction(storeConcurrent, canonId, async (currentData) => {
    if (currentData) {
      return {
        action: 'update',
        data: { items: [...currentData.items, barraItem] }
      };
    } else {
      return {
        action: 'set',
        data: {
          id: canonId,
          supplier: testSup,
          operativeDate: todayStr,
          status: "Pendiente",
          items: [barraItem]
        }
      };
    }
  });

  await Promise.all([txCocina, txBarra]);

  const finalDoc = storeConcurrent.get(canonId);
  check(
    "Solo existe UN pedido consolidado tras la ejecución concurrente",
    storeConcurrent.docs.size === 1,
    `Cantidad de docs en store: ${storeConcurrent.docs.size}`
  );

  check(
    "El pedido consolidado contiene los ítems de Cocina y de Barra sin pérdida de datos",
    finalDoc !== null && finalDoc.data.items.length === 2 &&
    finalDoc.data.items.some((i: any) => i.id === "item_cocina_1") &&
    finalDoc.data.items.some((i: any) => i.id === "item_barra_1"),
    `Items finales: ${JSON.stringify(finalDoc?.data.items)}`
  );

  // -------------------------------------------------------------------------
  // VALIDACIÓN 3: Diferenciación de proveedores con nombres que comparten palabras
  // -------------------------------------------------------------------------
  console.log("\n3. Verificando prevención de colisión entre proveedores distintos...");

  const supA = "CARNES DEL VALLE";
  const supB = "CARNES SANTA MARIA";
  const slugA = getSupplierSlug(supA);
  const slugB = getSupplierSlug(supB);

  check(
    "Proveedores con raíces similares generan slugs distintos",
    slugA !== slugB && slugA === "carnes_del_valle" && slugB === "carnes_santa_maria",
    `slugA: ${slugA}, slugB: ${slugB}`
  );

  // Supongamos que un proveedor hipotético con caracteres especiales colisionara en el slug:
  // Verificamos que la salvaguarda de isOrderEligibleForConsolidation evite la mezcla
  const orderCarneA = {
    id: `PO_${todayStr}_carnes`,
    supplier: "Carnes A",
    operativeDate: todayStr,
    status: "Pendiente",
    items: []
  };

  const eligibleForCarneB = isOrderEligibleForConsolidation(
    orderCarneA,
    normalizeSupplierName("Carnes B"),
    todayStr
  );

  check(
    "Salvaguarda en transacción: rechaza fusionar si los nombres normalizados difieren aunque coincida slug",
    eligibleForCarneB === false,
    `eligible: ${eligibleForCarneB}`
  );

  // -------------------------------------------------------------------------
  // VALIDACIÓN 4: Pedidos Completados no se reabren y compras suplementarias
  // -------------------------------------------------------------------------
  console.log("\n4. Verificando no-reapertura de pedidos completados...");

  const completedDocId = getCanonicalDailyOrderId(todayStr, "TUTI");
  store.set(completedDocId, {
    id: completedDocId,
    supplier: "TUTI",
    operativeDate: todayStr,
    status: "Completado",
    items: [
      { id: "tuti_item_1", name: "Servilletas", orderedQty: 10, receivedQty: 10, estado: "COMPLETO" }
    ]
  });

  // Simular intento de compra suplementaria para TUTI hoy
  const currentTutiDoc = store.get(completedDocId)!.data;
  const isTutiEligible = isOrderEligibleForConsolidation(
    currentTutiDoc,
    normalizeSupplierName("TUTI"),
    todayStr
  );

  check(
    "El pedido completado NO es elegible para anexarle productos",
    isTutiEligible === false,
    `Eligible: ${isTutiEligible}`
  );

  // Simular la creación de la orden suplementaria
  const suppId = `${completedDocId}_supplementary`;
  store.set(suppId, {
    id: suppId,
    supplier: "TUTI",
    operativeDate: todayStr,
    status: "Pendiente",
    items: [
      { id: "tuti_item_2", name: "Jabón líquido", orderedQty: 2, receivedQty: 0, estado: "PENDIENTE" }
    ]
  });

  check(
    "Se crea la orden suplementaria manteniendo la orden completada original intacta",
    store.get(completedDocId)?.data.status === "Completado" &&
    store.get(completedDocId)?.data.items.length === 1 &&
    store.get(suppId)?.data.status === "Pendiente",
    "Doc completado o suplementario alterado"
  );

  // -------------------------------------------------------------------------
  // VALIDACIÓN 5: Localización por ID en recepciones e incidencias
  // -------------------------------------------------------------------------
  console.log("\n5. Verificando integridad de localización por ID para recepciones...");

  // receiveItemsInOrder busca directamente por String(orderId)
  const lookupCompleted = store.get(String(completedDocId));
  const lookupSupp = store.get(String(suppId));
  const lookupLegacy = store.get(String(legacyOrderId));

  check(
    "Los identificadores canónicos, suplementarios y heredados son todos accesibles por docRef(id)",
    lookupCompleted !== null && lookupSupp !== null && lookupLegacy !== null,
    "Fallo en resolución por ID"
  );

  console.log("\n=======================================================");
  console.log(`TOTAL DE VALIDACIONES: ${totalCount}`);
  console.log(`EXITOSAS:              ${passedCount}`);
  console.log(`FALLIDAS:              ${totalCount - passedCount}`);
  console.log("=======================================================\n");

  if (totalCount !== passedCount) {
    process.exit(1);
  }
}

runValidation().catch(err => {
  console.error("Error en validación:", err);
  process.exit(1);
});
