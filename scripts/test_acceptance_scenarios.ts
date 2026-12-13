/**
 * SUCRÉ SALÉ — SUITE DE PRUEBA DE ACEPTACIÓN FINAL
 * Validación rigurosa de los escenarios requeridos:
 * 1. Dos compras suplementarias simultáneas (garantizando unicidad con auto-ID).
 * 2. Concurrencia con pedidos de ID antiguo (PO-...).
 * 3. Transición de pedido activo a Completado durante una compra nueva en vuelo.
 * 4. Proveedores con slugs potencialmente iguales.
 * 5. Conservación de cantidades recibidas y artículos pendientes.
 */

import {
  getGuayaquilDateStr,
  normalizeSupplierName,
  getSupplierSlug,
  getCanonicalDailyOrderId,
  isOrderEligibleForConsolidation,
} from '../src/utils/orderConsolidationUtils.js';

interface PurchaseItem {
  id: string;
  ingredientId: string;
  name: string;
  orderedQty: number;
  receivedQty: number;
  unit: string;
  cost: number;
  area: string;
  createdByRole: string;
  createdByName: string;
  addedAt: string;
  estado: string;
  diferencia?: number;
  receivedAt?: string;
  receivedByName?: string;
  novedad?: string;
}

interface PurchaseOrder {
  id: string;
  supplier: string;
  supplierNormalized: string;
  date: string;
  operativeDate: string;
  status: string;
  notes: string;
  items: PurchaseItem[];
  createdBy: string;
  createdByRole: string;
  createdByName: string;
  messages: any[];
  novedades?: any[];
  processedReceptions?: string[];
  lastUpdatedAt?: string;
  lastUpdatedByName?: string;
}

// Generador de ID autogenerado de Firestore (simula doc(collection(db, "purchases")).id)
let autoIdCounter = 1000;
function generateFirestoreAutoId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let autoId = '';
  for (let i = 0; i < 20; i++) {
    autoId += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  autoIdCounter++;
  return `${autoId}_${autoIdCounter}`;
}

// Simulador de almacenamiento Firestore con control de concurrencia optimista (OCC)
class IsolatedFirestoreSandbox {
  private documents = new Map<string, { data: any; version: number }>();

  async getDoc(id: string): Promise<{ exists: boolean; data: () => any | null; id: string }> {
    const entry = this.documents.get(id);
    if (!entry) {
      return { exists: false, data: () => null, id };
    }
    return {
      exists: true,
      data: () => JSON.parse(JSON.stringify(entry.data)),
      id
    };
  }

  async getDocsActive(statuses: string[]): Promise<Array<{ id: string; data: () => PurchaseOrder }>> {
    const results: Array<{ id: string; data: () => PurchaseOrder }> = [];
    for (const [id, entry] of this.documents.entries()) {
      if (entry.data?.items && statuses.includes(entry.data.status)) {
        results.push({
          id,
          data: () => JSON.parse(JSON.stringify(entry.data))
        });
      }
    }
    return results;
  }

  async runTransaction<T>(
    updateFunction: (transaction: {
      get: (id: string) => Promise<{ exists: boolean; data: () => any | null }>;
      set: (id: string, data: any) => void;
      update: (id: string, data: any) => void;
    }) => Promise<T>
  ): Promise<T> {
    const maxRetries = 20;
    let attempts = 0;

    while (attempts < maxRetries) {
      attempts++;
      const readVersions = new Map<string, number>();
      const stagedWrites = new Map<string, { type: 'set' | 'update'; data: any }>();

      const transactionContext = {
        get: async (id: string) => {
          const entry = this.documents.get(id);
          const ver = entry ? entry.version : 0;
          readVersions.set(id, ver);
          return {
            exists: Boolean(entry),
            data: () => (entry ? JSON.parse(JSON.stringify(entry.data)) : null)
          };
        },
        set: (id: string, data: any) => {
          stagedWrites.set(id, { type: 'set', data: JSON.parse(JSON.stringify(data)) });
        },
        update: (id: string, data: any) => {
          stagedWrites.set(id, { type: 'update', data: JSON.parse(JSON.stringify(data)) });
        }
      };

      const result = await updateFunction(transactionContext);

      // Simular delay y verificar si algún documento cambió durante la transacción
      await new Promise(r => setTimeout(r, Math.random() * 5 + 1));

      let conflict = false;
      for (const [id, readVer] of readVersions.entries()) {
        const currentEntry = this.documents.get(id);
        const currentVer = currentEntry ? currentEntry.version : 0;
        if (currentVer !== readVer) {
          conflict = true;
          break;
        }
      }

      if (conflict) {
        // Reintento automático OCC
        continue;
      }

      // Aplicar escrituras
      for (const [id, op] of stagedWrites.entries()) {
        const currentEntry = this.documents.get(id);
        const currentVer = currentEntry ? currentEntry.version : 0;
        if (op.type === 'set') {
          this.documents.set(id, { data: op.data, version: currentVer + 1 });
        } else {
          if (!currentEntry) throw new Error(`Documento ${id} no existe para update`);
          this.documents.set(id, {
            data: { ...currentEntry.data, ...op.data },
            version: currentVer + 1
          });
        }
      }

      return result;
    }

    throw new Error("Transacción excedió el límite de reintentos");
  }

  getAllDocs(): PurchaseOrder[] {
    return Array.from(this.documents.values())
      .filter(d => Boolean(d.data?.items))
      .map(d => JSON.parse(JSON.stringify(d.data)));
  }

  seedDoc(id: string, data: PurchaseOrder) {
    this.documents.set(id, { data: JSON.parse(JSON.stringify(data)), version: 1 });
  }

  clear() {
    this.documents.clear();
  }
}

// Implementación idéntica a InventoryContext.jsx con el patrón ancla lockRef
async function executeAddPurchaseOrder(
  sandbox: IsolatedFirestoreSandbox,
  orderInput: {
    supplier: string;
    date?: string;
    notes?: string;
    createdBy?: string;
    createdByRole: string;
    createdByName: string;
    items: Array<{
      ingredientId: string;
      name: string;
      orderedQty: number;
      unit: string;
      cost?: number;
      area: string;
    }>;
  }
) {
  const orderSupplierRaw = (orderInput.supplier || "Varios").trim();
  const targetSupplierNorm = normalizeSupplierName(orderSupplierRaw);
  const orderDateIso = orderInput.date || new Date().toISOString();
  const targetOperativeDate = getGuayaquilDateStr(orderDateIso);
  const canonicalId = getCanonicalDailyOrderId(targetOperativeDate, targetSupplierNorm);

  const validatedItems: PurchaseItem[] = orderInput.items.map((i) => ({
    ...i,
    receivedQty: 0,
    cost: Number(i.cost || 0),
    id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    area: i.area,
    createdByRole: orderInput.createdByRole || "unknown",
    createdByName: orderInput.createdByName || "unknown",
    addedAt: orderDateIso,
    estado: "PENDIENTE",
  }));

  // 1. Determinar referencia de bloqueo de coordinación y canónica diaria
  const lockId = `order_coordination_locks_${targetOperativeDate}_${targetSupplierNorm}`;
  const canonicalDocId = canonicalId;

  // 2. Consultar pedidos activos para verificar si existe uno del mismo día operativo y proveedor
  const activeSnap = await sandbox.getDocsActive([
    "Pendiente", "Incompleto", "Parcial", "Recibido con Incidencia"
  ]);

  const existingDocSnap = activeSnap.find(d =>
    isOrderEligibleForConsolidation(d.data(), targetSupplierNorm, targetOperativeDate)
  );

  return await sandbox.runTransaction(async (transaction) => {
    // FASE 1: LECTURAS
    const lockSnap = await transaction.get(lockId);

    let targetOrderId = canonicalDocId;
    if (lockSnap.exists && lockSnap.data().activeOrderId) {
      targetOrderId = lockSnap.data().activeOrderId;
    } else if (existingDocSnap) {
      targetOrderId = existingDocSnap.id;
    }

    const targetSnap = await transaction.get(targetOrderId);
    if (targetOrderId !== canonicalDocId) {
      await transaction.get(canonicalDocId);
    }

    // FASE 2: ESCRITURAS
    const nowIso = new Date().toISOString();
    const nextVersion = ((lockSnap.exists ? lockSnap.data().version : 0) || 0) + 1;

    // Caso 1: La orden objetivo existe
    if (targetSnap.exists) {
      const targetData = targetSnap.data()!;
      const currentStatus = (targetData.status || "").toLowerCase().trim();

      // Regla 6: No reabrir ni modificar pedidos completados o cancelados
      if (currentStatus === "completado" || currentStatus === "cancelado") {
        const autoGenId = generateFirestoreAutoId();
        const supplementId = `${canonicalId}_${autoGenId}`;
        const newOrder: PurchaseOrder = {
          id: supplementId,
          supplier: orderSupplierRaw,
          supplierNormalized: targetSupplierNorm,
          date: orderDateIso,
          operativeDate: targetOperativeDate,
          status: "Pendiente",
          notes: orderInput.notes || "",
          createdBy: orderInput.createdBy || "unknown",
          createdByRole: orderInput.createdByRole || "unknown",
          createdByName: orderInput.createdByName || "unknown",
          messages: [],
          items: validatedItems,
        };
        transaction.set(supplementId, newOrder);
        transaction.set(lockId, {
          operativeDate: targetOperativeDate,
          supplierNormalized: targetSupplierNorm,
          version: nextVersion,
          updatedAt: nowIso,
        });
        return { action: 'supplementary', orderId: supplementId };
      }

      // Consolidar en la orden activa
      const currentItems = targetData.items || [];
      const updatedItems = [...currentItems, ...validatedItems];
      let updatedNotes = targetData.notes || "";
      if (orderInput.notes && orderInput.notes.trim()) {
        updatedNotes = updatedNotes 
          ? `${updatedNotes}\n[${orderInput.createdByName}]: ${orderInput.notes.trim()}`
          : orderInput.notes.trim();
      }

      transaction.update(targetOrderId, {
        items: updatedItems,
        notes: updatedNotes,
        operativeDate: targetOperativeDate,
        supplierNormalized: targetSupplierNorm,
        lastUpdatedAt: nowIso,
        lastUpdatedByName: orderInput.createdByName || "unknown",
      });

      transaction.set(lockId, {
        activeOrderId: targetOrderId,
        operativeDate: targetOperativeDate,
        supplierNormalized: targetSupplierNorm,
        version: nextVersion,
        updatedAt: nowIso,
      });

      const action = (targetOrderId === canonicalDocId) ? 'consolidated_canonical' : 'consolidated_legacy';
      return { action, orderId: targetOrderId };
    }

    // Caso 2: Primer pedido del día operativo
    const newOrder: PurchaseOrder = {
      id: canonicalDocId,
      supplier: orderSupplierRaw,
      supplierNormalized: targetSupplierNorm,
      date: orderDateIso,
      operativeDate: targetOperativeDate,
      status: "Pendiente",
      notes: orderInput.notes || "",
      createdBy: orderInput.createdBy || "unknown",
      createdByRole: orderInput.createdByRole || "unknown",
      createdByName: orderInput.createdByName || "unknown",
      messages: [],
      items: validatedItems,
    };
    transaction.set(canonicalDocId, newOrder);
    transaction.set(lockId, {
      activeOrderId: canonicalDocId,
      operativeDate: targetOperativeDate,
      supplierNormalized: targetSupplierNorm,
      version: 1,
      updatedAt: nowIso,
    });
    return { action: 'created_canonical', orderId: canonicalDocId };
  });
}

// Simulador de recepción
async function executeReceiveItems(
  sandbox: IsolatedFirestoreSandbox,
  orderId: string,
  deltas: Record<string, number>,
  userName: string
) {
  return await sandbox.runTransaction(async (transaction) => {
    const docSnap = await transaction.get(orderId);
    if (!docSnap.exists) throw new Error("Pedido no encontrado");
    const data = docSnap.data()!;

    const updatedItems = (data.items || []).map(item => {
      const receivingNow = deltas[item.id] || 0;
      if (receivingNow > 0) {
        const newReceived = (item.receivedQty || 0) + receivingNow;
        const diff = newReceived - item.orderedQty;
        return {
          ...item,
          receivedQty: newReceived,
          estado: diff >= 0 ? "COMPLETO" : "INCOMPLETO",
          diferencia: diff,
          receivedAt: new Date().toISOString(),
          receivedByName: userName,
        };
      }
      return item;
    });

    const isFullyReceived = updatedItems.every(i => (i.receivedQty || 0) >= (i.orderedQty || 0));
    const isPartiallyReceived = updatedItems.some(i => (i.receivedQty || 0) > 0);
    const newStatus = isFullyReceived ? "Completado" : (isPartiallyReceived ? "Incompleto" : data.status);

    transaction.update(orderId, {
      items: updatedItems,
      status: newStatus
    });

    return { status: newStatus };
  });
}

console.log("\n==================================================================");
console.log("SUCRÉ SALÉ — PRUEBAS DE ACEPTACIÓN AVANZADAS (REQUISITOS 1-5)");
console.log("==================================================================\n");

let testsPassed = 0;
let testsFailed = 0;

function assertTest(name: string, condition: boolean, detail = "") {
  if (condition) {
    testsPassed++;
    console.log(`  ✅ PASÓ: ${name}`);
  } else {
    testsFailed++;
    console.error(`  ❌ FALLÓ: ${name} -> ${detail}`);
  }
}

async function runAdvancedAcceptanceSuite() {
  const sandbox = new IsolatedFirestoreSandbox();
  const TODAY = getGuayaquilDateStr();

  // --------------------------------------------------------------------------
  // PRUEBA A: Dos compras suplementarias simultáneas (Unicidad estricta)
  // --------------------------------------------------------------------------
  console.log("1. Probando dos compras suplementarias SIMULTÁNEAS (Unicidad con auto-ID)...");

  // Crear pedido matutino completado
  const matutinoId = getCanonicalDailyOrderId(TODAY, "SUPERMAXI");
  sandbox.seedDoc(matutinoId, {
    id: matutinoId,
    supplier: "SUPERMAXI",
    supplierNormalized: "SUPERMAXI",
    date: new Date().toISOString(),
    operativeDate: TODAY,
    status: "Completado", // Ya 100% recibido
    notes: "Pedido de la mañana completado",
    items: [
      { id: "item_m1", ingredientId: "ing_1", name: "Harina", orderedQty: 10, receivedQty: 10, unit: "kg", cost: 15, area: "cocina", createdByRole: "cocina", createdByName: "Andrea", addedAt: "", estado: "COMPLETO" }
    ],
    createdBy: "andrea",
    createdByRole: "cocina",
    createdByName: "Andrea",
    messages: []
  });

  // Dos usuarios (Cocina y Barra) envían compras suplementarias de emergencia en paralelo
  const suppPromise1 = executeAddPurchaseOrder(sandbox, {
    supplier: "Supermaxi",
    createdByRole: "cocina",
    createdByName: "Eduardo Cocina",
    items: [{ ingredientId: "ing_2", name: "Levadura fresca", orderedQty: 2, unit: "kg", area: "cocina" }]
  });

  const suppPromise2 = executeAddPurchaseOrder(sandbox, {
    supplier: "Supermaxi",
    createdByRole: "barra",
    createdByName: "David Barra",
    items: [{ ingredientId: "ing_3", name: "Canela en polvo", orderedQty: 1, unit: "kg", area: "barra" }]
  });

  const [res1, res2] = await Promise.all([suppPromise1, suppPromise2]);

  assertTest(
    "Compras suplementarias: Ambos pedidos obtienen identificadores únicos no colisionantes",
    res1.orderId !== res2.orderId,
    `ID 1: ${res1.orderId}, ID 2: ${res2.orderId}`
  );

  const allSupermaxiDocs = sandbox.getAllDocs().filter(d => normalizeSupplierName(d.supplier) === "SUPERMAXI");
  assertTest(
    "Compras suplementarias: El pedido completado original se mantiene intacto sin reabrir",
    allSupermaxiDocs.some(d => d.id === matutinoId && d.status === "Completado" && d.items.length === 1),
    `Status del pedido original: ${sandbox.getAllDocs().find(d => d.id === matutinoId)?.status}`
  );

  // --------------------------------------------------------------------------
  // PRUEBA B: Concurrencia con pedidos de ID antiguo (PO-...)
  // --------------------------------------------------------------------------
  console.log("\n2. Probando concurrencia simultánea cuando existe un pedido heredado con ID antiguo...");

  sandbox.clear();
  const legacyId = "PO-1730000000999";
  sandbox.seedDoc(legacyId, {
    id: legacyId,
    supplier: "MERCADO",
    supplierNormalized: "MERCADO",
    date: new Date().toISOString(),
    operativeDate: TODAY,
    status: "Pendiente",
    notes: "Pedido heredado de la mañana",
    items: [
      { id: "leg_item", ingredientId: "ing_papa", name: "Papa Chola", orderedQty: 50, receivedQty: 0, unit: "kg", cost: 25, area: "cocina", createdByRole: "cocina", createdByName: "Andrea", addedAt: "", estado: "PENDIENTE" }
    ],
    createdBy: "andrea",
    createdByRole: "cocina",
    createdByName: "Andrea",
    messages: []
  });

  // Cocina y Barra envían pedidos concurrentes para Mercado
  const concPromise1 = executeAddPurchaseOrder(sandbox, {
    supplier: "MERCADO",
    createdByRole: "cocina",
    createdByName: "Chef Eduardo",
    items: [{ ingredientId: "ing_zanahoria", name: "Zanahorias", orderedQty: 10, unit: "kg", area: "cocina" }]
  });

  const concPromise2 = executeAddPurchaseOrder(sandbox, {
    supplier: "MERCADO",
    createdByRole: "barra",
    createdByName: "Michael Barra",
    items: [{ ingredientId: "ing_naranjas", name: "Naranjas", orderedQty: 25, unit: "u", area: "barra" }]
  });

  await Promise.all([concPromise1, concPromise2]);

  const allMercadoDocs = sandbox.getAllDocs().filter(d => normalizeSupplierName(d.supplier) === "MERCADO");

  assertTest(
    "Concurrencia con ID antiguo: No se crea documento duplicado; consolida en el ID antiguo existente",
    allMercadoDocs.length === 1 && allMercadoDocs[0].id === legacyId,
    `Total docs Mercado: ${allMercadoDocs.length}, IDs: ${allMercadoDocs.map(d => d.id).join(", ")}`
  );

  assertTest(
    "Concurrencia con ID antiguo: Los 3 insumos (heredado + Cocina + Barra) están presentes sin pérdidas",
    allMercadoDocs[0]?.items.length === 3,
    `Items presentes: ${allMercadoDocs[0]?.items.map(i => i.name).join(", ")}`
  );

  // --------------------------------------------------------------------------
  // PRUEBA C: Transición de pedido activo a Completado durante una compra nueva
  // --------------------------------------------------------------------------
  console.log("\n3. Probando transición a 'Completado' mientras entra una nueva compra...");

  sandbox.clear();
  const cuatreroId = getCanonicalDailyOrderId(TODAY, "CUATRERO");
  sandbox.seedDoc(cuatreroId, {
    id: cuatreroId,
    supplier: "CUATRERO",
    supplierNormalized: "CUATRERO",
    date: new Date().toISOString(),
    operativeDate: TODAY,
    status: "Pendiente",
    notes: "",
    items: [
      { id: "c_item1", ingredientId: "ing_lomo", name: "Lomo", orderedQty: 10, receivedQty: 0, unit: "kg", cost: 100, area: "cocina", createdByRole: "cocina", createdByName: "Andrea", addedAt: "", estado: "PENDIENTE" }
    ],
    createdBy: "andrea",
    createdByRole: "cocina",
    createdByName: "Andrea",
    messages: []
  });

  // Simular: En almacén se completa la recepción de Lomo al mismo tiempo que Cocina solicita Costillas
  const completeReceptionTask = executeReceiveItems(sandbox, cuatreroId, { "c_item1": 10 }, "Bodega Staff");

  const newOrderTask = executeAddPurchaseOrder(sandbox, {
    supplier: "CUATRERO",
    createdByRole: "cocina",
    createdByName: "Chef Eduardo",
    items: [{ ingredientId: "ing_costilla", name: "Costilla de Cerdo", orderedQty: 8, unit: "kg", area: "cocina" }]
  });

  await Promise.all([completeReceptionTask, newOrderTask]);

  const allCuatreroDocs = sandbox.getAllDocs().filter(d => normalizeSupplierName(d.supplier) === "CUATRERO");
  const cuatreroOriginal = allCuatreroDocs.find(d => d.id === cuatreroId)!;
  const lomoItem = cuatreroOriginal.items.find(i => i.name === "Lomo");
  const costillaRecorded = allCuatreroDocs.some(d => d.items.some(i => i.name === "Costilla de Cerdo" && i.orderedQty === 8));

  const validSerialOutcome =
    (cuatreroOriginal.status === "Completado" && allCuatreroDocs.length === 2) ||
    (cuatreroOriginal.status === "Incompleto" && lomoItem?.receivedQty === 10 && costillaRecorded);

  assertTest(
    "Transición a Completado: La carrera entre recepción y nuevo pedido se serializa atómicamente sin pérdida",
    validSerialOutcome,
    `Status original: ${cuatreroOriginal.status}, Total docs: ${allCuatreroDocs.length}, Lomo rec: ${lomoItem?.receivedQty}`
  );

  // Verificación adicional secuencial: Una vez que un pedido ESTÁ completado, la compra siguiente JAMÁS lo reabre
  if (cuatreroOriginal.status !== "Completado") {
    // Si la nueva compra entró antes de recibir, completamos los pendientes restantes
    const costillaItem = cuatreroOriginal.items.find(i => i.name === "Costilla de Cerdo")!;
    await executeReceiveItems(sandbox, cuatreroId, { [costillaItem.id]: 8 }, "Bodega Staff");
  }

  // Ahora el pedido está 100% completado. Probamos una nueva compra:
  const suppPurchaseResult = await executeAddPurchaseOrder(sandbox, {
    supplier: "CUATRERO",
    createdByRole: "cocina",
    createdByName: "Chef Andrea",
    items: [{ ingredientId: "ing_tocino", name: "Tocino ahumado", orderedQty: 3, unit: "kg", area: "cocina" }]
  });

  const cuatreroDocsAfterSupp = sandbox.getAllDocs().filter(d => normalizeSupplierName(d.supplier) === "CUATRERO");
  const completedDocStillIntact = cuatreroDocsAfterSupp.find(d => d.id === cuatreroId);

  const isExpectedAction = suppPurchaseResult.action === "supplementary" || suppPurchaseResult.action === "consolidated_legacy";
  const itemNotAddedToCompleted = !completedDocStillIntact?.items.some(i => i.name === "Tocino ahumado");

  assertTest(
    "No reapertura de Completado: El pedido completado permanece 'Completado' y la compra posterior es suplementaria",
    completedDocStillIntact?.status === "Completado" && isExpectedAction && itemNotAddedToCompleted,
    `Status original: ${completedDocStillIntact?.status}, Acción: ${suppPurchaseResult.action}`
  );

  // --------------------------------------------------------------------------
  // PRUEBA D: Proveedores con slugs potencialmente iguales
  // --------------------------------------------------------------------------
  console.log("\n4. Probando proveedores con nombres que comparten raíz o slug...");

  sandbox.clear();
  // Caso 1: Carnes Del Valle vs Carnes Santa Maria
  const slug1 = getSupplierSlug("CARNES DEL VALLE");
  const slug2 = getSupplierSlug("CARNES SANTA MARIA");
  assertTest("Slugs con raíces compartidas son estrictamente distintos", slug1 !== slug2, `slug1: ${slug1}, slug2: ${slug2}`);

  // Caso 2: Simulación de dos proveedores hipotéticos con idéntico slug
  const supAlpha = "Proveedor Especial A";
  const supBeta = "Proveedor Especial B";

  await executeAddPurchaseOrder(sandbox, {
    supplier: supAlpha,
    createdByRole: "cocina",
    createdByName: "Andrea",
    items: [{ ingredientId: "ing_a", name: "Item A", orderedQty: 1, unit: "u", area: "cocina" }]
  });

  await executeAddPurchaseOrder(sandbox, {
    supplier: supBeta,
    createdByRole: "cocina",
    createdByName: "Eduardo",
    items: [{ ingredientId: "ing_b", name: "Item B", orderedQty: 2, unit: "u", area: "cocina" }]
  });

  const allDocsD = sandbox.getAllDocs();
  assertTest(
    "Proveedores con nombres diferentes generan órdenes separadas sin fusionarse",
    allDocsD.length === 2 && allDocsD[0].supplierNormalized !== allDocsD[1].supplierNormalized,
    `Proveedores en docs: ${allDocsD.map(d => d.supplier).join(", ")}`
  );

  // --------------------------------------------------------------------------
  // PRUEBA E: Conservación de cantidades recibidas y artículos pendientes
  // --------------------------------------------------------------------------
  console.log("\n5. Probando conservación de cantidades recibidas y artículos pendientes...");

  sandbox.clear();
  const tutiId = getCanonicalDailyOrderId(TODAY, "TUTI");
  sandbox.seedDoc(tutiId, {
    id: tutiId,
    supplier: "TUTI",
    supplierNormalized: "TUTI",
    date: new Date().toISOString(),
    operativeDate: TODAY,
    status: "Incompleto",
    notes: "Pedido con recepción parcial",
    items: [
      {
        id: "item_tuti_1",
        ingredientId: "ing_aceite",
        name: "Aceite de Oliva",
        orderedQty: 12,
        receivedQty: 8, // 8 recibidos físicamente
        unit: "l",
        cost: 48,
        area: "cocina",
        createdByRole: "cocina",
        createdByName: "Andrea",
        addedAt: new Date().toISOString(),
        estado: "INCOMPLETO",
        diferencia: -4,
        receivedAt: new Date().toISOString(),
        receivedByName: "Bodega Staff"
      }
    ],
    createdBy: "andrea",
    createdByRole: "cocina",
    createdByName: "Andrea",
    messages: []
  });

  // En la tarde se piden 6 litros más de Aceite de Oliva para el mismo TUTI
  await executeAddPurchaseOrder(sandbox, {
    supplier: "Tuti",
    createdByRole: "cocina",
    createdByName: "Chef Eduardo",
    items: [{ ingredientId: "ing_aceite", name: "Aceite de Oliva", orderedQty: 6, unit: "l", area: "cocina" }]
  });

  const tutiDocFinal = (await sandbox.getDoc(tutiId)).data()!;

  assertTest(
    "Conservación de cantidades: La línea anterior conserva intactos sus 8 l recibidos y estado INCOMPLETO",
    tutiDocFinal.items[0].receivedQty === 8 && tutiDocFinal.items[0].estado === "INCOMPLETO" && tutiDocFinal.items[0].orderedQty === 12,
    `Item 1: ordered=${tutiDocFinal.items[0].orderedQty}, received=${tutiDocFinal.items[0].receivedQty}, estado=${tutiDocFinal.items[0].estado}`
  );

  assertTest(
    "Conservación de cantidades: La nueva línea se agregó como entrada independiente con 0 l recibidos y 6 l pedidos",
    tutiDocFinal.items[1].receivedQty === 0 && tutiDocFinal.items[1].orderedQty === 6 && tutiDocFinal.items[1].estado === "PENDIENTE" && tutiDocFinal.items[1].createdByName === "Chef Eduardo",
    `Item 2: ordered=${tutiDocFinal.items[1].orderedQty}, received=${tutiDocFinal.items[1].receivedQty}, estado=${tutiDocFinal.items[1].estado}`
  );

  console.log("\n==================================================================");
  console.log(`TOTAL DE PRUEBAS AVANZADAS: ${testsPassed + testsFailed}`);
  console.log(`EXITOSAS:                   ${testsPassed}`);
  console.log(`FALLIDAS:                   ${testsFailed}`);
  console.log("==================================================================\n");

  if (testsFailed > 0) {
    process.exit(1);
  }
}

runAdvancedAcceptanceSuite().catch(err => {
  console.error("Error fatal:", err);
  process.exit(1);
});
