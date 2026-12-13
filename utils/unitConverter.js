/**
 * @file utils/unitConverter.js
 * @description Sistema de conversión automática entre unidades de cocina de PESO, VOLUMEN y CONTEO.
 * Diseñado para React Native (Expo) y React Web.
 */

export const CATEGORIES = {
  PESO: 'PESO',
  VOLUMEN: 'VOLUMEN',
  CONTEO: 'CONTEO',
};

export const BASE_UNITS = {
  [CATEGORIES.PESO]: 'g',
  [CATEGORIES.VOLUMEN]: 'ml',
  [CATEGORIES.CONTEO]: 'u',
};

/**
  * Factores de conversión a la unidad base de cada categoría.
  * PESO -> Base: g (gramos)
  * VOLUMEN -> Base: ml (mililitros)
  * CONTEO -> Base: u (unidades)
  */
export const UNITS = {
  // === PESO (Base: g) ===
  t: { name: 'Tonelada', category: CATEGORIES.PESO, factor: 1000000, symbol: 't' },
  kg: { name: 'Kilogramo', category: CATEGORIES.PESO, factor: 1000, symbol: 'kg' },
  g: { name: 'Gramo', category: CATEGORIES.PESO, factor: 1, symbol: 'g' },
  mg: { name: 'Miligramo', category: CATEGORIES.PESO, factor: 0.001, symbol: 'mg' },
  lb: { name: 'Libra', category: CATEGORIES.PESO, factor: 453.592, symbol: 'lb' },
  oz: { name: 'Onza', category: CATEGORIES.PESO, factor: 28.3495, symbol: 'oz' },
  pizca: { name: 'Pizca (1g)', category: CATEGORIES.PESO, factor: 1, symbol: 'pizca' },

  // === VOLUMEN (Base: ml) ===
  L: { name: 'Litro', category: CATEGORIES.VOLUMEN, factor: 1000, symbol: 'L' },
  ml: { name: 'Mililitro', category: CATEGORIES.VOLUMEN, factor: 1, symbol: 'ml' },
  gal: { name: 'Galón', category: CATEGORIES.VOLUMEN, factor: 3785.41, symbol: 'gal' },
  fl_oz: { name: 'Onza Líquida', category: CATEGORIES.VOLUMEN, factor: 29.5735, symbol: 'fl oz' },
  taza: { name: 'Taza', category: CATEGORIES.VOLUMEN, factor: 240, symbol: 'tz' },
  cucharada: { name: 'Cucharada (tbsp)', category: CATEGORIES.VOLUMEN, factor: 15, symbol: 'cda' },
  cucharadita: { name: 'Cucharadita (tsp)', category: CATEGORIES.VOLUMEN, factor: 5, symbol: 'cdita' },
  tapa: { name: 'Tapa (2ml)', category: CATEGORIES.VOLUMEN, factor: 2, symbol: 'tapa' },

  // === VALOR MONETARIO (Compras) ===
  usd: { name: 'Dólares ($)', category: CATEGORIES.CONTEO, factor: 1, symbol: '$' },
  ctvs: { name: 'Centavos (¢)', category: CATEGORIES.CONTEO, factor: 1, symbol: '¢' },

  // === CONTEO & OTROS (Base: u) ===
  u: { name: 'Unidad', category: CATEGORIES.CONTEO, factor: 1, symbol: 'u' },
  doc: { name: 'Docena', category: CATEGORIES.CONTEO, factor: 12, symbol: 'doc' },
  pack: { name: 'Pack (6u)', category: CATEGORIES.CONTEO, factor: 6, symbol: 'pack' },
  caja: { name: 'Caja', category: CATEGORIES.CONTEO, factor: 1, symbol: 'caja' },
  bot: { name: 'Botella', category: CATEGORIES.CONTEO, factor: 1, symbol: 'bot' },
  lata: { name: 'Lata', category: CATEGORIES.CONTEO, factor: 1, symbol: 'lata' },
  funda: { name: 'Funda / Bolsa', category: CATEGORIES.CONTEO, factor: 1, symbol: 'funda' },
  bandeja: { name: 'Bandeja', category: CATEGORIES.CONTEO, factor: 1, symbol: 'bandeja' },
  saco: { name: 'Saco', category: CATEGORIES.CONTEO, factor: 1, symbol: 'saco' },
  cubeta: { name: 'Cubeta de Huevos (30u)', category: CATEGORIES.CONTEO, factor: 30, symbol: 'cubeta' },
  bidon: { name: 'Bidón', category: CATEGORIES.CONTEO, factor: 1, symbol: 'bidon' },
  porcion: { name: 'Porción', category: CATEGORIES.CONTEO, factor: 1, symbol: 'porción' },
  
  // Nuevas unidades de medida para compras
  atado: { name: 'Atado / Manojo', category: CATEGORIES.CONTEO, factor: 1, symbol: 'atado' },
  rama: { name: 'Rama', category: CATEGORIES.CONTEO, factor: 1, symbol: 'rama' },
  cabeza: { name: 'Cabeza', category: CATEGORIES.CONTEO, factor: 1, symbol: 'cabeza' },
  diente: { name: 'Diente', category: CATEGORIES.CONTEO, factor: 1, symbol: 'diente' },
  tallo: { name: 'Tallo', category: CATEGORIES.CONTEO, factor: 1, symbol: 'tallo' },
  hoja: { name: 'Hoja', category: CATEGORIES.CONTEO, factor: 1, symbol: 'hoja' },
  frasco: { name: 'Frasco', category: CATEGORIES.CONTEO, factor: 1, symbol: 'frasco' },
  tarro: { name: 'Tarro', category: CATEGORIES.CONTEO, factor: 1, symbol: 'tarro' },
  barril: { name: 'Barril', category: CATEGORIES.CONTEO, factor: 1, symbol: 'barril' },
  gaveta: { name: 'Gaveta', category: CATEGORIES.CONTEO, factor: 1, symbol: 'gaveta' },
  canasta: { name: 'Canasta', category: CATEGORIES.CONTEO, factor: 1, symbol: 'canasta' },
  racimo: { name: 'Racimo', category: CATEGORIES.CONTEO, factor: 1, symbol: 'racimo' },
  malla: { name: 'Malla', category: CATEGORIES.CONTEO, factor: 1, symbol: 'malla' },
  rollo: { name: 'Rollo', category: CATEGORIES.CONTEO, factor: 1, symbol: 'rollo' },
  caneca: { name: 'Caneca', category: CATEGORIES.CONTEO, factor: 1, symbol: 'caneca' },
  tarrina: { name: 'Tarrina', category: CATEGORIES.CONTEO, factor: 1, symbol: 'tarrina' },
  bloque: { name: 'Bloque', category: CATEGORIES.CONTEO, factor: 1, symbol: 'bloque' },
  barra: { name: 'Barra', category: CATEGORIES.CONTEO, factor: 1, symbol: 'barra' },
  lonja: { name: 'Lonja', category: CATEGORIES.CONTEO, factor: 1, symbol: 'lonja' },
  rebanada: { name: 'Rebanada', category: CATEGORIES.CONTEO, factor: 1, symbol: 'rebanada' },
  filete: { name: 'Filete', category: CATEGORIES.CONTEO, factor: 1, symbol: 'filete' },
  paquete: { name: 'Paquete', category: CATEGORIES.CONTEO, factor: 1, symbol: 'paquete' },
};

/**
 * Diccionario estándar de pesos promedio por pieza (en gramos o ml)
 */
export const DEFAULT_PIECE_WEIGHTS = {
  huevo: 50,
  limon: 5, // 5ml por unidad (coctelería)
  limon_ml: 5,
  mozzarella: 30, // 30g porción estándar / humitas
  mozzarella_humita: 30,
  mozzarella_papa: 80, // 80g papa salé / nachos
  mozzarella_nacho: 80,
  cheddar: 18, // 18g por lámina
  jamon: 30, // 30g por porción
  carne: 125, // 125g por porción
  pollo: 125, // 125g por porción
  lomo: 125, // 125g por porción
  tocino: 20, // 20g por lonja
  aguacate: 200, // 200g (rango 180g-220g) de pulpa limpia por unidad
  guacamole: 200,
  tomate: 1, // 1u (4-5 rodajas en sándwiches)
  cebolla: 1, // 1u
  pimiento: 1, // 1u
  pan: 80,
  bagel: 80,
  burger: 100,
  hamburguesa: 100,
  papa: 150,
  papas: 150,
  porcion: 150,
  yuquitas: 150,
  platano: 150,
  verde: 150,
  mantequilla: 20,
  arroz: 50,
  camaron: 15,
  frutilla: 15,
};

/**
 * Factores por empaque predeterminados (unidades por paquete/caja/funda/cubeta)
 */
export const DEFAULT_PACKAGE_SIZES = {
  masa_empanada: 12, // 12 u por funda
  disco_empanada: 12, // 12 u por funda
  bagel: 4, // 4 u por funda
  leche: 12, // 12 u por caja
  leche_entera: 12,
  cubeta_huevos: 30, // 30 u por cubeta
};

/**
 * Normaliza nombres de unidades a claves válidas de UNITS.
 */
export function resolveUnitKey(unitKey) {
  if (!unitKey) return 'u';
  if (UNITS[unitKey]) return unitKey;
  const s = String(unitKey).trim().toLowerCase();
  if (!s) return 'u';
  if (UNITS[s]) return s;

  if (s === 'g' || s === 'gr' || s === 'grs' || s === 'gramo' || s === 'gramos') return 'g';
  if (s === 'kg' || s === 'kgs' || s === 'kilo' || s === 'kilos') return 'kg';
  if (s === 'ml' || s === 'mls' || s === 'cc') return 'ml';
  if (s === 'l' || s === 'lt' || s === 'lts' || s === 'litro' || s === 'litros') return 'L';
  
  if (s === '$' || s === 'usd' || s === 'dolar' || s === 'dólar' || s === 'dolares' || s === 'dólares') return 'usd';
  if (s === '¢' || s === 'ctv' || s === 'ctvs' || s === 'centavo' || s === 'centavos') return 'ctvs';
  
  if (s === 'u' || s === 'und' || s === 'unds' || s === 'unid' || s === 'unidad' || s === 'unidades' || s === 'pza' || s === 'pzas' || s === 'pieza' || s === 'piezas') return 'u';
  if (s === 'cda' || s === 'cucharada' || s === 'tbsp') return 'cucharada';
  if (s === 'cdita' || s === 'cucharadita' || s === 'tsp') return 'cucharadita';
  if (s === 'cubeta' || s === 'cubetas') return 'cubeta';
  if (s === 'pack' || s === 'paquete' || s === 'paquetes' || s === 'pkt') return 'paquete';
  if (s === 'caja' || s === 'cajas' || s === 'box') return 'caja';
  if (s === 'pizca' || s === 'pzc') return 'pizca';
  if (s === 'tapa' || s === 'tapas') return 'tapa';
  
  if (s === 'atado' || s === 'atados' || s === 'manojo' || s === 'manojos') return 'atado';
  if (s === 'rama' || s === 'ramas') return 'rama';
  if (s === 'cabeza' || s === 'cabezas') return 'cabeza';
  if (s === 'diente' || s === 'dientes') return 'diente';
  if (s === 'tallo' || s === 'tallos') return 'tallo';
  if (s === 'hoja' || s === 'hojas') return 'hoja';
  if (s === 'frasco' || s === 'frascos') return 'frasco';
  if (s === 'tarro' || s === 'tarros') return 'tarro';
  if (s === 'barril' || s === 'barriles') return 'barril';
  if (s === 'gaveta' || s === 'gavetas') return 'gaveta';
  if (s === 'canasta' || s === 'canastas') return 'canasta';
  if (s === 'racimo' || s === 'racimos') return 'racimo';
  if (s === 'malla' || s === 'mallas') return 'malla';
  if (s === 'rollo' || s === 'rollos') return 'rollo';
  if (s === 'caneca' || s === 'canecas') return 'caneca';
  if (s === 'tarrina' || s === 'tarrinas') return 'tarrina';
  if (s === 'bloque' || s === 'bloques') return 'bloque';
  if (s === 'barra' || s === 'barras') return 'barra';
  if (s === 'lonja' || s === 'lonjas' || s === 'rodaja' || s === 'rodajas' || s === 'slice' || s === 'slices') return 'lonja';
  if (s === 'rebanada' || s === 'rebanadas') return 'rebanada';
  if (s === 'filete' || s === 'filetes') return 'filete';
  
  if (s === 'funda' || s === 'fundas' || s === 'bolsa' || s === 'bolsas') return 'funda';

  return 'u';
}

/**
 * Obtiene el peso por pieza de respaldo basado en el nombre del insumo.
 */
export function getFallbackPieceWeight(ingredientName) {
  if (!ingredientName || typeof ingredientName !== 'string') return 1;
  const s = ingredientName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (s.includes('huevo')) return 50;
  if (s.includes('limon')) return 5; // 5ml por unidad coctelería
  if (s.includes('mozzarella') || s.includes('mosarela')) {
    if (s.includes('papa') || s.includes('nacho') || s.includes('sale')) return 80;
    return 30; // 30g porción estándar / humitas
  }
  if (s.includes('cheddar')) return 18; // 18g por lámina
  if (s.includes('jamon')) return 30; // 30g por porción
  if (s.includes('carne') || s.includes('pollo') || s.includes('lomo')) return 125; // 125g por porción
  if (s.includes('tocino')) return 20; // 20g por lonja
  if (s.includes('aguacate') || s.includes('guacamole')) return 200; // 200g pulpa limpia por unidad (rango 180g-220g)
  if (s.includes('tomate') || s.includes('cebolla') || s.includes('pimiento')) return 1; // 1u directo (4-5 rodajas en sándwiches)
  if (s.includes('pan') || s.includes('bagel') || s.includes('burger') || s.includes('hamburguesa')) return 80;
  if (s.includes('papa') || s.includes('yuquita') || s.includes('platano') || s.includes('verde') || s.includes('porcion')) return 150;
  if (s.includes('camaron') || s.includes('frutilla')) return 15;
  if (s.includes('mantequilla')) return 20;
  if (s.includes('arroz')) return 50;

  return 1; // Fallback genérico: 1g = 1u
}

/**
 * Obtiene el tamaño de empaque de respaldo basado en el nombre del insumo.
 */
export function getFallbackPackageSize(ingredientName) {
  if (!ingredientName || typeof ingredientName !== 'string') return undefined;
  const s = ingredientName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (s.includes('masa') || s.includes('disco') || s.includes('empanada')) return 12; // 12u por funda
  if (s.includes('bagel')) return 4; // 4u por funda
  if (s.includes('leche')) return 12; // 12u por caja
  if (s.includes('cubeta') || s.includes('huevos')) return 30; // 30u por cubeta

  return undefined;
}

/**
 * Obtiene la categoría de una unidad dada.
 * @param {string} unit 
 * @returns {string|null}
 */
export function getUnitCategory(unit) {
  const resolved = resolveUnitKey(unit);
  if (!resolved || !UNITS[resolved]) return null;
  return UNITS[resolved].category;
}

/**
 * Convierte cualquier cantidad y unidad a su unidad base correspondiente.
 * @param {number} amount - Cantidad a convertir
 * @param {string} unit - Clave de la unidad origen (ej: 'kg', 'L', 'doc')
 * @returns {{ amount: number, baseUnit: string, category: string }}
 */
export function toBaseUnit(amount, unit) {
  const numAmount = Number(amount);
  if (isNaN(numAmount)) {
    return { amount: 0, baseUnit: 'u', category: CATEGORIES.CONTEO };
  }

  const resolved = resolveUnitKey(unit);
  const unitDef = UNITS[resolved] || UNITS.u;

  const baseAmount = numAmount * unitDef.factor;
  const baseUnit = BASE_UNITS[unitDef.category];

  return {
    amount: Number(baseAmount.toFixed(6)),
    baseUnit,
    category: unitDef.category,
  };
}

/**
 * Convierte automáticamente una cantidad de una unidad a otra.
 * Soporta conversiones directas en la misma categoría.
 * Si las unidades pertenecen a categorías diferentes, soporta parámetros opcionales
 * como density (g/ml), pieceWeight (g/u o ml/u), o purchasePackageSize.
 * 
 * @param {number} amount - Cantidad origen
 * @param {string} fromUnit - Unidad origen
 * @param {string} toUnit - Unidad destino
 * @param {Object} [options] - Opciones adicionales (ej: density, pieceWeight, purchasePackageSize, ingredientName)
 * @returns {number} Cantidad convertida
 */
export function convertQuantity(amount, fromUnit, toUnit, options = {}) {
  const numAmount = Number(amount);
  if (isNaN(numAmount)) {
    return 0;
  }

  const resolvedFrom = resolveUnitKey(fromUnit);
  const resolvedTo = resolveUnitKey(toUnit);

  if (resolvedFrom === resolvedTo) {
    return numAmount;
  }

  const fromDef = UNITS[resolvedFrom] || UNITS.u;
  const toDef = UNITS[resolvedTo] || UNITS.u;

  // Misma categoría: Conversión directa sin intervención del usuario
  if (fromDef.category === toDef.category) {
    const baseValue = numAmount * fromDef.factor;
    const targetValue = baseValue / toDef.factor;
    return Number(targetValue.toFixed(6));
  }

  // Conversión entre categorías (ej: PESO <-> VOLUMEN usando densidad)
  if (
    (fromDef.category === CATEGORIES.PESO && toDef.category === CATEGORIES.VOLUMEN) ||
    (fromDef.category === CATEGORIES.VOLUMEN && toDef.category === CATEGORIES.PESO)
  ) {
    const density = options.density || 1; // densidad por defecto 1 g/ml (como agua)
    const baseFrom = toBaseUnit(numAmount, resolvedFrom); // g o ml

    let baseToAmount;
    if (fromDef.category === CATEGORIES.PESO) {
      // g a ml: ml = g / densidad
      baseToAmount = baseFrom.amount / density;
    } else {
      // ml a g: g = ml * densidad
      baseToAmount = baseFrom.amount * density;
    }

    const result = baseToAmount / toDef.factor;
    return Number(result.toFixed(6));
  }

  // Conversión CONTEO <-> PESO/VOLUMEN usando pieceWeight o respaldo
  if (fromDef.category === CATEGORIES.CONTEO || toDef.category === CATEGORIES.CONTEO) {
    let pieceWeight = options.pieceWeight || options.unitWeight;
    if (!pieceWeight && options.ingredientName) {
      pieceWeight = getFallbackPieceWeight(options.ingredientName);
    }
    if (!pieceWeight || isNaN(Number(pieceWeight))) {
      pieceWeight = 1; // Fallback genérico de seguridad para no bloquear ventas
    }

    const baseFrom = toBaseUnit(numAmount, resolvedFrom);
    let baseToAmount;

    if (fromDef.category === CATEGORIES.CONTEO) {
      // u -> g / ml
      baseToAmount = baseFrom.amount * pieceWeight;
    } else {
      // g / ml -> u
      baseToAmount = baseFrom.amount / pieceWeight;
    }

    const result = baseToAmount / toDef.factor;
    return Number(result.toFixed(6));
  }

  return numAmount;
}

/**
 * Retorna la lista de todas las unidades soportadas agrupadas por categoría.
 */
export function getSupportedUnits() {
  const result = {
    [CATEGORIES.PESO]: [],
    [CATEGORIES.VOLUMEN]: [],
    [CATEGORIES.CONTEO]: [],
  };

  Object.entries(UNITS).forEach(([key, def]) => {
    result[def.category].push({
      key,
      name: def.name,
      factor: def.factor,
      symbol: def.symbol,
    });
  });

  return result;
}

/**
 * Formatea un número con su unidad de manera legible.
 * @param {number} amount 
 * @param {string} unit 
 * @returns {string}
 */
export function formatQuantity(amount, unit) {
  const def = UNITS[unit];
  const formattedNumber = Number(amount).toLocaleString('es-ES', {
    maximumFractionDigits: 3,
  });
  return `${formattedNumber} ${def ? def.symbol || def.name : unit}`;
}
