const path = require('path');
const { sequelize, APU, APUComponent, BudgetItem } = require('../models');
const ApiError = require('../utils/ApiError');
const { extractStructuredData, extractStructuredDataFromText } = require('./aiVisionService');
const { getExtractor } = require('../config/aiDocumentExtractors');
const { workbookToText } = require('./budgetItemsScanService');
const { recomputeAndPersistApuCost, resolveBudgetItemFields } = require('./budgetService');
const { resolveLaborRow, compareWithTolerance } = require('./apuLaborResourceService');

const EXCEL_EXTENSIONS = ['.xlsx', '.xls'];

function sanitizeResourceList(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r) => r && String(r.name || '').trim())
    .map((r) => ({
      name: String(r.name).trim(),
      unit: r.unit ? String(r.unit).trim() : null,
      quantity: r.quantity != null ? Number(r.quantity) : null,
      unitValue: r.unitValue != null ? Number(r.unitValue) : null,
    }))
    .filter((r) => r.quantity != null && !Number.isNaN(r.quantity) && r.unitValue != null && !Number.isNaN(r.unitValue));
}

// A diferencia de sanitizeResourceList (materiales/equipos/transporte), una fila de mano de obra
// NUNCA se descarta solo porque le falte rendimiento/prestaciones/total del archivo — eso es
// justo lo que resolveLaborRow necesita marcar para que el usuario lo revise (requisito explícito:
// "no asumas, márcalo"). Solo se descarta si ni siquiera trae nombre.
function sanitizeLaborRawList(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r) => r && String(r.name || '').trim())
    .map((r) => ({
      name: String(r.name).trim(),
      unit: r.unit ? String(r.unit).trim() : null,
      quantity: r.quantity != null ? Number(r.quantity) : null,
      yieldRaw: r.yieldRaw != null ? Number(r.yieldRaw) : null,
      dailyValueRaw: r.dailyValueRaw != null ? Number(r.dailyValueRaw) : null,
      benefitsRaw: r.benefitsRaw != null ? String(r.benefitsRaw) : null,
      fileTotalRaw: r.fileTotalRaw != null ? Number(r.fileTotalRaw) : null,
    }));
}

function toNumberOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Verificación a nivel de APU completo (requisito: comparar también el subtotal de mano de obra y
// el precio unitario del APU, no solo cada fila). materiales/equipos/transporte usan la fórmula
// simple de siempre (cantidad × valor unitario); mano de obra usa el total YA resuelto por fila
// (resolveLaborRow) — si alguna fila de mano de obra todavía necesita revisión, el subtotal/total
// quedan marcados como incompletos en vez de calcularse con un dato que falta.
function buildApuVerification({ materials, labor, equipment, transport, raw }) {
  const sumSimple = (list) => list.reduce((s, r) => s + Number(r.quantity || 0) * Number(r.unitValue || 0), 0);
  const materialsSubtotal = sumSimple(materials);
  const equipmentSubtotal = sumSimple(equipment);
  const transportSubtotal = sumSimple(transport);
  const laborIncomplete = labor.some((r) => r.needsReview);
  const laborSubtotal = laborIncomplete ? null : labor.reduce((s, r) => s + Number(r.calculatedTotal || 0), 0);
  const apuUnitPrice = laborIncomplete ? null : materialsSubtotal + laborSubtotal + equipmentSubtotal + transportSubtotal;

  const materialsCheck = compareWithTolerance(materialsSubtotal, toNumberOrNull(raw?.materialsSubtotalRaw));
  const laborCheck = compareWithTolerance(laborSubtotal, toNumberOrNull(raw?.laborSubtotalRaw));
  const equipmentCheck = compareWithTolerance(equipmentSubtotal, toNumberOrNull(raw?.equipmentSubtotalRaw));
  const transportCheck = compareWithTolerance(transportSubtotal, toNumberOrNull(raw?.transportSubtotalRaw));
  const unitPriceCheck = compareWithTolerance(apuUnitPrice, toNumberOrNull(raw?.apuUnitPriceRaw));

  return {
    materialsSubtotal, laborSubtotal, equipmentSubtotal, transportSubtotal, apuUnitPrice, laborIncomplete,
    fileMaterialsSubtotal: toNumberOrNull(raw?.materialsSubtotalRaw),
    fileLaborSubtotal: toNumberOrNull(raw?.laborSubtotalRaw),
    fileEquipmentSubtotal: toNumberOrNull(raw?.equipmentSubtotalRaw),
    fileTransportSubtotal: toNumberOrNull(raw?.transportSubtotalRaw),
    fileApuUnitPrice: toNumberOrNull(raw?.apuUnitPriceRaw),
    materialsMatches: materialsCheck.matches,
    laborMatches: laborCheck.matches,
    equipmentMatches: equipmentCheck.matches,
    transportMatches: transportCheck.matches,
    apuUnitPriceMatches: unitPriceCheck.matches,
  };
}

// Lee, con IA, el análisis de precio unitario de UN ítem ya identificado (ver
// aiDocumentExtractors.budgetItemApu) — nunca crea nada, solo devuelve una vista previa editable
// para que el usuario la revise antes de confirmar (ver createBudgetItemsWithProjectApu). La mano
// de obra viene resuelta fila por fila (resolveLaborRow): cálculo hecho por el backend, nunca por
// la IA, y verificado contra el total que ya trae el archivo.
async function scanItemApu({ buffer, mimetype, originalname, itemDescription }) {
  if (!itemDescription || !itemDescription.trim()) throw new ApiError(400, 'itemDescription es obligatorio');
  const extractor = getExtractor('budgetItemApu');
  const instructions = extractor.instructionsTemplate.replace('{{itemDescription}}', itemDescription.trim());
  const ext = path.extname(originalname || '').toLowerCase();

  let result;
  if (EXCEL_EXTENSIONS.includes(ext)) {
    let text;
    try {
      text = workbookToText(buffer);
    } catch (err) {
      throw new ApiError(422, `No se pudo leer el archivo Excel: ${err.message}`);
    }
    if (!text.trim()) throw new ApiError(422, 'El archivo Excel no tiene contenido legible en ninguna hoja.');
    result = await extractStructuredDataFromText({ text, instructions, schemaDescription: extractor.schemaDescription, maxTokens: extractor.maxTokens });
  } else {
    result = await extractStructuredData({ buffer, mimetype, instructions, schemaDescription: extractor.schemaDescription, maxTokens: extractor.maxTokens });
  }

  const materials = sanitizeResourceList(result?.materials);
  const labor = sanitizeLaborRawList(result?.labor).map(resolveLaborRow);
  const equipment = sanitizeResourceList(result?.equipment);
  const transport = sanitizeResourceList(result?.transport);
  if (!materials.length && !labor.length && !equipment.length && !transport.length) {
    throw new ApiError(422, `No se pudo identificar un análisis unitario reconocible para "${itemDescription}" en el archivo. Verifica que el archivo lo contenga o inténtalo con otro archivo.`);
  }
  const verification = buildApuVerification({ materials, labor, equipment, transport, raw: result });
  return { materials, labor, equipment, transport, verification };
}

// Defaults elegidos para que CADA fórmula de budgetService.computeSectionCosts colapse a
// "cantidad × valor unitario" (yield=1, wastePercent=0, transporte en modo distancia_peso con
// distancia=1) — así el costo de cada recurso coincide exactamente con lo que ya muestra un
// análisis unitario simple ya calculado, sin pedirle a la IA conceptos internos (rendimiento) que
// casi nunca están explícitos para materiales/equipos/transporte en el documento fuente. Sin
// priceItemId nunca: el nombre/unidad/valor quedan en description/unit/unitValue (manual) — ver
// APUComponent. Mano de obra NO usa esta función (ver buildLaborComponentRows): ahí sí vienen
// rendimiento y prestaciones reales, resueltos por apuLaborResourceService.
function buildComponentRows(apuId, resources, category) {
  return resources.map((r) => {
    const base = {
      apuId,
      category,
      priceItemId: null,
      description: r.name,
      unit: r.unit,
      quantity: r.quantity,
      unitValue: r.unitValue,
      yield: 1,
    };
    if (category === 'material') base.wastePercent = 0;
    if (category === 'transporte') {
      base.transportMode = 'distancia_peso';
      base.transportDistance = 1;
    }
    return base;
  });
}

// Construye las filas de mano de obra a partir de valores YA resueltos a un porcentaje de
// prestaciones definitivo (quantity/yield/dailyValue/benefitsPercent — ya sin ambigüedad de
// formato, revisados/editados por el usuario en la vista previa de scanItemApu). unitValue se
// guarda como "valor día CON prestaciones" (dailyValue*(1+benefitsPercent/100)) y prestacionalPercent
// como ese mismo porcentaje — así budgetService.computeSectionCosts/laborBreakdown, SIN CAMBIOS,
// reproduce exactamente cantidad*(valorDía+valorDía*prestaciones)/rendimiento. Lanza si falta algún
// dato obligatorio: aquí ya no corresponde "marcar para revisar", el usuario debió resolverlo antes
// de confirmar.
function buildLaborComponentRows(apuId, resources) {
  return resources.map((r, idx) => {
    const name = String(r.name || '').trim();
    const quantity = toNumberOrNull(r.quantity);
    const yieldVal = toNumberOrNull(r.yield ?? r.yieldRaw);
    const dailyValue = toNumberOrNull(r.dailyValue ?? r.dailyValueRaw);
    const benefitsPercent = toNumberOrNull(r.benefitsPercent);
    if (!name) throw new ApiError(400, `Mano de obra, fila ${idx + 1}: falta el nombre del recurso.`);
    if (!(quantity > 0)) throw new ApiError(400, `Mano de obra "${name}": falta o es inválida la cantidad.`);
    if (!(yieldVal > 0)) throw new ApiError(400, `Mano de obra "${name}": falta o es inválido el rendimiento — revísalo antes de confirmar.`);
    if (!(dailyValue > 0)) throw new ApiError(400, `Mano de obra "${name}": falta o es inválido el valor día.`);
    if (benefitsPercent == null || Number.isNaN(benefitsPercent)) throw new ApiError(400, `Mano de obra "${name}": faltan las prestaciones — revísalas antes de confirmar.`);
    return {
      apuId,
      category: 'personal',
      priceItemId: null,
      description: name,
      unit: r.unit || null,
      quantity,
      yield: yieldVal,
      unitValue: dailyValue * (1 + benefitsPercent / 100),
      prestacionalPercent: benefitsPercent,
    };
  });
}

// Crea, en una sola transacción, un APU privado del proyecto (ver APU.projectId) por cada
// entrada con sus componentes — nunca toca PriceItem/PriceHistory — y el BudgetItem que lo
// referencia. `entries`: [{ item: { unit, quantity, notes }, apu: { name, unit, materials, labor,
// equipment, transport } }]. `budget` debe ser el Budget vigente del proyecto (ya creado/
// asegurado por el llamador, igual que el resto de altas de ítems).
async function createBudgetItemsWithProjectApu({ projectId, budget, entries }) {
  if (!Array.isArray(entries) || !entries.length) throw new ApiError(400, 'Debe enviar al menos un ítem con su APU');

  return sequelize.transaction(async (t) => {
    const createdItems = [];
    for (const entry of entries) {
      const item = entry.item || {};
      const apuData = entry.apu || {};
      if (!item.unit || item.quantity === undefined) throw new ApiError(400, 'Cada ítem requiere unit y quantity');
      if (!apuData.name || !apuData.name.trim()) throw new ApiError(400, 'Cada ítem requiere el nombre de su APU');

      // eslint-disable-next-line no-await-in-loop
      const apu = await APU.create({
        projectId, name: apuData.name.trim(), unit: apuData.unit || item.unit, otherCosts: 0,
      }, { transaction: t });

      const componentRows = [
        ...buildComponentRows(apu.id, sanitizeResourceList(apuData.materials), 'material'),
        ...buildLaborComponentRows(apu.id, Array.isArray(apuData.labor) ? apuData.labor : []),
        ...buildComponentRows(apu.id, sanitizeResourceList(apuData.equipment), 'herramienta'),
        ...buildComponentRows(apu.id, sanitizeResourceList(apuData.transport), 'transporte'),
      ];
      // eslint-disable-next-line no-await-in-loop
      if (componentRows.length) await APUComponent.bulkCreate(componentRows, { transaction: t });

      // eslint-disable-next-line no-await-in-loop
      await recomputeAndPersistApuCost(apu.id, { transaction: t });

      // eslint-disable-next-line no-await-in-loop
      const fields = await resolveBudgetItemFields({
        budget, apuId: apu.id, unit: item.unit, quantity: item.quantity, notes: item.notes, transaction: t,
      });
      // eslint-disable-next-line no-await-in-loop
      createdItems.push(await BudgetItem.create(fields, { transaction: t }));
    }
    return createdItems;
  });
}

module.exports = { scanItemApu, createBudgetItemsWithProjectApu };
