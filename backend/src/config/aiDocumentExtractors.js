// Un extractor por tipo de documento: solo instrucciones de negocio + forma del JSON esperado.
// Los nombres de campo de "rut" e "invoice" coinciden a propósito con los que ya devuelven los
// motores de OCR local (rutScanService/invoiceScanService), para que el frontend no necesite
// ningún cambio al pasar de OCR local a lectura por IA. Agregar un documento nuevo (ej. una
// próxima "orden de pago") es agregar una entrada acá, nada más.
const EXTRACTORS = {
  rut: {
    instructions: 'Este documento es un RUT (Registro Único Tributario) colombiano de un proveedor o cliente. Extrae los datos de identificación básica.',
    schemaDescription: '{ "name": string|null, "nit": string|null, "email": string|null, "phone": string|null, "address": string|null }',
  },
  invoice: {
    instructions: 'Este documento es una factura de compra/gasto. Extrae los datos del proveedor y los totales.',
    schemaDescription: '{ "vendorName": string|null, "vendorNit": string|null, "vendorPhone": string|null, "vendorEmail": string|null, "date": "YYYY-MM-DD"|null, "subtotal": number|null, "taxAmount": number|null, "total": number|null, "items": [{ "description": string, "quantity": number, "unitPrice": number, "totalPrice": number }], "taxes": [{ "name": string, "rate": number|null, "amount": number }] }',
    // Igual que budgetItems: una factura con muchos ítems puede necesitar más espacio de
    // respuesta del que alcanza el default.
    maxTokens: 6000,
  },
  contract: {
    instructions: 'Este documento es un contrato de obra o de servicios. Extrae el objeto del contrato (descripción de su alcance), sus datos clave, y el número o consecutivo de contrato/adjudicación (busca etiquetas como "Contrato No.", "No. de Contrato", "Contrato N°" u similares, tal como aparece en el documento, sin inventar un formato).',
    schemaDescription: '{ "object": string|null, "value": number|null, "signedDate": "YYYY-MM-DD"|null, "endDate": "YYYY-MM-DD"|null, "contractNumber": string|null }',
  },
  // Contrato laboral o civil de UN trabajador/contratista (ver employeeContractController.js, flujo
  // de "Subir contrato externo"), distinto del extractor "contract" de arriba (que es el contrato
  // con el CLIENTE del proyecto). contractType debe venir en el código interno del sistema, no en
  // español, para poder precargar directo el selector del formulario sin un mapeo adicional.
  employeeContract: {
    instructions: 'Este documento es un contrato laboral o civil (de prestación de servicios o subcontratación) de un trabajador o contratista colombiano. Extrae sus datos clave. El campo "contractType" debe ser EXACTAMENTE uno de estos códigos (en inglés, tal como aparecen aquí, nunca en español ni traducidos): "obra_labor" (contrato por obra o labor), "termino_fijo" (contrato a término fijo), "termino_indefinido" (contrato a término indefinido), "aprendizaje" (contrato de aprendizaje), "prestacion_servicios" (contrato de prestación de servicios), "subcontratista_natural" (subcontrato con persona natural), "subcontratista_juridica" (subcontrato con persona jurídica/empresa) — infiere cuál corresponde según el título y las cláusulas del documento. Extrae también el nombre completo y el número de cédula/documento de identidad de la persona contratada (para verificar que coincide con el trabajador del sistema), el salario mensual u honorarios (el valor que se paga, no un valor total acumulado a menos que el documento no distinga), y si el documento aparenta estar firmado: busca firmas manuscritas, firma digital, huella o sellos de las partes, o menciones explícitas de que ya fue firmado.',
    schemaDescription: '{ "contractType": string|null, "startDate": "YYYY-MM-DD"|null, "endDate": "YYYY-MM-DD"|null, "salaryValue": number|null, "personName": string|null, "personDocumentNumber": string|null, "appearsSigned": boolean|null }',
  },
  policy: {
    instructions: 'Este documento es una póliza de seguro asociada a un proyecto de construcción (ej. cumplimiento, responsabilidad civil, todo riesgo). Extrae su tipo y su vigencia.',
    schemaDescription: '{ "type": string|null, "value": number|null, "coverageStart": "YYYY-MM-DD"|null, "coverageEnd": "YYYY-MM-DD"|null }',
  },
  // Presupuesto de obra (lista de ítems), usado por "Avance por Ítem" para crear ítems SIN
  // vincularlos al catálogo APU. Puede recibir una imagen/PDF (vía visión) o texto ya extraído
  // de un Excel (ver budgetItemsScanService.js, que convierte la hoja a texto antes de llamar
  // acá porque Claude no lee .xlsx como documento nativo).
  budgetItems: {
    instructions: 'Este documento es un presupuesto de obra de construcción (puede ser un contrato de suministro con partidas sin análisis de precio unitario). Contiene una tabla con varios ítems (materiales, actividades, capítulos, etc). Extrae CADA fila de ítem como un elemento independiente del array, ignorando encabezados de columna, subtotales de capítulo y la fila de total general. Para cada ítem determina además si su precio YA INCLUYE IVA o está ANTES de IVA (vatIncluded): busca indicios explícitos como encabezados de columna ("Valor con IVA"/"Valor antes de IVA"/"Valor + IVA"), notas al pie, o una fila de totales que separe Subtotal/IVA/Total (en ese caso los precios de las filas están ANTES de IVA). Si el documento indica la tarifa de IVA, repórtala en vatPercent; si no la indica pero sí hay certeza de que el precio no incluye IVA, usa 19 (tarifa general en Colombia). Si el documento NO da ninguna indicación clara sobre si el precio incluye IVA o no, NO ASUMAS NADA: reporta vatIncluded como null (para que quede marcado para revisión manual) en vez de adivinar.',
    schemaDescription: '{ "items": [ { "description": string, "unit": string|null, "quantity": number|null, "unitPrice": number|null, "totalPrice": number|null, "vatIncluded": boolean|null, "vatPercent": number|null } ] }',
    // Una lista de ítems puede ser mucho más larga que los demás extractores (que devuelven un
    // solo objeto): un presupuesto real con decenas/cientos de renglones necesita mucho más
    // espacio de respuesta o se corta a mitad del JSON (ver el chequeo de stop_reason en
    // aiVisionService.callClaude).
    maxTokens: 8000,
  },
  // Análisis de Precio Unitario (APU) de UN ítem específico de presupuesto, usado por
  // "Presupuesto del Proyecto" > modo con APU (ver projectApuService.js). A diferencia de
  // budgetItems (que lee la lista de ítems), esto lee el DESGLOSE de recursos de un solo ítem ya
  // identificado — el nombre del ítem se inyecta en las instrucciones en tiempo de llamada (ver
  // buildBudgetItemApuInstructions) para que la IA busque justo ESE análisis dentro del
  // documento, que puede contener varios. Los componentes se cargan siempre con nombre/unidad/
  // valor manual (nunca contra la Base de Precios): por eso no se pide código de insumo.
  // Mano de obra (labor) se extrae con sus 7 columnas SEPARADAS tal como aparecen en el documento
  // (ítem, unidad, cantidad, rendimiento, valor día, prestaciones, valor total de la fila) — la IA
  // NUNCA calcula el valor total de mano de obra, solo transcribe; el cálculo (y su verificación
  // contra lineTotal) los hace laborNormalizationService.js en el backend (ver projectApuService.js
  // #buildLaborComponentRows). "prestaciones" se pide como TEXTO tal cual aparece (puede traer el
  // símbolo "%", una coma decimal, o ningún símbolo) porque el formato en que viene (porcentaje,
  // decimal, factor o valor en pesos) es justo lo que el backend necesita distinguir — si la IA lo
  // convirtiera a número se perdería esa pista. Las otras 3 categorías conservan su forma simple de
  // siempre (no llevan rendimiento/prestaciones) — ver buildComponentRows, que no cambió para ellas.
  budgetItemApu: {
    instructionsTemplate: 'Este documento es un presupuesto de obra con análisis de precios unitarios (APU). Busca específicamente el análisis de precio unitario del ítem "{{itemDescription}}" (puede aparecer como una tabla separada, una hoja aparte, o una sección con ese nombre/código). Extrae sus recursos agrupados en las 4 categorías estándar de un APU: materiales, mano de obra, equipos/herramientas y transporte. Para materiales/equipos/transporte extrae nombre, unidad, cantidad (por unidad del ítem) y valor unitario, tal como aparecen. Para MANO DE OBRA, la tabla suele traer 7 columnas: ítem, unidad, cantidad, rendimiento, valor día, prestaciones y valor total de la fila — extrae las 7 POR SEPARADO, sin hacer ninguna cuenta: "benefitsRaw" debe ser el texto EXACTO de la celda de prestaciones, conservando el símbolo "%" si lo trae, la coma decimal si la trae, o el valor en pesos si así viene (ej. "70.00%", "0,85", "1,70", "63000"); "fileTotalRaw" es el valor total que YA trae esa fila en el documento (no lo calcules). Si alguna de las 7 columnas no aparece para una fila, usa null en ese campo — no inventes ni asumas un valor. Además, si el documento muestra un subtotal de cada sección (materiales, mano de obra, equipos, transporte) o el valor unitario total del APU, inclúyelos tal cual aparecen en los campos indicados (para comparar contra lo calculado); si no aparecen, usa null. Interpreta los números en formato colombiano (punto de miles, coma decimal) cuando corresponda. Si no encuentras un análisis unitario reconocible para ese ítem, devuelve las 4 listas vacías y los subtotales en null — no inventes recursos.',
    schemaDescription: '{ "materials": [ { "name": string, "unit": string|null, "quantity": number|null, "unitValue": number|null } ], "labor": [ { "name": string, "unit": string|null, "quantity": number|null, "yieldRaw": number|null, "dailyValueRaw": number|null, "benefitsRaw": string|null, "fileTotalRaw": number|null } ], "equipment": [ { "name": string, "unit": string|null, "quantity": number|null, "unitValue": number|null } ], "transport": [ { "name": string, "unit": string|null, "quantity": number|null, "unitValue": number|null } ], "materialsSubtotalRaw": number|null, "laborSubtotalRaw": number|null, "equipmentSubtotalRaw": number|null, "transportSubtotalRaw": number|null, "apuUnitPriceRaw": number|null }',
    // Subido de 4000 a 6000: el esquema de mano de obra pasó de 4 a 7 campos por fila (más los 5
    // subtotales nuevos), y un APU real puede traer varias decenas de recursos entre sus 4 categorías.
    maxTokens: 6000,
  },
  // Cotización de un proveedor (Estudio de Mercado de Cotizaciones). Puede venir en formatos muy
  // distintos entre proveedores; un campo que no se pueda leer con confianza debe quedar en null
  // en vez de inventado (ver marketStudyScanService.js, que además marca needsReview por ítem).
  supplierQuotation: {
    instructions: 'Este documento es una cotización de un proveedor en respuesta a una solicitud de compra de materiales o servicios. Extrae el nombre del proveedor, cada ítem cotizado (con su cantidad, unidad, precio unitario y precio total), el tiempo de entrega ofrecido (tal como aparece escrito, sin forzarlo a un formato fijo), la validez de la oferta y las condiciones de pago.',
    schemaDescription: '{ "supplierName": string|null, "deliveryTime": string|null, "validUntil": "YYYY-MM-DD"|null, "paymentTerms": string|null, "items": [ { "name": string, "unit": string|null, "quantity": number|null, "unitPrice": number|null, "totalPrice": number|null } ] }',
    maxTokens: 6000,
  },
  // Mapeo de columnas para la importación masiva de materiales (ver materialImportService.js) —
  // solo se llama cuando el archivo subido NO trae los encabezados de la plantilla oficial
  // reconocibles por coincidencia de texto (ver detectColumnMapping). Recibe los encabezados reales
  // del archivo + un puñado de filas de muestra (texto plano, nunca el archivo como documento: acá
  // no hace falta visión) y debe decidir, para cada campo del material, cuál encabezado del archivo
  // le corresponde (o null si ese campo no está presente en el archivo).
  materialImportColumnMapping: {
    instructions: 'Estas son las primeras filas (encabezados + algunas filas de datos de muestra, separadas por tabulador) de un archivo de materiales para importar a un catálogo. Los campos que se necesitan identificar son: "code" (código o referencia del material, opcional), "name" (nombre o descripción del material, obligatorio), "unit" (unidad de medida, obligatorio), "category" (categoría o grupo del material, opcional), "description" (descripción adicional u observaciones, opcional), "referenceCost" (costo, precio o valor de referencia, opcional). Para cada campo, identifica EXACTAMENTE cuál encabezado de columna del archivo le corresponde (usa el texto del encabezado tal como aparece, carácter por carácter) — si ese campo no tiene una columna correspondiente en el archivo, usa null. Un mismo encabezado nunca puede corresponder a dos campos distintos.',
    schemaDescription: '{ "code": string|null, "name": string|null, "unit": string|null, "category": string|null, "description": string|null, "referenceCost": string|null }',
    maxTokens: 500,
  },
};

function getExtractor(key) {
  const extractor = EXTRACTORS[key];
  if (!extractor) throw new Error(`No existe un extractor de IA para "${key}"`);
  return extractor;
}

module.exports = { EXTRACTORS, getExtractor };
