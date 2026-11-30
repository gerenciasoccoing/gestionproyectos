// Constructor de plantillas HSEQ (ver la especificación, sección 2.1/2.2) — crear/editar/eliminar
// una plantilla es exclusivo de Administrador (el código, los campos y los firmantes son
// configuración del sistema, no un dato de negocio del día a día); cualquiera con el permiso
// 'hseq:view' puede listarlas y verlas (para elegir cuál usar al crear un registro, ver
// hseqRecordController.js, todavía no implementado).
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { HseqTemplate, HseqRecord } = require('../models');
const { assignNewCode, assertCodeAvailable } = require('../services/hseqCodingService');
const { FIELD_TYPES, SCOPES, TARGET_TYPES, CODE_TIPOS } = require('../config/hseqFieldTypes');

function assertAdmin(req) {
  if (!req.user.isAdmin) throw new ApiError(403, 'Solo un Administrador puede crear o editar plantillas HSEQ.');
}

// Validación de forma de fieldsSchema/signerRoles — no hace falta nada más estricto: el motor es
// deliberadamente abierto (ver la especificación, "constructor de plantillas configurable"), esto
// solo evita guardar algo que el renderizador de PDF o el formulario de captura no podrían
// interpretar después.
function validateFieldsSchema(fieldsSchema) {
  if (!Array.isArray(fieldsSchema)) throw new ApiError(400, 'fieldsSchema debe ser una lista de campos.');
  const keys = new Set();
  fieldsSchema.forEach((f, i) => {
    if (!f.key || typeof f.key !== 'string') throw new ApiError(400, `Campo #${i + 1}: key es obligatoria.`);
    if (keys.has(f.key)) throw new ApiError(400, `Campo "${f.key}" repetido — cada key debe ser única dentro de la plantilla.`);
    keys.add(f.key);
    if (!f.label) throw new ApiError(400, `Campo "${f.key}": label es obligatoria.`);
    if (!FIELD_TYPES.includes(f.type)) throw new ApiError(400, `Campo "${f.key}": type debe ser uno de ${FIELD_TYPES.join(', ')}.`);
  });
}

function validateSignerRoles(signerRoles) {
  if (!Array.isArray(signerRoles)) throw new ApiError(400, 'signerRoles debe ser una lista de roles de firma.');
  const roles = new Set();
  signerRoles.forEach((s, i) => {
    if (!s.role || typeof s.role !== 'string') throw new ApiError(400, `Firmante #${i + 1}: role es obligatorio.`);
    if (roles.has(s.role)) throw new ApiError(400, `Rol de firma "${s.role}" repetido.`);
    roles.add(s.role);
    if (!s.label) throw new ApiError(400, `Firmante "${s.role}": label es obligatoria.`);
  });
}

const list = asyncHandler(async (req, res) => {
  const where = {};
  if (req.query.scope) where.scope = req.query.scope;
  if (req.query.active !== undefined) where.active = req.query.active === 'true';
  const templates = await HseqTemplate.findAll({ where, order: [['code', 'ASC']] });
  res.json(templates);
});

// "Tabla de equivalencia Código anterior → Código nuevo" (ver la especificación) — visible para
// HSEQ y Administrador (misma gate de permisos que list(), ver hseqTemplateRoutes.js).
const codeEquivalence = asyncHandler(async (req, res) => {
  const templates = await HseqTemplate.findAll({
    where: {},
    attributes: ['id', 'legacyCode', 'code', 'name'],
    order: [['legacyCode', 'ASC']],
  });
  res.json(templates.filter((t) => t.legacyCode));
});

const get = asyncHandler(async (req, res) => {
  const template = await HseqTemplate.findByPk(req.params.id);
  if (!template) throw new ApiError(404, 'Plantilla no encontrada');
  res.json(template);
});

const create = asyncHandler(async (req, res) => {
  assertAdmin(req);
  const { name, description, scope, targetType, codeTipo, legacyCode, fieldsSchema, signerRoles, periodicityDays, instructionsText, footerText } = req.body;
  if (!name) throw new ApiError(400, 'name es obligatorio');
  if (!SCOPES.includes(scope)) throw new ApiError(400, `scope debe ser uno de: ${SCOPES.join(', ')}`);
  if (!TARGET_TYPES.includes(targetType)) throw new ApiError(400, `targetType debe ser uno de: ${TARGET_TYPES.join(', ')}`);
  if (!CODE_TIPOS.includes(codeTipo)) throw new ApiError(400, `codeTipo debe ser uno de: ${CODE_TIPOS.join(', ')}`);
  validateFieldsSchema(fieldsSchema || []);
  validateSignerRoles(signerRoles || []);

  const code = await assignNewCode(codeTipo);
  const template = await HseqTemplate.create({
    name, description: description || null, scope, targetType, codeTipo, code,
    legacyCode: legacyCode || null,
    fieldsSchema: fieldsSchema || [],
    signerRoles: signerRoles || [],
    instructionsText: instructionsText || null,
    footerText: footerText || null,
    periodicityDays: periodicityDays || null,
    version: 1,
    versionHistory: [{ version: 1, changedAt: new Date().toISOString(), changedBy: req.user.id, summary: 'Creación de la plantilla' }],
  });
  res.status(201).json(template);
});

const update = asyncHandler(async (req, res) => {
  assertAdmin(req);
  const template = await HseqTemplate.findByPk(req.params.id);
  if (!template) throw new ApiError(404, 'Plantilla no encontrada');

  const { name, description, scope, targetType, legacyCode, fieldsSchema, signerRoles, periodicityDays, active, code, changeSummary, instructionsText, footerText } = req.body;

  let codeChanged = false;
  if (code !== undefined && code !== template.code) {
    await assertCodeAvailable(code, template.id);
    template.code = code;
    codeChanged = true;
  }
  if (name !== undefined) template.name = name;
  if (description !== undefined) template.description = description;
  if (scope !== undefined) {
    if (!SCOPES.includes(scope)) throw new ApiError(400, `scope debe ser uno de: ${SCOPES.join(', ')}`);
    template.scope = scope;
  }
  if (targetType !== undefined) {
    if (!TARGET_TYPES.includes(targetType)) throw new ApiError(400, `targetType debe ser uno de: ${TARGET_TYPES.join(', ')}`);
    template.targetType = targetType;
  }
  if (legacyCode !== undefined) template.legacyCode = legacyCode || null;
  if (fieldsSchema !== undefined) { validateFieldsSchema(fieldsSchema); template.fieldsSchema = fieldsSchema; }
  if (signerRoles !== undefined) { validateSignerRoles(signerRoles); template.signerRoles = signerRoles; }
  if (periodicityDays !== undefined) template.periodicityDays = periodicityDays || null;
  if (instructionsText !== undefined) template.instructionsText = instructionsText || null;
  if (footerText !== undefined) template.footerText = footerText || null;
  if (active !== undefined) template.active = active;

  const meaningfulChange = fieldsSchema !== undefined || signerRoles !== undefined || scope !== undefined || targetType !== undefined || codeChanged;
  if (meaningfulChange) {
    template.version += 1;
    template.versionHistory = [
      ...template.versionHistory,
      { version: template.version, changedAt: new Date().toISOString(), changedBy: req.user.id, summary: changeSummary || 'Edición de la plantilla' },
    ];
  }

  await template.save();
  res.json(template);
});

// "No reutiliza el consecutivo de una plantilla eliminada" ya lo garantiza el contador atómico
// (ver hseqCodingService.js) — este delete es un borrado real, no un soft-delete; se bloquea si ya
// tiene registros creados con ella para no perder la referencia de su historial (ver HseqRecord.js,
// que de todas formas guarda su propio snapshot y seguiría siendo legible, pero borrar la plantilla
// debajo de registros activos sería confuso para quien la administra).
const remove = asyncHandler(async (req, res) => {
  assertAdmin(req);
  const template = await HseqTemplate.findByPk(req.params.id);
  if (!template) throw new ApiError(404, 'Plantilla no encontrada');
  const recordCount = await HseqRecord.count({ where: { templateId: template.id } });
  if (recordCount > 0) {
    throw new ApiError(400, `Esta plantilla tiene ${recordCount} registro(s) creado(s) y no se puede eliminar. Desactívala en vez de eliminarla.`);
  }
  await template.destroy();
  res.status(204).send();
});

module.exports = { list, codeEquivalence, get, create, update, remove };
