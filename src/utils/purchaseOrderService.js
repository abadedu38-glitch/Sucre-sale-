import {
  getGuayaquilDateStr,
  normalizeSupplierName,
  getCanonicalDailyOrderId,
  isOrderEligibleForConsolidation,
} from "./orderConsolidationUtils.js";
import { normalizeOperationalArea } from "./roleUtils.js";

/**
 * Resuelve el área operativa de un ítem o pedido usando únicamente fuentes explícitas
 * y verificables (área del ítem, área del pedido, rol explícito de área, o perfil único en usersList).
 * Nunca asigna un área arbitraria ni usa listas fijas de nombres o correos.
 */
export function resolveOrderItemArea(itemArea, order = {}, usersList = []) {
  const fromItem = normalizeOperationalArea(itemArea);
  if (fromItem) return fromItem;

  const fromOrder = normalizeOperationalArea(order?.area);
  if (fromOrder) return fromOrder;

  const fromCreatedByArea = normalizeOperationalArea(order?.createdByArea);
  if (fromCreatedByArea) return fromCreatedByArea;

  const fromOrderRole = normalizeOperationalArea(order?.createdByRole);
  if (fromOrderRole) return fromOrderRole;

  const roleLower = String(order?.createdByRole || "").toLowerCase().trim();
  if (
    order?.createdBy &&
    Array.isArray(usersList) &&
    roleLower !== "admin" &&
    roleLower !== "super_admin"
  ) {
    const emailTarget = String(order.createdBy).toLowerCase().trim();
    const matchedUser = usersList.find(
      (u) => String(u?.email || "").toLowerCase().trim() === emailTarget
    );
    if (matchedUser) {
      const profileRole = normalizeOperationalArea(matchedUser.role);
      if (profileRole) return profileRole;
      const areas = Array.isArray(matchedUser.areas) ? matchedUser.areas : [];
      const opAreas = [...new Set(areas.map(normalizeOperationalArea).filter(Boolean))];
      if (opAreas.length === 1) return opAreas[0];
    }
  }

  return null;
}

/**
 * Valida los ítems y metadatos del pedido antes de cualquier escritura en Firestore.
 */
export function validateAndPrepareOrderItems(order = {}, usersList = []) {
  const rawItems = Array.isArray(order?.items) ? order.items : [];
  if (rawItems.length === 0) {
    throw new Error("El pedido debe incluir al menos un insumo.");
  }

  return rawItems.map((i) => {
    const finalArea = resolveOrderItemArea(i?.area, order, usersList);
    if (!finalArea) {
      throw new Error(
        "Área no definida. Seleccione explícitamente Cocina o Barra antes de guardar el pedido."
      );
    }

    const qty = Number(i?.orderedQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Cantidad inválida para "${i?.name || "insumo"}".`);
    }

    return {
      ...i,
      orderedQty: qty,
      receivedQty: Number(i?.receivedQty || 0),
      cost: Number(i?.cost || 0),
      id:
        i?.id ||
        `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      area: finalArea,
      createdByRole: order.createdByRole || "unknown",
      createdByName: order.createdByName || "unknown",
      addedAt: new Date().toISOString(),
      estado: i?.estado || "PENDIENTE",
    };
  });
}

function buildSubmissionDedupKey(order, targetOperativeDate, targetSupplierNorm, validatedItems) {
  if (order?.submissionId) {
    return `sub:${order.submissionId}`;
  }
  const itemSig = validatedItems
    .map((it) => `${it.ingredientId || it.name}:${it.orderedQty}:${it.unit}:${it.area}`)
    .sort()
    .join("|");
  return `sig:${targetOperativeDate}:${targetSupplierNorm}:${order?.createdBy || ""}:${itemSig}`;
}

function mergeOrderNotes(existingNotes, newNotes, authorName) {
  const current = existingNotes || "";
  if (newNotes && newNotes.trim()) {
    return current
      ? `${current}\n[${authorName || "Nota"}]: ${newNotes.trim()}`
      : newNotes.trim();
  }
  return current;
}

function isNetworkOrOfflineError(err) {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  return (
    code === "unavailable" ||
    msg.includes("offline") ||
    msg.includes("network") ||
    msg.includes("failed to get document") ||
    msg.includes("failed to fetch")
  );
}

/**
 * Ejecuta el registro y consolidación transaccional de un pedido de compra.
 * Conserva runTransaction + order_coordination_locks para concurrencia Cocina/Barra,
 * actualiza activeOrderId al crear pedidos suplementarios, y protege contra duplicados por doble clic.
 */
export async function executeAddPurchaseOrder({
  order,
  isBodega = false,
  isOnline = typeof navigator !== "undefined" ? navigator.onLine : true,
  usersList = [],
  purchases = null,
  purchasesLoaded = false,
  firestore,
  inFlightMap = null,
}) {
  if (isBodega) {
    throw new Error(
      "Acceso denegado: Los usuarios con rol Bodega no pueden crear ni consolidar pedidos."
    );
  }

  const { db, doc, collection, query, where, getDocs, runTransaction } = firestore;

  const orderSupplierRaw = (order?.supplier || "Varios").trim();
  const targetSupplierNorm = normalizeSupplierName(orderSupplierRaw);
  const orderDateIso = order?.date || new Date().toISOString();
  const targetOperativeDate = getGuayaquilDateStr(orderDateIso);
  const canonicalId = getCanonicalDailyOrderId(targetOperativeDate, targetSupplierNorm);

  // 1. Validación estricta de área e ítems ANTES de consultar o escribir en Firestore
  const validatedItems = validateAndPrepareOrderItems(order, usersList);

  // 2. Verificar conectividad antes de intentar transacción
  if (isOnline === false) {
    throw new Error(
      "Sin conexión a internet: El pedido NO se ha confirmado ni guardado. Sus productos se conservan en el formulario para reintentar."
    );
  }

  const dedupKey = buildSubmissionDedupKey(
    order,
    targetOperativeDate,
    targetSupplierNorm,
    validatedItems
  );

  // Protección contra doble clic concurrente en el mismo cliente
  if (inFlightMap && inFlightMap.has(dedupKey)) {
    return await inFlightMap.get(dedupKey);
  }

  const runPromise = (async () => {
    try {
      const lockRef = doc(
        db,
        "order_coordination_locks",
        `${targetOperativeDate}_${targetSupplierNorm}`
      );
      const canonicalDocRef = doc(db, "purchases", canonicalId);

      // Resolver candidato activo desde el estado sincronizado en tiempo real cuando ya está cargado;
      // evitar un getDocs global secuencial en cada guardado salvo si el caché en memoria aún no cargó.
      let hintActiveId = null;
      if (Array.isArray(purchases) && purchases.length > 0) {
        const eligibleLocal = purchases
          .filter((d) =>
            isOrderEligibleForConsolidation(d, targetSupplierNorm, targetOperativeDate)
          )
          .sort(
            (a, b) =>
              new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
          );
        hintActiveId = eligibleLocal[0]?.id ? String(eligibleLocal[0].id) : null;
      } else if (!purchasesLoaded) {
        const qActive = query(
          collection(db, "purchases"),
          where("status", "in", [
            "Pendiente",
            "Incompleto",
            "Parcial",
            "Recibido con Incidencia",
          ])
        );
        const activeSnap = await getDocs(qActive);
        const eligibleActiveDocs = activeSnap.docs
          .filter((d) =>
            isOrderEligibleForConsolidation(
              d.data(),
              targetSupplierNorm,
              targetOperativeDate
            )
          )
          .sort(
            (a, b) =>
              new Date(b.data().date || 0).getTime() -
              new Date(a.data().date || 0).getTime()
          );
        hintActiveId = eligibleActiveDocs[0]?.id || null;
      }

      return await runTransaction(db, async (transaction) => {
        // FASE 1: LECTURAS EN PARALELO (sin rondas secuenciales innecesarias)
        const hintDocRef =
          hintActiveId && hintActiveId !== canonicalId
            ? doc(db, "purchases", hintActiveId)
            : null;
        const initialReads = [
          transaction.get(lockRef),
          transaction.get(canonicalDocRef),
        ];
        if (hintDocRef) {
          initialReads.push(transaction.get(hintDocRef));
        }

        const [lockSnap, canonicalSnap, hintSnap = null] = await Promise.all(
          initialReads
        );

        const lockActiveOrderId = lockSnap.exists()
          ? lockSnap.data().activeOrderId
          : null;
        const primaryTargetId = lockActiveOrderId || hintActiveId || canonicalId;

        let primaryDocRef;
        let primarySnap;
        if (primaryTargetId === canonicalId) {
          primaryDocRef = canonicalDocRef;
          primarySnap = canonicalSnap;
        } else if (hintDocRef && primaryTargetId === hintActiveId) {
          primaryDocRef = hintDocRef;
          primarySnap = hintSnap;
        } else {
          primaryDocRef = doc(db, "purchases", primaryTargetId);
          primarySnap = await transaction.get(primaryDocRef);
        }

        let fallbackDocRef = null;
        let fallbackSnap = null;
        if (hintActiveId && hintActiveId !== primaryTargetId) {
          if (hintActiveId === canonicalId) {
            fallbackDocRef = canonicalDocRef;
            fallbackSnap = canonicalSnap;
          } else if (hintDocRef) {
            fallbackDocRef = hintDocRef;
            fallbackSnap = hintSnap;
          }
        }

        // FASE 2: ESCRITURAS
        const nowIso = new Date().toISOString();
        const nextVersion = ((lockSnap.exists() ? lockSnap.data().version : 0) || 0) + 1;
        const submissionId = order?.submissionId || null;

        const isAlreadyProcessed = (data) => {
          if (!submissionId) return false;
          const processed = Array.isArray(data?.processedSubmissions)
            ? data.processedSubmissions
            : [];
          return processed.includes(submissionId);
        };

        const consolidateIntoOrder = (targetDocRef, targetData, statusTag) => {
          if (isAlreadyProcessed(targetData)) {
            return { orderId: targetDocRef.id, status: "deduplicated" };
          }
          const currentItems = targetData.items || [];
          const updatedItems = [...currentItems, ...validatedItems];
          const updatedNotes = mergeOrderNotes(
            targetData.notes,
            order?.notes,
            order?.createdByName
          );
          const nextProcessed = submissionId
            ? [...(targetData.processedSubmissions || []), submissionId]
            : targetData.processedSubmissions || [];

          transaction.update(
            targetDocRef,
            JSON.parse(
              JSON.stringify({
                items: updatedItems,
                notes: updatedNotes,
                operativeDate: targetOperativeDate,
                supplierNormalized: targetSupplierNorm,
                lastUpdatedAt: nowIso,
                lastUpdatedByName: order?.createdByName || "unknown",
                ...(submissionId ? { processedSubmissions: nextProcessed } : {}),
              })
            )
          );

          transaction.set(
            lockRef,
            {
              activeOrderId: targetDocRef.id,
              operativeDate: targetOperativeDate,
              supplierNormalized: targetSupplierNorm,
              version: nextVersion,
              updatedAt: nowIso,
              ...(submissionId ? { lastSubmissionId: submissionId } : {}),
            },
            { merge: true }
          );

          return { orderId: targetDocRef.id, status: statusTag };
        };

        const createSupplementaryOrder = () => {
          if (
            submissionId &&
            lockSnap.exists() &&
            lockSnap.data().lastSubmissionId === submissionId
          ) {
            return {
              orderId: lockSnap.data().activeOrderId || primaryTargetId,
              status: "deduplicated",
            };
          }

          const autoGenId = doc(collection(db, "purchases")).id;
          const supplementId = `${canonicalId}_${autoGenId}`;
          const supplementDocRef = doc(db, "purchases", supplementId);
          const newOrder = {
            id: supplementId,
            supplier: orderSupplierRaw,
            supplierNormalized: targetSupplierNorm,
            date: orderDateIso,
            operativeDate: targetOperativeDate,
            status: "Pendiente",
            notes: order?.notes || "",
            createdBy: order?.createdBy || "unknown",
            createdByRole: order?.createdByRole || "unknown",
            createdByName: order?.createdByName || "unknown",
            area: validatedItems[0]?.area || order?.area || null,
            messages: order?.messages || [],
            items: validatedItems,
            ...(submissionId ? { processedSubmissions: [submissionId] } : {}),
          };

          transaction.set(
            supplementDocRef,
            JSON.parse(JSON.stringify(newOrder))
          );
          // Actualizar activeOrderId al pedido suplementario para que el 2do suplementario consolide aquí
          transaction.set(
            lockRef,
            {
              activeOrderId: supplementId,
              operativeDate: targetOperativeDate,
              supplierNormalized: targetSupplierNorm,
              version: nextVersion,
              updatedAt: nowIso,
              ...(submissionId ? { lastSubmissionId: submissionId } : {}),
            },
            { merge: true }
          );

          return { orderId: supplementId, status: "created_supplement" };
        };

        // Caso A: La orden primaria existe y es elegible para consolidación
        if (
          primarySnap.exists() &&
          isOrderEligibleForConsolidation(
            primarySnap.data(),
            targetSupplierNorm,
            targetOperativeDate
          )
        ) {
          return consolidateIntoOrder(
            primaryDocRef,
            primarySnap.data(),
            "consolidated"
          );
        }

        // Caso B: La orden primaria está completada/cancelada, pero ya existe una suplementaria activa elegible
        if (
          fallbackSnap &&
          fallbackSnap.exists() &&
          isOrderEligibleForConsolidation(
            fallbackSnap.data(),
            targetSupplierNorm,
            targetOperativeDate
          )
        ) {
          return consolidateIntoOrder(
            fallbackDocRef,
            fallbackSnap.data(),
            "consolidated_fallback"
          );
        }

        // Caso C: La orden primaria existe pero está completada o cancelada (no reabrir nunca)
        if (primarySnap.exists()) {
          return createSupplementaryOrder();
        }

        // Caso D: La orden primaria no existía; revisar canonicalSnap si era distinta
        if (canonicalSnap && canonicalSnap.exists()) {
          if (
            isOrderEligibleForConsolidation(
              canonicalSnap.data(),
              targetSupplierNorm,
              targetOperativeDate
            )
          ) {
            return consolidateIntoOrder(
              canonicalDocRef,
              canonicalSnap.data(),
              "consolidated_canonical"
            );
          }
          return createSupplementaryOrder();
        }

        // Caso E: Primer pedido del día operativo para este proveedor
        const newOrder = {
          id: canonicalDocRef.id,
          supplier: orderSupplierRaw,
          supplierNormalized: targetSupplierNorm,
          date: orderDateIso,
          operativeDate: targetOperativeDate,
          status: "Pendiente",
          notes: order?.notes || "",
          createdBy: order?.createdBy || "unknown",
          createdByRole: order?.createdByRole || "unknown",
          createdByName: order?.createdByName || "unknown",
          area: validatedItems[0]?.area || order?.area || null,
          messages: order?.messages || [],
          items: validatedItems,
          ...(submissionId ? { processedSubmissions: [submissionId] } : {}),
        };
        transaction.set(canonicalDocRef, JSON.parse(JSON.stringify(newOrder)));
        transaction.set(
          lockRef,
          {
            activeOrderId: canonicalDocRef.id,
            operativeDate: targetOperativeDate,
            supplierNormalized: targetSupplierNorm,
            version: 1,
            updatedAt: nowIso,
            ...(submissionId ? { lastSubmissionId: submissionId } : {}),
          },
          { merge: true }
        );

        return { orderId: canonicalDocRef.id, status: "created_canonical" };
      });
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        throw new Error(
          "Error de conexión con Firestore: El pedido NO se ha confirmado ni guardado. Sus productos se conservan en el formulario para reintentar."
        );
      }
      throw err;
    } finally {
      if (inFlightMap) {
        inFlightMap.delete(dedupKey);
      }
    }
  })();

  if (inFlightMap) {
    inFlightMap.set(dedupKey, runPromise);
  }

  return await runPromise;
}
