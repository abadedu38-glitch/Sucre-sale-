/**
 * Utilidades para la regla definitiva de consolidación de compras de Sucré Salé.
 * 
 * Reglas:
 * 1. Zona horaria fija: America/Guayaquil (UTC-5 todo el año).
 * 2. Consolidación por proveedor normalizado + fecha operativa.
 * 3. Compras del mismo proveedor y misma fecha operativa se consolidan.
 * 4. Compras de fechas diferentes permanecen en pedidos separados.
 * 5. Pedidos completados nunca se reabren ni modifican.
 */

export const TIMEZONE_GUAYAQUIL = 'America/Guayaquil';

/**
 * Obtiene la fecha operativa en formato 'YYYY-MM-DD' para la zona horaria America/Guayaquil.
 * @param {Date|string|number} dateInput 
 * @returns {string} Fecha en formato 'YYYY-MM-DD'
 */
export function getGuayaquilDateStr(dateInput = new Date()) {
  if (!dateInput) return "";

  // Si ya viene formateado como 'YYYY-MM-DD' (ej. operativeDate almacenado), devolverlo directamente
  // para evitar desfasarlo a medianoche UTC por la conversión implícita de Date
  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }

  // Soporte para Firestore Timestamp (con método toDate())
  let d;
  if (typeof dateInput === "object" && dateInput !== null && typeof dateInput.toDate === "function") {
    d = dateInput.toDate();
  } else if (dateInput instanceof Date) {
    d = dateInput;
  } else {
    d = new Date(dateInput);
  }

  if (isNaN(d.getTime())) return "";

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE_GUAYAQUIL,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.formatToParts(d);
  const year = parts.find(p => p.type === 'year')?.value;
  const month = parts.find(p => p.type === 'month')?.value;
  const day = parts.find(p => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Normaliza el nombre del proveedor para comparaciones estrictas pero sin discrepancias
 * de mayúsculas, espacios repetidos o tildes (ej. "Italdeli" vs "ITÁLDELI").
 * @param {string} supplier 
 * @returns {string} Nombre normalizado en mayúsculas
 */
export function normalizeSupplierName(supplier) {
  if (!supplier) return "VARIOS";
  return String(supplier)
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remueve diacríticos / tildes
    .replace(/\s+/g, " "); // Colapsa múltiples espacios
}

/**
 * Genera un slug alfanumérico seguro para IDs de documentos de Firestore.
 * @param {string} supplier 
 * @returns {string} Slug del proveedor
 */
export function getSupplierSlug(supplier) {
  return normalizeSupplierName(supplier)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "") || "varios";
}

/**
 * Genera el ID canónico para la orden de compra principal de un proveedor en un día operativo.
 * Esto protege contra creaciones concurrentes mediante transacciones en Firestore.
 * @param {string} operativeDate 'YYYY-MM-DD'
 * @param {string} supplier 
 * @returns {string} ID canónico (ej. 'PO_2026-10-31_supermaxi')
 */
export function getCanonicalDailyOrderId(operativeDate, supplier) {
  const safeDate = operativeDate || getGuayaquilDateStr(new Date());
  const slug = getSupplierSlug(supplier);
  return `PO_${safeDate}_${slug}`;
}

/**
 * Determina si una orden existente es elegible para anexarle nuevos productos.
 * Criterios obligatorios:
 * - Mismo proveedor normalizado.
 * - Misma fecha operativa en America/Guayaquil.
 * - Estatus NO completado y NO cancelado.
 * 
 * @param {object} existingOrder Documento de pedido
 * @param {string} targetSupplierNorm Proveedor normalizado
 * @param {string} targetOperativeDate Fecha operativa 'YYYY-MM-DD'
 * @returns {boolean}
 */
export function isOrderEligibleForConsolidation(existingOrder, targetSupplierNorm, targetOperativeDate) {
  if (!existingOrder) return false;

  // 1. Proveedor normalizado debe coincidir exactamente
  const existingSupplierNorm = normalizeSupplierName(existingOrder.supplier);
  if (existingSupplierNorm !== targetSupplierNorm) return false;

  // 2. Fecha operativa en Guayaquil debe coincidir exactamente
  const existingOpDate = getGuayaquilDateStr(
    existingOrder.operativeDate || existingOrder.date || existingOrder.createdAt
  );
  if (!existingOpDate || existingOpDate !== targetOperativeDate) return false;

  // 3. Regla 6: No reabrir ni modificar pedidos completados o cancelados
  const status = (existingOrder.status || "").toLowerCase().trim();
  if (status === "completado" || status === "cancelado") return false;

  return true;
}

/**
 * Formatea una etiqueta legible del día operativo para la interfaz.
 * @param {string|Date} dateInput 
 * @param {string} [currentOperativeDate] 
 * @returns {string} 'Hoy', 'Ayer', o 'DD mes'
 */
export function formatOperativeDateLabel(dateInput, currentOperativeDate = getGuayaquilDateStr()) {
  const opDate = getGuayaquilDateStr(dateInput);
  if (!opDate) return "";

  if (opDate === currentOperativeDate) {
    return "Hoy";
  }

  // Comprobar si fue ayer
  const todayDate = new Date();
  const yesterday = new Date(todayDate);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayOpDate = getGuayaquilDateStr(yesterday);
  if (opDate === yesterdayOpDate) {
    return "Ayer";
  }

  // Parsear 'YYYY-MM-DD' y formatear a día y mes corto
  try {
    const [y, m, d] = opDate.split("-").map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString("es-EC", { day: "numeric", month: "short" });
  } catch (_) {
    return opDate;
  }
}
