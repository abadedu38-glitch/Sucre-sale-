export function normalizeOperationalArea(value) {
  const v = String(value || "").trim().toLowerCase();
  if (v === "cocina") return "cocina";
  if (v === "barra") return "barra";
  return null;
}

/**
 * Resuelve el área operativa explícita de un usuario usando fuentes verificables:
 * 1. Área seleccionada activamente en la sesión (`selectedArea`).
 * 2. Rol explícito (`cocina` o `barra`).
 * 3. Para usuarios no administradores, su perfil en Firestore (`userData.role` o `userData.areas` cuando es única).
 * Nunca deduce el área por listas fijas de nombres o correos.
 */
export function resolveExplicitUserArea({ selectedArea, role, userData } = {}) {
  const fromSession = normalizeOperationalArea(selectedArea);
  if (fromSession) return fromSession;

  const normalizedRole = String(role || "").trim().toLowerCase();
  const fromRole = normalizeOperationalArea(normalizedRole);
  if (fromRole) return fromRole;

  if (normalizedRole !== "admin" && normalizedRole !== "super_admin") {
    const fromProfileRole = normalizeOperationalArea(userData?.role);
    if (fromProfileRole) return fromProfileRole;

    const areas = Array.isArray(userData?.areas) ? userData.areas : [];
    const operationalAreas = [...new Set(areas.map(normalizeOperationalArea).filter(Boolean))];
    if (operationalAreas.length === 1) return operationalAreas[0];
  }

  return null;
}

/**
 * Indica si el usuario puede (o debe) seleccionar explícitamente entre Cocina y Barra
 * al registrar un pedido (administradores o personal con múltiples áreas asignadas).
 */
export function canUserChooseOrderArea({ role, userData } = {}) {
  const r = String(role || "").trim().toLowerCase();
  if (r === "admin" || r === "super_admin") return true;
  const areas = Array.isArray(userData?.areas) ? userData.areas : [];
  const operationalAreas = [...new Set(areas.map(normalizeOperationalArea).filter(Boolean))];
  if (operationalAreas.length > 1) return true;
  // Si no tiene un área operativa única (ej. Salón o rol sin área), debe poder elegir Cocina o Barra explícitamente
  const explicitRoleArea = normalizeOperationalArea(r) || normalizeOperationalArea(userData?.role);
  return !explicitRoleArea && operationalAreas.length === 0;
}

/**
 * Obtiene el área inicial para un selector de formulario solo si existe una fuente
 * explícita y verificable; de lo contrario retorna "" para exigir selección explícita.
 */
export function getInitialSelectableArea({ selectedArea, role, userData } = {}) {
  const fromSession = normalizeOperationalArea(selectedArea);
  if (fromSession) return fromSession;

  const fromRole = normalizeOperationalArea(role);
  if (fromRole) return fromRole;

  const fromProfileRole = normalizeOperationalArea(userData?.role);
  if (fromProfileRole) return fromProfileRole;

  const areas = Array.isArray(userData?.areas) ? userData.areas : [];
  const operationalAreas = [...new Set(areas.map(normalizeOperationalArea).filter(Boolean))];
  if (operationalAreas.length === 1) return operationalAreas[0];

  return "";
}

/**
 * Compatibilidad para visualización de registros históricos usando únicamente
 * campos explícitos de rol/área (sin listas fijas de nombres o correos).
 */
export const getCorrectRole = (_name, role) => {
  const r = String(role || "").trim().toLowerCase();
  if (r === "barra") return "barra";
  if (r === "cocina") return "cocina";
  if (!r || r === "unknown") return "unknown";
  return r;
};
