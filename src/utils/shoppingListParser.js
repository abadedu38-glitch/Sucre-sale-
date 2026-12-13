/**
 * @file src/utils/shoppingListParser.js
 * @description Parser inteligente y motor de coincidencia para la función "Pegar lista de compras".
 * Clasifica y asigna proveedores basándose estrictamente en el inventario de Firebase como única fuente de verdad.
 */

import { resolveUnitKey, UNITS } from "./unitConverter.js";

/**
 * Normaliza cadenas de texto para comparaciones robustas (sin acentos, minúsculas, espacios limpios).
 */
export function normalizeText(str) {
  if (!str) return "";
  return String(str)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Limpia números ingresados (soporta comas o puntos decimales, signos de moneda $ y fracciones simples).
 */
export function parseQuantity(raw) {
  if (!raw) return 1;
  const clean = String(raw)
    .trim()
    .replace(/[$€£USDusd]/g, "")
    .replace(",", ".");

  // Fracciones simples como 1/2
  if (clean.includes("/")) {
    const parts = clean.split("/");
    const num = parseFloat(parts[0]);
    const den = parseFloat(parts[1]);
    if (!isNaN(num) && !isNaN(den) && den !== 0) {
      return Number((num / den).toFixed(3));
    }
  }
  const parsed = parseFloat(clean);
  return isNaN(parsed) || parsed <= 0 ? 1 : parsed;
}

/**
 * Busca coincidencias de un nombre en el catálogo de inventario de Firebase.
 * @param {string} rawProductName 
 * @param {Array} inventory - Lista de items de inventario de Firebase
 * Busca coincidencias de un nombre en el catálogo de inventario de Firebase.
 * Normaliza espacios, mayúsculas y acentos, y compara junto con el proveedor si está disponible.
 * @param {string} rawProductName 
 * @param {Array} inventory - Lista de items de inventario de Firebase
 * @param {string|null} writtenSupplier - Proveedor especificado o inferido del bloque
 * @returns {{ match: object|null, matches: Array, isAmbiguous: boolean, score: number }}
 */
export function matchProductInInventory(rawProductName, inventory, writtenSupplier = null) {
  if (!rawProductName || !inventory || inventory.length === 0) {
    return { match: null, matches: [], isAmbiguous: false, score: 0 };
  }

  const normQuery = normalizeText(rawProductName);
  if (!normQuery) {
    return { match: null, matches: [], isAmbiguous: false, score: 0 };
  }

  const normSupplier = writtenSupplier ? normalizeText(writtenSupplier) : null;
  const activeItems = inventory.filter((item) => item.status !== "deleted");

  // 1. Coincidencia exacta de nombre normalizado
  const exactNameMatches = activeItems.filter(
    (item) => normalizeText(item.name) === normQuery
  );

  if (exactNameMatches.length > 0) {
    if (normSupplier) {
      // Filtrar los que coinciden tanto en nombre como en proveedor
      const exactSupplierMatches = exactNameMatches.filter(
        (item) => normalizeText(item.supplier) === normSupplier
      );

      if (exactSupplierMatches.length === 1) {
        // Coincidencia única e inequívoca de nombre y proveedor
        return {
          match: exactSupplierMatches[0],
          matches: exactSupplierMatches,
          isAmbiguous: false,
          score: 100,
        };
      }

      if (exactSupplierMatches.length > 1) {
        // Existen múltiples duplicados exactos para el mismo proveedor!
        // No seleccionar automáticamente: el usuario debe elegir conscientemente
        return {
          match: null,
          matches: exactSupplierMatches,
          isAmbiguous: true,
          score: 100,
        };
      }

      // El nombre existe con exactitud, pero para otro(s) proveedor(es)
      return {
        match: null,
        matches: exactNameMatches,
        isAmbiguous: true,
        score: 85,
      };
    } else {
      // No se especificó proveedor en el texto
      if (exactNameMatches.length === 1) {
        return {
          match: exactNameMatches[0],
          matches: exactNameMatches,
          isAmbiguous: false,
          score: 100,
        };
      }

      // Existen múltiples registros con ese nombre (duplicados o proveedores distintos)
      return {
        match: null,
        matches: exactNameMatches,
        isAmbiguous: true,
        score: 100,
      };
    }
  }

  // 2. Coincidencia difusa / aproximada
  const queryWords = normQuery.split(" ").filter((w) => w.length > 1);
  const scored = [];

  for (const item of activeItems) {
    const normItemName = normalizeText(item.name);
    if (!normItemName) continue;

    let score = 0;

    // Prefijo o sufijo exacto
    if (normItemName.startsWith(normQuery) || normQuery.startsWith(normItemName)) {
      score = 85;
    } else if (normItemName.includes(normQuery) || normQuery.includes(normItemName)) {
      score = 75;
    } else if (queryWords.length > 0) {
      const itemWords = normItemName.split(" ").filter((w) => w.length > 1);
      let matchedWords = 0;
      for (const qw of queryWords) {
        if (itemWords.some((iw) => iw === qw || iw.startsWith(qw) || qw.startsWith(iw))) {
          matchedWords++;
        }
      }
      if (matchedWords === queryWords.length && queryWords.length > 0) {
        score = 65 + (matchedWords / Math.max(itemWords.length, 1)) * 10;
      } else if (matchedWords > 0) {
        score = (matchedWords / queryWords.length) * 50;
      }
    }

    // Bonificación de proveedor si coincide
    if (score >= 40 && normSupplier && normalizeText(item.supplier) === normSupplier) {
      score += 10;
    }

    if (score >= 40) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { match: null, matches: [], isAmbiguous: false, score: 0 };
  }

  const top = scored[0];
  const closeMatches = scored.filter((s) => s.score >= top.score - 10 && s.score >= 50);

  if (closeMatches.length > 1) {
    return {
      match: null, // No auto-seleccionar cuando hay varias opciones cercanas
      matches: closeMatches.map((c) => c.item),
      isAmbiguous: true,
      score: top.score,
    };
  }

  if (top.score >= 60) {
    return {
      match: top.item,
      matches: [top.item],
      isAmbiguous: false,
      score: top.score,
    };
  }

  return { match: null, matches: [], isAmbiguous: false, score: top.score };
}

/**
 * Parsea una sola línea de texto para extraer producto, cantidad, unidad y posible proveedor escrito.
 */
export function parseLine(line) {
  let text = line.trim();
  if (!text) return null;

  // Remover viñetas iniciales como "-", "*", "•", "1.", "1)", etc.
  text = text.replace(/^[\*\-\•\–\—\d+\.\)]+\s*/, "").trim();
  if (!text) return null;

  let writtenSupplier = null;

  // 1. Detectar si hay prefijo explícito de proveedor con palabra clave: "PROVEEDOR: SUPERMAXI: Pan 3" o "PROV SUPERMAXI - Pan 3"
  const explicitProvMatch = text.match(/^(?:PROVEEDOR|PROV|DISTRIBUIDOR|SUPPLIER)\s*[:\-]?\s*([A-Za-zÁÉÍÓÚáéíóúñÑ0-9\s]+?)\s*[:\-]\s*(.+)$/i);
  if (explicitProvMatch) {
    writtenSupplier = explicitProvMatch[1].trim();
    text = explicitProvMatch[2].trim();
  } else {
    // 2. Si hay múltiples dos puntos en la línea, ej: "SUPERMAXI: Pan de masa madre: 3 fundas"
    const colonCount = (text.match(/:/g) || []).length;
    if (colonCount >= 2) {
      const firstColonIndex = text.indexOf(":");
      const candidateSupplier = text.substring(0, firstColonIndex).trim();
      const rest = text.substring(firstColonIndex + 1).trim();
      writtenSupplier = candidateSupplier;
      text = rest;
    }
  }

  let productName = text;
  let quantity = 1;
  let unit = "";

  // Patrón 1: Formato con dos puntos o signo igual: "Producto: $1", "Producto: $0,50", "Producto: 8 unidades", "Pan: 3 fundas", "Pechuga: 5 kg"
  const colonMatch = text.match(/^(.+?)\s*[:=]\s*[$€£]?\s*(\d+(?:[.,]\d+)?(?:\/\d+)?)\s*[$€£]?\s*([a-zA-ZáéíóúñÁÉÍÓÚ°]+(?:\s+[a-zA-Z]+)?)?$/);
  if (colonMatch) {
    productName = colonMatch[1].trim();
    quantity = parseQuantity(colonMatch[2]);
    unit = colonMatch[3] ? colonMatch[3].trim() : "";
    return { productName, quantity, unit, writtenSupplier, rawLine: line };
  }

  // Patrón 1b: Formato con guión separador: "Pan de masa madre - 3 kg" o "Yuca - 2"
  const dashSepMatch = text.match(/^(.+?)\s+-\s+[$€£]?\s*(\d+(?:[.,]\d+)?(?:\/\d+)?)\s*[$€£]?\s*([a-zA-ZáéíóúñÁÉÍÓÚ°]+(?:\s+[a-zA-Z]+)?)?$/);
  if (dashSepMatch) {
    productName = dashSepMatch[1].trim();
    quantity = parseQuantity(dashSepMatch[2]);
    unit = dashSepMatch[3] ? dashSepMatch[3].trim() : "";
    return { productName, quantity, unit, writtenSupplier, rawLine: line };
  }

  // Patrón 2: Cantidad al inicio: "8 unidades de Plátano maduro", "3 fundas Panko", "2 kg Pechuga", "4 Aguacates", "3x Pan"
  const leadingQtyMatch = text.match(/^[$€£]?\s*(\d+(?:[.,]\d+)?(?:\/\d+)?)\s*[$€£]?\s*([a-zA-ZáéíóúñÁÉÍÓÚ]+)?\s*(?:de|x|\*|\-)?\s*(.+)$/i);
  if (leadingQtyMatch) {
    const rawQty = leadingQtyMatch[1];
    const candidateUnit = leadingQtyMatch[2] || "";
    const remainingProd = leadingQtyMatch[3].trim();

    if (remainingProd) {
      const validUnitKeys = Object.keys(UNITS);
      const normalizedUnitKey = resolveUnitKey(candidateUnit);
      const isKnownUnit =
        validUnitKeys.includes(normalizedUnitKey) ||
        /^(kg|g|gr|grs|kilo|kilos|l|lt|lts|litro|litros|ml|cc|u|und|unidad|unidades|funda|fundas|caja|cajas|pack|paquete|bot|botella|cubeta|lata|doc|docena|pza|piezas|porcion|porciones)$/i.test(
          candidateUnit
        );

      if (isKnownUnit && candidateUnit.toLowerCase() !== "de") {
        quantity = parseQuantity(rawQty);
        unit = candidateUnit;
        productName = remainingProd;
        return { productName, quantity, unit, writtenSupplier, rawLine: line };
      } else if (!candidateUnit || candidateUnit.toLowerCase() === "x" || candidateUnit.toLowerCase() === "de") {
        quantity = parseQuantity(rawQty);
        productName = remainingProd;
        return { productName, quantity, unit: "", writtenSupplier, rawLine: line };
      }
    }
  }

  // Patrón 3: Cantidad al final: "Plátano maduro 8 unidades", "Aguacate 4", "Ají $0.50", "Yuca 1 $"
  const trailingQtyMatch = text.match(/^(.+?)\s+[$€£]?\s*(\d+(?:[.,]\d+)?(?:\/\d+)?)\s*[$€£]?\s*([a-zA-ZáéíóúñÁÉÍÓÚ]+)?$/);
  if (trailingQtyMatch) {
    productName = trailingQtyMatch[1].trim();
    quantity = parseQuantity(trailingQtyMatch[2]);
    unit = trailingQtyMatch[3] ? trailingQtyMatch[3].trim() : "";
    return { productName, quantity, unit, writtenSupplier, rawLine: line };
  }

  return { productName, quantity: 1, unit: "", writtenSupplier, rawLine: line };
}

/**
 * Procesa el bloque completo de texto pegado, resolviendo contra Firebase.
 * @param {string} rawText - Texto pegado por el usuario
 * @param {Array} inventory - Lista de inventario de Firebase
 * @param {Array} existingSuppliers - Lista de nombres de proveedores únicos
 */
export function parseShoppingList(rawText, inventory, existingSuppliers = []) {
  if (!rawText || typeof rawText !== "string") {
    return {
      groups: [],
      items: [],
      notFound: [],
      ambiguous: [],
      noSupplier: [],
      correctedCount: 0,
      totalCount: 0,
    };
  }

  const lines = rawText.split(/\r?\n/).map((l) => l.trim());
  const supplierNamesNormalized = existingSuppliers.map((s) => ({
    raw: s,
    norm: normalizeText(s),
  }));

  let currentBlockSupplier = null;
  const parsedItems = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) {
      // Línea vacía: reinicia el bloque de proveedor
      currentBlockSupplier = null;
      continue;
    }

    const normLine = normalizeText(line);

    // Verificar si coincide con un producto conocido en inventario antes de considerarlo encabezado
    const isProductInInventory = inventory.some(
      (item) => normalizeText(item.name) === normLine
    );

    // Verificar si la línea actúa como encabezado de proveedor (ej: "SUPERMAXI", "[MERCADO]", "PROVEEDOR: CUATRERO")
    const isSupplierHeaderCandidate =
      !isProductInInventory &&
      line.length < 40 &&
      !/\d/.test(line) &&
      !line.includes(":") &&
      !line.includes("•");

    // Comprobar coincidencia directa con lista de proveedores existentes
    const matchedSupplier = supplierNamesNormalized.find(
      (s) => s.norm === normLine || normLine === `proveedor ${s.norm}`
    );

    if (matchedSupplier || (isSupplierHeaderCandidate && line.toUpperCase() === line && line.length > 2)) {
      currentBlockSupplier = matchedSupplier ? matchedSupplier.raw : line.replace(/[\[\]]/g, "").trim().toUpperCase();
      continue;
    }

    // Parsear la línea como producto
    const parsedLine = parseLine(line);
    if (!parsedLine || !parsedLine.productName) continue;

    const effectiveWrittenSupplier = parsedLine.writtenSupplier || currentBlockSupplier || null;

    // Buscar en inventario de Firebase considerando nombre y proveedor
    const matchResult = matchProductInInventory(
      parsedLine.productName,
      inventory,
      effectiveWrittenSupplier
    );

    const parsedItem = {
      id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      rawLine: parsedLine.rawLine,
      rawProductName: parsedLine.productName,
      orderedQty: parsedLine.quantity,
      rawUnit: parsedLine.unit,
      writtenSupplier: effectiveWrittenSupplier,
      match: matchResult.match,
      matches: matchResult.matches || [],
      isAmbiguous: matchResult.isAmbiguous,
      score: matchResult.score,
      status: "valid", // "valid" | "not_found" | "ambiguous" | "no_supplier"
      finalSupplier: null,
      isSupplierCorrected: false,
      unit: "",
      cost: 0,
      ingredientId: null,
      name: parsedLine.productName,
    };

    if (!matchResult.match && (!matchResult.matches || matchResult.matches.length === 0)) {
      parsedItem.status = "not_found";
      parsedItem.name = parsedLine.productName;
      parsedItem.unit = parsedLine.unit || "u";
      parsedItem.finalSupplier = effectiveWrittenSupplier || "SIN PROVEEDOR";
    } else if (matchResult.isAmbiguous || (matchResult.matches && matchResult.matches.length > 1)) {
      // Coincidencias múltiples detectadas: el usuario debe seleccionar conscientemente
      parsedItem.status = "ambiguous";
      parsedItem.name = parsedLine.productName;
      parsedItem.ingredientId = null; // No auto-seleccionar entre duplicados
      parsedItem.match = null;
      parsedItem.matches = matchResult.matches;
      parsedItem.unit = parsedLine.unit ? resolveUnitKey(parsedLine.unit) : (matchResult.matches[0]?.unit || "u");
      parsedItem.finalSupplier = effectiveWrittenSupplier || matchResult.matches[0]?.supplier || "SIN PROVEEDOR";
    } else {
      // Coincidencia única e inequívoca encontrada en Firebase
      const fbProduct = matchResult.match || matchResult.matches[0];
      parsedItem.name = fbProduct.name;
      parsedItem.ingredientId = fbProduct.id;
      parsedItem.match = fbProduct;
      parsedItem.matches = [fbProduct];
      parsedItem.unit = parsedLine.unit ? resolveUnitKey(parsedLine.unit) : fbProduct.unit || "u";

      // FUENTE DE VERDAD: Firebase siempre determina el proveedor real
      const realSupplier = (fbProduct.supplier || "").trim();
      if (realSupplier) {
        parsedItem.finalSupplier = realSupplier;
        if (
          effectiveWrittenSupplier &&
          normalizeText(effectiveWrittenSupplier) !== normalizeText(realSupplier)
        ) {
          parsedItem.isSupplierCorrected = true;
        }
      } else {
        parsedItem.finalSupplier = effectiveWrittenSupplier || "SIN PROVEEDOR";
        parsedItem.status = "no_supplier";
      }
    }

    parsedItems.push(parsedItem);
  }

  // Agrupar por proveedor final
  const groupsMap = {};
  const notFoundList = [];
  const ambiguousList = [];
  const noSupplierList = [];
  let correctedCount = 0;

  parsedItems.forEach((item) => {
    if (item.isSupplierCorrected) {
      correctedCount++;
    }

    if (item.status === "not_found") {
      notFoundList.push(item);
    } else if (item.status === "ambiguous") {
      ambiguousList.push(item);
    } else if (item.status === "no_supplier") {
      noSupplierList.push(item);
    }

    const supplierKey = (item.finalSupplier || "SIN PROVEEDOR").trim();
    if (!groupsMap[supplierKey]) {
      groupsMap[supplierKey] = {
        supplier: supplierKey,
        items: [],
      };
    }
    groupsMap[supplierKey].items.push(item);
  });

  const groups = Object.values(groupsMap).sort((a, b) => {
    if (a.supplier === "SIN PROVEEDOR") return 1;
    if (b.supplier === "SIN PROVEEDOR") return -1;
    return a.supplier.localeCompare(b.supplier);
  });

  return {
    groups,
    items: parsedItems,
    notFound: notFoundList,
    ambiguous: ambiguousList,
    noSupplier: noSupplierList,
    correctedCount,
    totalCount: parsedItems.length,
  };
}
