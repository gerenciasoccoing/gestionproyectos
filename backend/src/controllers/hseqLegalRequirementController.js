// Matriz de requisitos legales del SG-SST (fase d, ver HseqLegalRequirement.js) — CRUD simple a
// nivel de empresa, mismo criterio de permisos que los registros HSEQ (hseq:view/create/edit/
// delete): a diferencia de las plantillas, esto es un dato de cumplimiento del día a día, no
// configuración del sistema, así que no se exige Administrador.
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { HseqLegalRequirement, HseqTemplate } = require('../models');

const APPLICABILITY_VALUES = ['aplica', 'no_aplica'];
const COMPLIANCE_VALUES = ['cumple', 'no_cumple', 'parcial'];

const list = asyncHandler(async (req, res) => {
  const where = {};
  if (req.query.category) where.category = req.query.category;
  if (req.query.complianceStatus) where.complianceStatus = req.query.complianceStatus;
  const items = await HseqLegalRequirement.findAll({
    where,
    include: [{ model: HseqTemplate, as: 'evidenceTemplate', attributes: ['id', 'code', 'name'] }],
    order: [['category', 'ASC'], ['regulation', 'ASC']],
  });
  res.json(items);
});

const get = asyncHandler(async (req, res) => {
  const item = await HseqLegalRequirement.findByPk(req.params.id, {
    include: [{ model: HseqTemplate, as: 'evidenceTemplate', attributes: ['id', 'code', 'name'] }],
  });
  if (!item) throw new ApiError(404, 'Requisito no encontrado');
  res.json(item);
});

function assertValid(body) {
  const { category, regulation, description, applicability, complianceStatus } = body;
  if (!category) throw new ApiError(400, 'category es obligatoria');
  if (!regulation) throw new ApiError(400, 'regulation es obligatoria');
  if (!description) throw new ApiError(400, 'description es obligatoria');
  if (applicability !== undefined && !APPLICABILITY_VALUES.includes(applicability)) {
    throw new ApiError(400, `applicability debe ser uno de: ${APPLICABILITY_VALUES.join(', ')}`);
  }
  if (complianceStatus !== undefined && !COMPLIANCE_VALUES.includes(complianceStatus)) {
    throw new ApiError(400, `complianceStatus debe ser uno de: ${COMPLIANCE_VALUES.join(', ')}`);
  }
}

const create = asyncHandler(async (req, res) => {
  assertValid(req.body);
  const {
    category, regulation, article, description, applicability, complianceStatus,
    evidenceTemplateId, evidenceNotes, responsible, lastReviewedAt,
  } = req.body;
  const item = await HseqLegalRequirement.create({
    category, regulation, article: article || null, description,
    applicability: applicability || 'aplica', complianceStatus: complianceStatus || 'no_cumple',
    evidenceTemplateId: evidenceTemplateId || null, evidenceNotes: evidenceNotes || null,
    responsible: responsible || null, lastReviewedAt: lastReviewedAt || null,
  });
  res.status(201).json(item);
});

const update = asyncHandler(async (req, res) => {
  const item = await HseqLegalRequirement.findByPk(req.params.id);
  if (!item) throw new ApiError(404, 'Requisito no encontrado');
  assertValid({ ...item.toJSON(), ...req.body });

  const fields = [
    'category', 'regulation', 'article', 'description', 'applicability', 'complianceStatus',
    'evidenceTemplateId', 'evidenceNotes', 'responsible', 'lastReviewedAt',
  ];
  fields.forEach((f) => { if (req.body[f] !== undefined) item[f] = req.body[f] || null; });
  await item.save();
  res.json(item);
});

const remove = asyncHandler(async (req, res) => {
  const item = await HseqLegalRequirement.findByPk(req.params.id);
  if (!item) throw new ApiError(404, 'Requisito no encontrado');
  await item.destroy();
  res.status(204).send();
});

module.exports = { list, get, create, update, remove };
