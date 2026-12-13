import { getFallbackPieceWeight, getFallbackPackageSize } from "../../utils/unitConverter.js";
import { normalizeText } from "./shoppingListParser.js";

let cachedXLSX = null;

export function parseCleanNumber(val) {
  if (val === null || val === undefined || val === "") return 0;
  if (typeof val === "number") return isNaN(val) ? 0 : val;

  let str = String(val).trim();
  if (!str) return 0;

  // Remove currency symbols, spaces, or letters except digits, commas, dots, minus
  str = str.replace(/[^0-9.,-]/g, "");
  if (!str) return 0;

  // Handle both dot and comma
  if (str.includes(".") && str.includes(",")) {
    if (str.indexOf(".") < str.indexOf(",")) {
      // European format: "1.500,50" -> "1500.50"
      str = str.replace(/\./g, "").replace(",", ".");
    } else {
      // US format: "1,500.50" -> "1500.50"
      str = str.replace(/,/g, "");
    }
  } else if (str.includes(",")) {
    // Single comma: "3,50" -> "3.50", "3,000" -> "3000"
    if (/^\d{1,3},\d{3}$/.test(str)) {
      str = str.replace(",", "");
    } else {
      str = str.replace(",", ".");
    }
  } else if (str.includes(".")) {
    // Single dot: e.g. "3.000" (3000) vs "3.5" (3.5)
    if (/^\d{1,3}\.\d{3}$/.test(str)) {
      str = str.replace(".", "");
    }
  }

  const parsed = parseFloat(str);
  return isNaN(parsed) ? 0 : parsed;
}

function cleanString(str) {
  if (str === null || str === undefined) return "";
  return String(str).trim();
}

function parseFormattedNumber(val, defaultVal = 0) {
  if (val === null || val === undefined || val === "") return defaultVal;
  if (typeof val === "number") return isNaN(val) ? defaultVal : val;
  let s = String(val).trim().replace(/[$€£\s]/g, "");
  if (!s) return defaultVal;
  if (s.includes(",") && s.includes(".")) {
    if (s.indexOf(".") < s.indexOf(",")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  s = s.replace(/[^0-9.-]/g, "");
  const parsed = parseFloat(s);
  return isNaN(parsed) ? defaultVal : parsed;
}

function normalizeKey(key) {
  return String(key)
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Ensures SheetJS (XLSX) library is loaded on-demand (lazy chunk) without bloating initial app boot.
 */
export async function getXLSX() {
  if (cachedXLSX && cachedXLSX.read) {
    return cachedXLSX;
  }
  if (typeof window !== "undefined" && window.XLSX && window.XLSX.read) {
    cachedXLSX = window.XLSX;
    return cachedXLSX;
  }
  try {
    const mod = await import("xlsx");
    const lib = mod?.default && mod.default.read ? mod.default : mod;
    if (lib && lib.read) {
      cachedXLSX = lib;
      return cachedXLSX;
    }
  } catch (dynamicErr) {
    console.warn("Dynamic xlsx import fallback:", dynamicErr);
  }
  try {
    if (typeof window !== "undefined") {
      await new Promise((resolve, reject) => {
        if (document.getElementById("sheetjs-cdn-script")) {
          const timer = setInterval(() => {
            if (window.XLSX && window.XLSX.read) {
              clearInterval(timer);
              resolve(window.XLSX);
            }
          }, 50);
          setTimeout(() => { clearInterval(timer); resolve(window.XLSX); }, 3000);
          return;
        }
        const script = document.createElement("script");
        script.id = "sheetjs-cdn-script";
        script.src = "https://cdn.sheetjs.com/xlsx-latest/package/dist/xlsx.full.min.js";
        script.onload = () => resolve(window.XLSX);
        script.onerror = () => reject(new Error("No se pudo cargar la librería SheetJS CDN."));
        document.head.appendChild(script);
      });
      if (window.XLSX) {
        cachedXLSX = window.XLSX;
        return cachedXLSX;
      }
    }
  } catch (e) {
    console.warn("SheetJS loading fallback warning:", e);
  }
  return cachedXLSX;
}

/**
 * Flexible field value lookup across row keys.
 */
function getFieldValue(row, possibleKeywords) {
  if (!row || typeof row !== "object") return null;

  const rowKeys = Object.keys(row);

  for (const key of rowKeys) {
    const cleanKey = normalizeKey(key);
    for (const kw of possibleKeywords) {
      const normKw = normalizeKey(kw);
      if (cleanKey === normKw || cleanKey.includes(normKw) || normKw.includes(cleanKey)) {
        const val = row[key];
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          return val;
        }
      }
    }
  }

  return null;
}

/**
 * Fallback to pick first non-empty text column if header matching failed.
 */
function getFirstValue(row) {
  if (!row || typeof row !== "object") return null;
  for (const key of Object.keys(row)) {
    const val = row[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return val;
    }
  }
  return null;
}

export function isKnownUnit(rawUnit) {
  if (rawUnit === null || rawUnit === undefined || typeof rawUnit === "number") return false;
  const s = String(rawUnit).trim().toLowerCase();
  if (!s || /^\d+$/.test(s)) return false;

  const clean = s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[().,;\/\\-]+/g, " ")
    .trim();

  if (!clean) return false;

  const knownTokens = [
    "g", "gr", "grs", "gramo", "gramos",
    "kg", "kgs", "kilo", "kilos", "kilogramo", "kilogramos",
    "mg", "mgs", "miligramo", "miligramos",
    "ml", "mls", "cc", "mililitro", "mililitros",
    "l", "lt", "lts", "litro", "litros",
    "u", "und", "unds", "unid", "unids", "unidad", "unidades", "pza", "pzas", "pieza", "piezas",
    "lb", "lbs", "libra", "libras",
    "oz", "ozs", "onza", "onzas",
    "pack", "paquete", "caja", "cubeta", "bandeja", "saco", "bidon", "funda",
    "taza", "tz", "cup",
    "cucharada", "cda", "tbsp",
    "cucharadita", "cdita", "cdta", "tsp",
    "pizca", "pzc", "tapa", "tapas", "chorro", "porcion", "porción"
  ];

  const words = clean.split(/\s+/).filter(Boolean);
  if (knownTokens.includes(clean)) return true;
  for (const w of words) {
    if (knownTokens.includes(w)) return true;
  }
  return false;
}

export function sanitizeUnit(rawUnit) {
  if (rawUnit === null || rawUnit === undefined || rawUnit === "") return "u";
  const s = String(rawUnit).trim().toLowerCase();
  if (!s) return "u";

  const clean = s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[().,;\/\\-]+/g, " ")
    .trim();

  if (!clean) return "u";

  const words = clean.split(/\s+/).filter(Boolean);

  // 1. Gramos (g)
  if (
    clean === "g" || clean === "gr" || clean === "grs" || clean === "gramo" || clean === "gramos" ||
    words.includes("g") || words.includes("gr") || words.includes("grs") || words.includes("gramo") || words.includes("gramos")
  ) {
    return "g";
  }

  // 2. Kilogramos (kg)
  if (
    clean === "kg" || clean === "kgs" || clean === "kilo" || clean === "kilos" || clean === "kilogramo" || clean === "kilogramos" ||
    words.includes("kg") || words.includes("kgs") || words.includes("kilo") || words.includes("kilos") || words.includes("kilogramo") || words.includes("kilogramos")
  ) {
    return "kg";
  }

  // 3. Miligramos (mg)
  if (
    clean === "mg" || clean === "mgs" || clean === "miligramo" || clean === "miligramos" ||
    words.includes("mg") || words.includes("mgs") || words.includes("miligramo")
  ) {
    return "mg";
  }

  // 4. Mililitros (ml)
  if (
    clean === "ml" || clean === "mls" || clean === "cc" || clean === "mililitro" || clean === "mililitros" ||
    words.includes("ml") || words.includes("mls") || words.includes("cc") || words.includes("mililitro") || words.includes("mililitros")
  ) {
    return "ml";
  }

  // 5. Litros (l)
  if (
    clean === "l" || clean === "lt" || clean === "lts" || clean === "litro" || clean === "litros" ||
    words.includes("l") || words.includes("lt") || words.includes("lts") || words.includes("litro") || words.includes("litros")
  ) {
    return "L";
  }

  // 6. Cucharadita (cdta / tsp)
  if (clean.includes("cdta") || clean.includes("cdita") || clean.includes("cucharadita") || clean.includes("tsp")) {
    return "cucharadita";
  }

  // 7. Cucharada (cda / tbsp)
  if (clean.includes("cda") || clean.includes("cucharada") || clean.includes("tbsp")) {
    return "cucharada";
  }

  // 8. Pizca
  if (clean.includes("pizca") || clean.includes("pzc")) {
    return "pizca";
  }

  // 9. Tapa / Chorro
  if (clean.includes("tapa") || clean.includes("chorro")) {
    return "tapa";
  }

  // 10. Cubeta
  if (clean.includes("cubeta")) {
    return "cubeta";
  }

  // 11. Unidades (u)
  if (
    clean === "u" || clean === "und" || clean === "unds" || clean === "unid" || clean === "unids" ||
    clean === "unidad" || clean === "unidades" || clean === "pcs" || clean === "pieza" || clean === "piezas" || clean === "pza" || clean === "pzas" ||
    words.includes("u") || words.includes("und") || words.includes("unds") || words.includes("unid") || words.includes("unidades") || words.includes("unidad") || words.includes("pza") || words.includes("pzas") || words.includes("pieza") || words.includes("piezas")
  ) {
    return "u";
  }

  // 12. Libras (lb)
  if (
    clean === "lb" || clean === "lbs" || clean === "libra" || clean === "libras" ||
    words.includes("lb") || words.includes("lbs") || words.includes("libra") || words.includes("libras")
  ) {
    return "lb";
  }

  // 13. Onzas (oz)
  if (
    clean === "oz" || clean === "ozs" || clean === "onza" || clean === "onzas" ||
    words.includes("oz") || words.includes("ozs") || words.includes("onza") || words.includes("onzas")
  ) {
    return "oz";
  }

  // 14. Paquete / Pack / Caja
  if (clean.includes("pack") || clean.includes("paquete")) {
    return "pack";
  }
  if (clean.includes("caja")) {
    return "caja";
  }

  // 15. Taza
  if (clean.includes("taza") || clean.includes("cup") || clean === "tz") {
    return "taza";
  }

  // 16. Porción / Sub-preparación
  if (clean.includes("porcion") || clean.includes("sub")) {
    return "u";
  }

  return "u";
}

function isPureNumber(str) {
  if (str === null || str === undefined) return false;
  const s = String(str).trim();
  return /^\d+$/.test(s);
}

function isHeaderKeyword(str) {
  if (!str) return false;
  const s = String(str).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const headers = [
    "plato", "receta", "ficha", "fichas", "ficha tecnica", "nombre", "nombre de la receta",
    "nombre del plato", "item", "articulo", "producto", "nro", "no.", "id", "ingrediente",
    "insumo", "materia prima", "componente", "cantidad", "cant", "unidad", "um", "u.m.",
    "rendimiento", "rinde", "porciones", "costo", "precio", "subtotal", "total", "observaciones",
    "categoria", "category", "nro.", "numero", "procedimiento", "montaje", "preparacion", "modo de preparacion",
    "3. ingrediente", "3. ingredientes", "4. montaje", "5. procedimiento", "detalle"
  ];
  return headers.includes(s);
}

function isCategorySection(str) {
  if (!str) return false;
  const s = String(str).trim();
  if (s.length < 3) return false;

  const norm = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (norm.startsWith("categoria:") || norm.startsWith("seccion:") || norm.startsWith("grupo:")) {
    return true;
  }

  const categoryKeywords = [
    "desayuno", "desayunos", "brunch", "entrada", "entradas", "plato fuerte", "platos fuertes",
    "fuerte", "fuertes", "postre", "postres", "bebida", "bebidas", "cocktail", "cocktails",
    "coctel", "cocteles", "cafeteria", "panaderia", "pasteleria", "ensalada", "ensaladas",
    "sopa", "sopas", "salsa", "salsas", "guarnicion", "guarniciones", "snack", "snacks",
    "menu", "combos", "promociones", "sanduches", "sandwich", "sandwiches"
  ];

  for (const kw of categoryKeywords) {
    if (norm.includes(kw)) return true;
  }

  if (s === s.toUpperCase() && /^[A-ZÁÉÍÓÚÑ\s&/\\-]+$/.test(s) && s.length >= 4) {
    return true;
  }

  return false;
}

/**
 * Process Inventory Excel / CSV
 */
export async function processInventoryExcel(file, currentInventory, addIngredient, updateIngredient) {
  if (!file) return { success: false, count: 0 };

  const showAlert = (msg) => {
    console.log("[ExcelImport]", msg);
  };

  try {
    showAlert("Leyendo archivo: " + file.name);

    const xlsxLib = await getXLSX();
    if (!xlsxLib || !xlsxLib.read) {
      throw new Error("No se pudo inicializar la librería de lectura de Excel.");
    }

    const data = await file.arrayBuffer();
    const workbook = xlsxLib.read(data, { type: "array" });

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error("El archivo de Excel no contiene hojas.");
    }

    let importedCount = 0;

    const nameKeys = ["nombre", "insumo", "ingrediente", "producto", "materia", "item", "descripcion", "articulo"];
    const supplierKeys = ["proveedor", "supplier", "distribuidor", "marca", "vendor"];
    const categoryKeys = ["categoria", "category", "grupo", "familia", "tipo", "seccion"];
    const unitKeys = ["unidad", "unit", "um", "u.m.", "medida"];
    const costKeys = ["costo", "precio", "p.unitario", "unit cost", "valor", "cost", "price"];
    const stockKeys = ["stock", "cantidad", "cant", "existencia", "existencias", "qty", "amount"];
    const minStockKeys = ["minimo", "min", "stock min", "min_stock"];

    // Iterate through all sheets
    for (const sheetName of workbook.SheetNames) {
      const worksheet = workbook.Sheets[sheetName];
      if (!worksheet) continue;

      const jsonData = xlsxLib.utils.sheet_to_json(worksheet, { defval: "" });
      if (!jsonData || jsonData.length === 0) continue;

      const defaultCategory = !sheetName.toLowerCase().includes("sheet") && !sheetName.toLowerCase().includes("hoja")
        ? sheetName.trim()
        : "General";

      jsonData.forEach((row) => {
        let rawName = getFieldValue(row, nameKeys);
        if (!rawName) {
          rawName = getFirstValue(row);
        }
        if (!rawName) return;

        const name = cleanString(rawName);
        if (!name || isPureNumber(name) || isHeaderKeyword(name)) return;

        const category = cleanString(getFieldValue(row, categoryKeys)) || defaultCategory;
        const supplier = cleanString(getFieldValue(row, supplierKeys)) || "";
        const rawUnit = getFieldValue(row, unitKeys);
        const unit = sanitizeUnit(rawUnit);

        const rawCost = getFieldValue(row, costKeys);
        const unitCost = parseCleanNumber(rawCost);

        const rawStock = getFieldValue(row, stockKeys);
        const currentStock = parseCleanNumber(rawStock);

        const rawMinStock = getFieldValue(row, minStockKeys);
        const minStock = parseCleanNumber(rawMinStock);

        const pieceWeightKeys = ["peso_pieza", "piece_weight", "peso", "pesopieza", "peso_unidad", "peso_por_pieza"];
        const packageSizeKeys = ["empaque", "package_size", "unidades_empaque", "purchase_package_size", "empaque_tamano", "presentacion"];

        const rawPieceWeight = getFieldValue(row, pieceWeightKeys);
        const parsedPieceWeight = parseCleanNumber(rawPieceWeight);
        const pieceWeight = parsedPieceWeight > 0 ? parsedPieceWeight : getFallbackPieceWeight(name);

        const rawPkgSize = getFieldValue(row, packageSizeKeys);
        const parsedPkgSize = parseCleanNumber(rawPkgSize);
        const purchasePackageSize = parsedPkgSize > 0 ? parsedPkgSize : getFallbackPackageSize(name);

        const normName = normalizeText(name);
        const normSupplier = normalizeText(supplier);

        const existing = currentInventory.find((ing) => {
          if (!ing.name || ing.status === "deleted") return false;
          if (normalizeText(ing.name) !== normName) return false;
          if (normSupplier && ing.supplier) {
            return normalizeText(ing.supplier) === normSupplier;
          }
          return true;
        });

        if (existing) {
          updateIngredient(existing.id, {
            name,
            category: category || existing.category || "General",
            supplier: supplier || existing.supplier || "",
            unit: unit || existing.unit || "kg",
            unitCost: unitCost || existing.unitCost || 0,
            currentStock: currentStock >= 0 ? currentStock : existing.currentStock,
            minStock: minStock >= 0 ? minStock : existing.minStock,
            pieceWeight: pieceWeight || existing.pieceWeight,
            purchasePackageSize: purchasePackageSize || existing.purchasePackageSize,
          });
        } else {
          addIngredient({
            name,
            category,
            supplier,
            unit,
            unitCost,
            currentStock,
            minStock,
            pieceWeight,
            purchasePackageSize,
          });
        }

        importedCount++;
      });
    }

    showAlert(`¡Carga masiva completada con éxito!\nSe importaron/actualizaron ${importedCount} insumos.`);
    return { success: true, count: importedCount };
  } catch (error) {
    console.error("Error al procesar archivo Excel:", error);
    showAlert("Error al procesar el archivo Excel: " + (error.message || error));
    throw error;
  }
}

/**
 * Matrix Form-based Parser for Recipe Cards / Templates
 */
function parseSheetMatrix(matrix, sheetName) {
  const recipesInSheet = [];

  const defaultCategory = sheetName && !sheetName.toLowerCase().includes("sheet") && !sheetName.toLowerCase().includes("hoja")
    ? sheetName.trim()
    : "General";

  let currentRecipe = null;
  let inIngredientsMode = false;
  let colMap = { name: -1, amount: -1, unit: -1 };

  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r] || [];
    const rowStr = row.map((c) => cleanString(c)).join(" ");
    const normRowStr = normalizeKey(rowStr);

    // 1. Check for Recipe Name / Card Header
    let foundName = "";
    let foundYield = "";
    let foundCategory = "";

    for (let c = 0; c < row.length; c++) {
      const cellVal = cleanString(row[c]);
      if (!cellVal) continue;
      const normCell = normalizeKey(cellVal);

      // Check inline value or adjacent cell for recipe name
      if (
        normCell.includes("nombre de la receta") ||
        normCell.includes("nombre receta") ||
        normCell.includes("nombre del plato") ||
        normCell.startsWith("receta:") ||
        normCell.startsWith("plato:") ||
        normCell.startsWith("ficha:")
      ) {
        if (cellVal.includes(":")) {
          const parts = cellVal.split(":");
          if (parts.length > 1 && parts[1].trim()) {
            foundName = cleanString(parts[1]);
          }
        }
        if (!foundName) {
          for (let nc = c + 1; nc < row.length; nc++) {
            const v = cleanString(row[nc]);
            if (v && !isHeaderKeyword(v) && !isPureNumber(v)) {
              foundName = v;
              break;
            }
          }
        }
      }

      // Rendimiento / Rinde
      if (normCell.includes("rendimiento") || normCell.includes("rinde") || normCell.includes("porciones")) {
        if (cellVal.includes(":")) {
          const parts = cellVal.split(":");
          if (parts.length > 1 && parts[1].trim()) {
            foundYield = cleanString(parts[1]);
          }
        }
        if (!foundYield) {
          for (let nc = c + 1; nc < row.length; nc++) {
            const v = cleanString(row[nc]);
            if (v) {
              foundYield = v;
              break;
            }
          }
        }
      }

      // Categoria
      if (normCell.includes("categoria") || normCell.includes("seccion") || normCell.includes("grupo")) {
        if (cellVal.includes(":")) {
          const parts = cellVal.split(":");
          if (parts.length > 1 && parts[1].trim()) {
            foundCategory = cleanString(parts[1]);
          }
        }
        if (!foundCategory) {
          for (let nc = c + 1; nc < row.length; nc++) {
            const v = cleanString(row[nc]);
            if (v && !isHeaderKeyword(v)) {
              foundCategory = v;
              break;
            }
          }
        }
      }
    }

    // Found new recipe card/block
    if (foundName && !isPureNumber(foundName) && !isHeaderKeyword(foundName) && !isCategorySection(foundName)) {
      inIngredientsMode = false;

      let parsedYieldNum = 1;
      let parsedYieldUnit = "u";

      if (foundYield) {
        const num = parseFloat(foundYield.replace(/[^0-9.-]/g, ""));
        if (!isNaN(num) && num > 0) {
          parsedYieldNum = num;
        }
        parsedYieldUnit = sanitizeUnit(foundYield);
      }

      currentRecipe = {
        name: foundName,
        category: foundCategory || defaultCategory || "General",
        yields: parsedYieldNum,
        yieldUnit: parsedYieldUnit,
        rawIngredients: [],
      };
      recipesInSheet.push(currentRecipe);
      continue;
    }

    // 2. Check for Ingredients Table Header ("3. INGREDIENTES", "INGREDIENTE", "INGREDIENTES", "INSUMO", etc.)
    if (
      normRowStr.includes("ingrediente") ||
      normRowStr.includes("insumo") ||
      normRowStr.includes("materia prima") ||
      normRowStr.includes("componente") ||
      normRowStr.includes("3. ingrediente") ||
      normRowStr.includes("3. ingredientes")
    ) {
      inIngredientsMode = true;
      colMap = { name: -1, amount: -1, unit: -1 };

      // Map column indexes from header row
      for (let c = 0; c < row.length; c++) {
        const normCell = normalizeKey(cleanString(row[c]));
        if (!normCell) continue;

        if (
          normCell.includes("ingrediente") ||
          normCell.includes("insumo") ||
          normCell.includes("materia prima") ||
          normCell.includes("componente") ||
          normCell.includes("item") ||
          normCell.includes("descripcion")
        ) {
          if (colMap.name === -1) colMap.name = c;
        } else if (
          normCell === "unidad" ||
          normCell === "um" ||
          normCell === "u.m." ||
          normCell === "u.m" ||
          normCell === "medida" ||
          normCell === "unit" ||
          normCell.includes("unidad") ||
          normCell.includes("medida")
        ) {
          if (colMap.unit === -1) colMap.unit = c;
        } else if (
          normCell.includes("cantidad") ||
          normCell.includes("cant") ||
          normCell.includes("peso") ||
          normCell.includes("volumen") ||
          normCell.includes("qty") ||
          normCell.includes("amount")
        ) {
          if (colMap.amount === -1) colMap.amount = c;
        }
      }
      continue; // Skip header row
    }

    // 3. Extract Ingredients Sub-Table Row
    if (inIngredientsMode && currentRecipe) {
      // Check stop keywords for ingredients block
      const stopKeywords = [
        "4.", "5.", "montaje", "procedimiento", "preparacion", "preparacio", "modo de", "informacion",
        "información", "equipos", "costos", "subtotal", "total", "observaciones", "4. montaje", "5. procedimiento"
      ];
      if (stopKeywords.some((kw) => normRowStr.includes(kw))) {
        inIngredientsMode = false;
        continue;
      }

      // Ingredient name
      let rawIngName = "";
      if (colMap.name !== -1 && row[colMap.name] !== undefined) {
        const candidate = cleanString(row[colMap.name]);
        if (candidate && !isHeaderKeyword(candidate) && !isPureNumber(candidate) && !isCategorySection(candidate)) {
          rawIngName = candidate;
        }
      }

      if (!rawIngName) {
        const cellColA = cleanString(row[0]);
        const cellColB = cleanString(row[1]);
        if (cellColA && !isHeaderKeyword(cellColA) && !isPureNumber(cellColA) && !isCategorySection(cellColA) && !isKnownUnit(cellColA)) {
          rawIngName = cellColA;
        } else if (cellColB && !isHeaderKeyword(cellColB) && !isPureNumber(cellColB) && !isCategorySection(cellColB) && !isKnownUnit(cellColB)) {
          rawIngName = cellColB;
        }
      }

      if (!rawIngName) {
        // Search all cells for name
        for (let c = 0; c < row.length; c++) {
          const val = cleanString(row[c]);
          if (val && !isHeaderKeyword(val) && !isPureNumber(val) && !isCategorySection(val) && !isKnownUnit(val)) {
            rawIngName = val;
            break;
          }
        }
      }

      // If empty name cell, check if row is empty and stop ingredients mode
      if (!rawIngName) {
        const emptyRow = row.every((c) => !cleanString(c));
        if (emptyRow) {
          inIngredientsMode = false;
        }
        continue;
      }

      // Amount and Unit extraction
      let rawAmount = colMap.amount !== -1 && row[colMap.amount] !== undefined ? row[colMap.amount] : null;
      let rawUnit = colMap.unit !== -1 && row[colMap.unit] !== undefined ? row[colMap.unit] : null;

      // Handle transposition (amount was unit string, unit was number)
      if (rawAmount !== null && rawUnit !== null) {
        const amtNum = parseCleanNumber(rawAmount);
        const unitNum = parseCleanNumber(rawUnit);
        if (amtNum === 0 && isKnownUnit(rawAmount) && unitNum > 0) {
          const tmp = rawAmount;
          rawAmount = rawUnit;
          rawUnit = tmp;
        }
      }

      let parsedAmount = parseCleanNumber(rawAmount);
      let sanitizedUnit = rawUnit ? sanitizeUnit(rawUnit) : null;

      // Fallback search across row cells if amount or unit was not successfully parsed
      if (parsedAmount <= 0 || !sanitizedUnit) {
        for (let c = 0; c < row.length; c++) {
          const cellVal = cleanString(row[c]);
          if (!cellVal || cellVal === rawIngName) continue;

          // Check combined "310 g" or "310g"
          const combinedMatch = String(cellVal).trim().match(/^([0-9.,]+)\s*([a-zA-ZáéíóúñÁÉÍÓÚÑ.]+)$/);
          if (combinedMatch) {
            const num = parseCleanNumber(combinedMatch[1]);
            const u = sanitizeUnit(combinedMatch[2]);
            if (num > 0) {
              if (parsedAmount <= 0) parsedAmount = num;
              sanitizedUnit = u;
              break;
            }
          }

          if (isKnownUnit(cellVal) && !sanitizedUnit) {
            sanitizedUnit = sanitizeUnit(cellVal);
          } else {
            const num = parseCleanNumber(cellVal);
            if (num > 0 && parsedAmount <= 0) {
              parsedAmount = num;
            }
          }
        }
      }

      currentRecipe.rawIngredients.push({
        name: rawIngName,
        amount: parsedAmount,
        unit: sanitizedUnit || "u",
      });
    }
  }

  // Filter out any recipes that don't have valid name or ingredients
  return recipesInSheet.filter((r) => r.name && r.rawIngredients && r.rawIngredients.length > 0);
}

/**
 * Tabular Fallback Parser for simple list Sheets
 */
function parseTabularJson(jsonData, sheetName) {
  const recipeNameKeys = ["plato", "receta", "ficha", "nombre receta", "nombre del plato", "nombre plato", "producto", "dish", "recipe", "nombre"];
  const categoryKeys = ["categoria", "category", "grupo", "familia", "tipo", "seccion"];
  const yieldKeys = ["rendimiento", "rinde", "porciones", "yield", "porción", "porcion"];
  const yieldUnitKeys = ["unidad rinde", "yield unit", "unidad porcion", "unidad rendimiento"];
  const ingNameKeys = ["ingrediente", "insumo", "materia prima", "materia", "componente", "item"];
  const amountKeys = ["cantidad", "cant", "peso", "volumen", "amount", "qty"];
  const ingUnitKeys = ["unidad ingrediente", "unidad insumo", "unidad", "unit", "um", "u.m.", "u.m", "medida", "und", "unid", "unidades"];

  let currentCategory = sheetName && !sheetName.toLowerCase().includes("sheet") && !sheetName.toLowerCase().includes("hoja")
    ? sheetName.trim()
    : "General";

  const recipeList = [];
  let currentRecipe = null;

  jsonData.forEach((row) => {
    const rowCategory = cleanString(getFieldValue(row, categoryKeys));
    if (rowCategory && !isPureNumber(rowCategory) && !isHeaderKeyword(rowCategory)) {
      currentCategory = rowCategory;
    }

    let rawRecipeName = cleanString(getFieldValue(row, recipeNameKeys));
    let rawIngName = cleanString(getFieldValue(row, ingNameKeys));
    let rawAmount = getFieldValue(row, amountKeys);
    let rawUnit = getFieldValue(row, ingUnitKeys);

    if (!rawRecipeName && !rawIngName) {
      const firstVal = cleanString(getFirstValue(row));
      if (firstVal) {
        if (isCategorySection(firstVal)) {
          currentCategory = firstVal.replace(/^(CATEGORIA|SECCION|GRUPO):\s*/i, "").trim();
          return;
        } else if (!isPureNumber(firstVal) && !isHeaderKeyword(firstVal)) {
          rawRecipeName = firstVal;
        }
      }
    }

    if (rawRecipeName && isCategorySection(rawRecipeName)) {
      currentCategory = rawRecipeName.replace(/^(CATEGORIA|SECCION|GRUPO):\s*/i, "").trim();
      rawRecipeName = "";
    }

    if (rawRecipeName && (isPureNumber(rawRecipeName) || isHeaderKeyword(rawRecipeName))) {
      rawRecipeName = "";
    }

    if (rawIngName && (isPureNumber(rawIngName) || isHeaderKeyword(rawIngName))) {
      rawIngName = "";
    }

    const parsedAmount = parseCleanNumber(rawAmount);
    const sanitizedUnit = sanitizeUnit(rawUnit);

    if (rawRecipeName) {
      if (!currentRecipe || currentRecipe.name.toLowerCase() !== rawRecipeName.toLowerCase()) {
        const rawYield = parseCleanNumber(getFieldValue(row, yieldKeys)) || 1;
        const rawYieldUnit = sanitizeUnit(getFieldValue(row, yieldUnitKeys)) || "u";

        currentRecipe = {
          name: rawRecipeName,
          category: currentCategory || "General",
          yields: rawYield,
          yieldUnit: rawYieldUnit,
          rawIngredients: [],
        };
        recipeList.push(currentRecipe);
      }
    }

    if (rawIngName) {
      if (!currentRecipe) {
        currentRecipe = {
          name: "Ficha Técnica General",
          category: currentCategory || "General",
          yields: 1,
          yieldUnit: "u",
          rawIngredients: [],
        };
        recipeList.push(currentRecipe);
      }

      if (rawIngName.toLowerCase() !== currentRecipe.name.toLowerCase() || parsedAmount > 0) {
        currentRecipe.rawIngredients.push({
          name: rawIngName,
          amount: parsedAmount,
          unit: sanitizedUnit,
        });
      }
    } else if (!rawRecipeName && (parsedAmount > 0 || rawUnit) && currentRecipe) {
      const firstVal = cleanString(getFirstValue(row));
      if (firstVal && !isPureNumber(firstVal) && !isHeaderKeyword(firstVal) && !isCategorySection(firstVal)) {
        currentRecipe.rawIngredients.push({
          name: firstVal,
          amount: parsedAmount,
          unit: sanitizedUnit,
        });
      }
    }
  });

  return recipeList.filter((r) => r.name && r.rawIngredients && r.rawIngredients.length > 0);
}

/**
 * Process Recipes Excel / CSV
 */
export async function processRecipesExcel(file, currentInventory, param3, param4, param5, param6) {
  if (!file) return { success: false, count: 0 };

  let currentRecipes = [];
  let addIngredient;
  let addRecipe;
  let updateRecipe;

  if (Array.isArray(param3)) {
    currentRecipes = param3;
    addIngredient = param4;
    addRecipe = param5;
    updateRecipe = param6;
  } else {
    addIngredient = param3;
    addRecipe = param4;
    updateRecipe = param5;
  }

  const showAlert = (msg) => {
    console.log("[ExcelImportRecipes]", msg);
  };

  try {
    showAlert("Leyendo archivo de fichas: " + file.name);

    const xlsxLib = await getXLSX();
    if (!xlsxLib || !xlsxLib.read) {
      throw new Error("No se pudo inicializar la librería de lectura de Excel.");
    }

    const data = await file.arrayBuffer();
    const workbook = xlsxLib.read(data, { type: "array" });

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error("El archivo de Excel no contiene hojas.");
    }

    showAlert(`Analizando ${workbook.SheetNames.length} pestaña(s) del libro de Excel...`);

    const allRecipes = [];

    // 1. Iterate over every sheet in the workbook
    for (const sheetName of workbook.SheetNames) {
      const worksheet = workbook.Sheets[sheetName];
      if (!worksheet) continue;

      const matrix = xlsxLib.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
      if (!matrix || matrix.length === 0) continue;

      // Try Form Matrix Parsing
      let sheetRecipes = parseSheetMatrix(matrix, sheetName);

      // If matrix form parsing found no valid recipes, try tabular JSON parsing
      if (!sheetRecipes || sheetRecipes.length === 0) {
        const jsonData = xlsxLib.utils.sheet_to_json(worksheet, { defval: "" });
        sheetRecipes = parseTabularJson(jsonData, sheetName);
      }

      if (sheetRecipes && sheetRecipes.length > 0) {
        allRecipes.push(...sheetRecipes);
      }
    }

    if (allRecipes.length === 0) {
      showAlert("El archivo de Excel parece estar vacío o no se encontraron fichas técnicas válidas.");
      return { success: false, count: 0 };
    }

    showAlert(`Se encontraron ${allRecipes.length} ficha(s) técnica(s) en total. Procesando e importando...`);

    let importedCount = 0;
    let tempInventory = [...currentInventory];

    for (const recGroup of allRecipes) {
      if (!recGroup.name) continue;

      const recipeIngredients = [];

      if (recGroup.rawIngredients && recGroup.rawIngredients.length > 0) {
        for (const ing of recGroup.rawIngredients) {
          if (!ing.name) continue;

          let foundIng = tempInventory.find(
            (i) => i.name && i.name.trim().toLowerCase() === ing.name.trim().toLowerCase()
          );

          if (!foundIng) {
            const newIngData = {
              name: ing.name,
              category: recGroup.category || "General",
              currentStock: 0,
              unit: ing.unit || "kg",
              minStock: 0,
              unitCost: 0,
              supplier: "Auto-Importado",
            };
            const generatedId = `ing_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
            foundIng = { id: generatedId, ...newIngData };
            tempInventory.push(foundIng);
            addIngredient(foundIng);
          }

          recipeIngredients.push({
            ingredientId: foundIng.id,
            name: foundIng.name,
            amount: ing.amount || 0,
            unit: ing.unit || "g",
            cost: foundIng.unitCost || 0,
          });
        }
      }

      if (recipeIngredients.length > 0) {
        const existingRecipe = (currentRecipes || []).find(
          (r) => r.name && r.name.trim().toLowerCase() === recGroup.name.trim().toLowerCase()
        );

        if (existingRecipe && typeof updateRecipe === "function") {
          updateRecipe(existingRecipe.id, {
            name: recGroup.name,
            category: recGroup.category || existingRecipe.category || "General",
            yields: recGroup.yields || existingRecipe.yields || 1,
            yieldUnit: recGroup.yieldUnit || existingRecipe.yieldUnit || "u",
            ingredients: recipeIngredients,
          });
        } else {
          addRecipe({
            name: recGroup.name,
            category: recGroup.category || "General",
            yields: recGroup.yields || 1,
            yieldUnit: recGroup.yieldUnit || "u",
            ingredients: recipeIngredients,
          });
        }
        importedCount++;
      }
    }

    showAlert(`¡Carga masiva de fichas completada con éxito!\nSe importaron ${importedCount} fichas técnicas desde las pestañas.`);
    return { success: true, count: importedCount };
  } catch (error) {
    console.error("Error al procesar fichas Excel:", error);
    showAlert("Error al procesar el archivo Excel: " + (error.message || error));
    throw error;
  }
}
