// Normalización y verificación de la mano de obra leída con IA de un APU real (ver
// projectApuService.js#scanItemApu / aiDocumentExtractors.js#budgetItemApu).
//
// Por qué existe: la IA solo transcribe las 7 columnas que trae el documento (ítem, unidad,
// cantidad, rendimiento, valor día, prestaciones, valor total de la fila) — NUNCA hace la cuenta.
// Este archivo hace la cuenta en el backend, usando la fórmula correcta (quantity * (dailyValue *
// (1 + benefitsPercent/100)) / yield) y la verifica contra el total que ya trae el archivo en cada
// fila, sin inventar ningún dato que falte.
//
// IMPORTANTE (instrucción explícita del usuario): esto NO cambia la fórmula de
// budgetService.computeSectionCosts/laborBreakdown (la de la Base de Precios/APU general), que
// sigue intacta. En cambio, lo que se guarda en APUComponent.unitValue para un componente de
// personal pasa a ser el "valor día CON prestaciones" (dailyValue * (1 + benefitsPercent/100)), que
// es justo la convención que esa fórmula ya asume — así el total que produce, sin tocarla, coincide
// con la fórmula pedida: cantidad * (valor_día + valor_día*prestaciones) / rendimiento.

const TOLERANCE = 1; // máxima diferencia de redondeo tolerada, en pesos, por fila/subtotal/total.

// Interpreta un número que puede venir en formato colombiano (punto de miles, coma decimal) o ya
// como number. Regla: el último separador (coma o punto) que aparece es el decimal; cualquier otro
// anterior es de miles. Si solo hay UN separador con exactamente 3 dígitos después, se asume que es
// de miles (un valor en pesos casi nunca trae 3 cifras decimales) salvo que también haya otro
// separador antes (ese caso ya lo cubre la regla del "último separador").
function parseFlexibleNumber(raw) {
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw).trim().replace(/[^0-9.,-]/g, '');
  if (!cleaned) return null;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma === -1 && lastDot === -1) {
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  const decimalSep = lastComma > lastDot ? ',' : '.';
  const thousandsSep = decimalSep === ',' ? '.' : ',';
  const decimalSepCount = cleaned.split(decimalSep).length - 1;
  const hasThousandsSep = cleaned.includes(thousandsSep);
  const [wholePart, ...rest] = cleaned.split(decimalSep);
  const decimalPart = rest.join('');
  if (decimalSepCount === 1 && !hasThousandsSep && decimalPart.length === 3) {
    const n = Number(`${wholePart}${decimalPart}`);
    return Number.isFinite(n) ? n : null;
  }
  const integerPart = wholePart.split(thousandsSep).join('');
  const n = Number(`${integerPart}.${decimalPart}`);
  return Number.isFinite(n) ? n : null;
}

// Determina el porcentaje real de prestaciones a partir de como venga en el archivo: porcentaje
// ("85%"), decimal (0,85), factor que ya incluye la base (1,85) o un valor absoluto en pesos
// (ej. 63000) convertido a su porcentaje equivalente sobre el valor día (para reutilizar la misma
// fórmula sin cambiarla). Si falta o no se puede interpretar, NO asume nada: lo marca para revisión
// (requisito explícito del usuario — nunca elegir un valor en silencio).
function normalizeBenefits(benefitsRaw, dailyValue) {
  if (benefitsRaw == null || String(benefitsRaw).trim() === '') {
    return { percent: null, needsReview: true, reviewReason: 'missing_benefits' };
  }
  const text = String(benefitsRaw).trim();
  const isPercent = /%/.test(text);
  const numeric = parseFlexibleNumber(text.replace(/%/g, ''));
  if (numeric == null) {
    return { percent: null, needsReview: true, reviewReason: 'unparseable_benefits' };
  }
  if (numeric < 0) {
    return { percent: null, needsReview: true, reviewReason: 'negative_benefits' };
  }
  if (isPercent) {
    return { percent: numeric, needsReview: false };
  }
  if (numeric <= 3) {
    // Sin símbolo "%": <1 es la fracción del porcentaje (0.85 = 85%); >=1 es un factor que ya
    // incluye la base (1.85 = base + 85% de base, o sea 85% de prestaciones).
    const percent = numeric >= 1 ? (numeric - 1) * 100 : numeric * 100;
    return { percent, needsReview: false };
  }
  // Un número grande sin "%" no es un porcentaje/factor plausible (las prestaciones en Colombia
  // rara vez superan 100%-120%) — se interpreta como un valor en pesos ya calculado, convertido a
  // su porcentaje equivalente sobre el valor día.
  if (!(dailyValue > 0)) {
    return { percent: null, needsReview: true, reviewReason: 'benefits_absolute_no_daily_value' };
  }
  return { percent: (numeric / dailyValue) * 100, needsReview: false, wasAbsoluteValue: true };
}

// Resuelve UNA fila de mano de obra: normaliza prestaciones, calcula el total con la fórmula
// correcta y lo compara contra el total que ya trae el archivo (si vino). Nunca elige en silencio
// entre dos valores que no coinciden: deja ambos en el resultado y marca needsReview.
function resolveLaborRow(row) {
  const name = row.name || '';
  const unit = row.unit || null;
  const quantity = row.quantity != null ? Number(row.quantity) : null;
  const dailyValue = row.dailyValueRaw != null ? Number(row.dailyValueRaw) : null;
  const yieldVal = row.yieldRaw != null ? Number(row.yieldRaw) : null;
  const fileTotal = row.fileTotalRaw != null ? Number(row.fileTotalRaw) : null;

  // flags bloquea la vista previa (falta un dato que no debe asumirse, o el total no cuadra);
  // infoFlags es solo informativo (se resolvió correctamente, pero vale la pena mostrarlo).
  const flags = [];
  const infoFlags = [];
  if (!(quantity > 0)) flags.push('missing_quantity');
  if (!(dailyValue > 0)) flags.push('missing_daily_value');
  if (row.yieldRaw == null) flags.push('missing_yield');
  else if (!(yieldVal > 0)) flags.push('zero_or_invalid_yield');

  const benefits = normalizeBenefits(row.benefitsRaw, dailyValue);
  if (benefits.needsReview) flags.push(benefits.reviewReason);

  let calculatedTotal = null;
  let calculatedTotalNoBenefits = null;
  let matchesFile = null;
  let usedFormula = null; // 'with_benefits' | 'without_benefits'

  const canCompute = quantity > 0 && dailyValue > 0 && yieldVal > 0 && !benefits.needsReview;
  if (canCompute) {
    calculatedTotal = (quantity * (dailyValue * (1 + benefits.percent / 100))) / yieldVal;
    calculatedTotalNoBenefits = (quantity * dailyValue) / yieldVal;
    if (fileTotal != null) {
      const diffWith = Math.abs(calculatedTotal - fileTotal);
      const diffWithout = Math.abs(calculatedTotalNoBenefits - fileTotal);
      if (diffWith <= TOLERANCE) {
        matchesFile = true;
        usedFormula = 'with_benefits';
      } else if (diffWithout <= TOLERANCE) {
        // El valor día del archivo YA incluía las prestaciones: sumarlas de nuevo las duplicaría.
        matchesFile = true;
        usedFormula = 'without_benefits';
        infoFlags.push('benefits_already_included');
      } else {
        matchesFile = false;
        flags.push('total_mismatch');
      }
    } else {
      usedFormula = 'with_benefits';
    }
  }

  // Lo que se guarda en APUComponent para que computeSectionCosts (sin cambios) reproduzca el
  // total correcto: "valor día con prestaciones" ya resuelto, salvo que el archivo ya las traía
  // incluidas en el valor día (ahí se guarda tal cual y prestacionalPercent queda en 0).
  const resolvedUnitValue = !canCompute
    ? (dailyValue ?? null)
    : (usedFormula === 'without_benefits' ? dailyValue : dailyValue * (1 + benefits.percent / 100));
  const resolvedPrestacionalPercent = !canCompute
    ? 0
    : (usedFormula === 'without_benefits' ? 0 : benefits.percent);
  const resolvedYield = yieldVal > 0 ? yieldVal : 1;

  return {
    name, unit, quantity, yield: row.yieldRaw != null ? yieldVal : null,
    dailyValue, benefitsRaw: row.benefitsRaw ?? null,
    benefitsPercent: benefits.needsReview ? null : benefits.percent,
    fileTotal, calculatedTotal, calculatedTotalNoBenefits, matchesFile, usedFormula,
    resolvedUnitValue, resolvedPrestacionalPercent, resolvedYield,
    needsReview: flags.length > 0, flags, infoFlags,
  };
}

// Compara un total calculado contra el que trae el archivo (subtotal de sección, precio unitario
// del APU), con la misma tolerancia de redondeo que las filas individuales.
function compareWithTolerance(calculated, fileValue) {
  if (fileValue == null || calculated == null) return { matches: null, diff: null };
  const diff = Number(calculated) - Number(fileValue);
  return { matches: Math.abs(diff) <= TOLERANCE, diff };
}

module.exports = { parseFlexibleNumber, normalizeBenefits, resolveLaborRow, compareWithTolerance, TOLERANCE };
