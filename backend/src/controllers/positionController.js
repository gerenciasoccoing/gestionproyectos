// Catálogo de Cargos (Fase 1e, ver Position.js): sin eliminar (mismo criterio que
// leaveTypeController.js) porque un cargo ya asignado a trabajadores no se puede borrar sin dejar
// huérfana esa asignación — solo se edita o desactiva (setStatus).
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { Position } = require('../models');

const ARL_RISK_CLASSES = ['I', 'II', 'III', 'IV', 'V'];

// Sin filtro por defecto: la pantalla de administración necesita ver las inactivas también (mismo
// criterio que leaveTypeController.list) — el organigrama y los selectores de asignación filtran
// del lado del cliente.
const list = asyncHandler(async (req, res) => {
  const positions = await Position.findAll({
    include: [{ model: Position, as: 'parent', attributes: ['id', 'name'] }],
    order: [['name', 'ASC']],
  });
  res.json(positions);
});

async function assertNoCycle(positionId, parentId) {
  if (!parentId) return;
  if (parentId === positionId) throw new ApiError(400, 'Un cargo no puede ser su propio superior jerárquico');
  let current = await Position.findByPk(parentId, { attributes: ['id', 'organizationalParentId'] });
  const seen = new Set([positionId]);
  while (current) {
    if (seen.has(current.id)) throw new ApiError(400, 'Esa jerarquía crearía un ciclo en el organigrama');
    seen.add(current.id);
    if (!current.organizationalParentId) break;
    current = await Position.findByPk(current.organizationalParentId, { attributes: ['id', 'organizationalParentId'] });
  }
}

function validateSalaryRange(min, max) {
  if (min !== undefined && min !== null && min !== '' && max !== undefined && max !== null && max !== '' && Number(min) > Number(max)) {
    throw new ApiError(400, 'El salario mínimo del rango no puede ser mayor al máximo');
  }
}

const create = asyncHandler(async (req, res) => {
  const { name, functions, profile, arlRiskClass, salaryRangeMin, salaryRangeMax, requiredExams, requiredCourses, requiredEpp, requiredDocuments, organizationalParentId } = req.body;
  if (!name || !name.trim()) throw new ApiError(400, 'name es obligatorio');
  if (arlRiskClass !== undefined && arlRiskClass !== null && arlRiskClass !== '' && !ARL_RISK_CLASSES.includes(arlRiskClass)) {
    throw new ApiError(400, `arlRiskClass debe ser una de: ${ARL_RISK_CLASSES.join(', ')}`);
  }
  validateSalaryRange(salaryRangeMin, salaryRangeMax);
  if (organizationalParentId) {
    const parent = await Position.findByPk(organizationalParentId);
    if (!parent) throw new ApiError(400, 'El cargo superior indicado no existe');
  }

  const position = await Position.create({
    name: name.trim(),
    functions: functions || null,
    profile: profile || null,
    arlRiskClass: arlRiskClass || null,
    salaryRangeMin: salaryRangeMin === '' || salaryRangeMin === undefined ? null : Number(salaryRangeMin),
    salaryRangeMax: salaryRangeMax === '' || salaryRangeMax === undefined ? null : Number(salaryRangeMax),
    requiredExams: Array.isArray(requiredExams) ? requiredExams : [],
    requiredCourses: Array.isArray(requiredCourses) ? requiredCourses : [],
    requiredEpp: Array.isArray(requiredEpp) ? requiredEpp : [],
    requiredDocuments: Array.isArray(requiredDocuments) ? requiredDocuments : [],
    organizationalParentId: organizationalParentId || null,
  });
  res.status(201).json(position);
});

const update = asyncHandler(async (req, res) => {
  const position = await Position.findByPk(req.params.id);
  if (!position) throw new ApiError(404, 'Cargo no encontrado');
  const { name, functions, profile, arlRiskClass, salaryRangeMin, salaryRangeMax, requiredExams, requiredCourses, requiredEpp, requiredDocuments, organizationalParentId } = req.body;
  if (name !== undefined) {
    if (!name.trim()) throw new ApiError(400, 'name no puede quedar vacío');
    position.name = name.trim();
  }
  if (functions !== undefined) position.functions = functions || null;
  if (profile !== undefined) position.profile = profile || null;
  if (arlRiskClass !== undefined) {
    if (arlRiskClass && !ARL_RISK_CLASSES.includes(arlRiskClass)) throw new ApiError(400, `arlRiskClass debe ser una de: ${ARL_RISK_CLASSES.join(', ')}`);
    position.arlRiskClass = arlRiskClass || null;
  }
  const nextMin = salaryRangeMin !== undefined ? (salaryRangeMin === '' ? null : Number(salaryRangeMin)) : position.salaryRangeMin;
  const nextMax = salaryRangeMax !== undefined ? (salaryRangeMax === '' ? null : Number(salaryRangeMax)) : position.salaryRangeMax;
  validateSalaryRange(nextMin, nextMax);
  if (salaryRangeMin !== undefined) position.salaryRangeMin = nextMin;
  if (salaryRangeMax !== undefined) position.salaryRangeMax = nextMax;
  if (requiredExams !== undefined) position.requiredExams = Array.isArray(requiredExams) ? requiredExams : [];
  if (requiredCourses !== undefined) position.requiredCourses = Array.isArray(requiredCourses) ? requiredCourses : [];
  if (requiredEpp !== undefined) position.requiredEpp = Array.isArray(requiredEpp) ? requiredEpp : [];
  if (requiredDocuments !== undefined) position.requiredDocuments = Array.isArray(requiredDocuments) ? requiredDocuments : [];
  if (organizationalParentId !== undefined) {
    const newParentId = organizationalParentId || null;
    if (newParentId) {
      const parent = await Position.findByPk(newParentId);
      if (!parent) throw new ApiError(400, 'El cargo superior indicado no existe');
      await assertNoCycle(position.id, newParentId);
    }
    position.organizationalParentId = newParentId;
  }
  await position.save();
  res.json(position);
});

const setStatus = asyncHandler(async (req, res) => {
  const position = await Position.findByPk(req.params.id);
  if (!position) throw new ApiError(404, 'Cargo no encontrado');
  const { active } = req.body;
  if (typeof active !== 'boolean') throw new ApiError(400, 'active debe ser true o false');
  position.active = active;
  await position.save();
  res.json(position);
});

module.exports = { list, create, update, setStatus };
