// Registros HSEQ reales (ver HseqRecord.js) — un solo controlador para las tres vistas (menú
// principal, cada proyecto, ficha del trabajador): lo que cambia es solo el filtro aplicado en
// list(), nunca la lógica de creación/lectura (ver la especificación: "cero duplicación").
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { Op } = require('sequelize');
const { HseqTemplate, HseqRecord, HseqRecordSigner, Employee, Project } = require('../models');

async function recomputeStatus(record) {
  const pending = await HseqRecordSigner.count({ where: { recordId: record.id, status: 'pendiente' } });
  record.status = pending === 0 ? 'completado' : 'borrador';
  await record.save();
}

// "Las tres vistas usan la misma implementación y los mismos datos" + "Los registros del
// trabajador a nivel empresa... aparecen automáticamente en cada contrato al que esté asignado" —
// ver la especificación. where.employeeId/where.projectId se combinan con OR cuando ambos vienen
// (ficha del trabajador DENTRO de un proyecto: quiere ver lo de ese trabajador en CUALQUIER ámbito,
// no solo lo de ese proyecto), pero si solo viene projectId (vista del proyecto, sin filtrar por
// trabajador) se incluyen también los registros de empresa de los trabajadores asignados a él.
const list = asyncHandler(async (req, res) => {
  const { templateId, status, employeeId } = req.query;
  const where = {};
  if (templateId) where.templateId = templateId;
  if (status) where.status = status;

  if (req.params.projectId && employeeId) {
    // Ficha del trabajador vista desde dentro de un proyecto: todo lo de ese trabajador (empresa +
    // cualquier contrato), no solo lo de este proyecto — mismo criterio que la pestaña HSEQ de la
    // ficha (ver la especificación: "una pestaña 'HSEQ'... que muestre todos sus registros, de los
    // dos niveles").
    where.employeeId = employeeId;
  } else if (req.params.projectId) {
    // Vista HSEQ del proyecto, sin trabajador específico: registros de este contrato, MÁS los de
    // empresa de cualquier trabajador con una EmployeeAssignment activa a él.
    const { EmployeeAssignment } = require('../models');
    const activeEmployeeIds = (await EmployeeAssignment.findAll({
      where: { projectId: req.params.projectId, status: 'activo' }, attributes: ['employeeId'],
    })).map((a) => a.employeeId);
    where[Op.or] = [
      { scope: 'contrato', projectId: req.params.projectId },
      { scope: 'empresa', employeeId: activeEmployeeIds.length ? activeEmployeeIds : null },
    ];
  } else if (employeeId) {
    // Ficha del trabajador desde el menú principal: todos sus registros, de los dos niveles.
    where.employeeId = employeeId;
  } else {
    // Menú principal, HSEQ general: solo los de nivel empresa (los de contrato se ven dentro de
    // cada proyecto, ver arriba) — documentos del sistema y registros de trabajadores sin filtrar
    // por ninguno en particular.
    where.scope = 'empresa';
  }

  const records = await HseqRecord.findAll({
    where,
    include: [
      { model: HseqTemplate, attributes: ['id', 'code', 'name', 'scope', 'targetType'] },
      { model: Employee, attributes: ['id', 'name', 'documentNumber'] },
      { model: Project, attributes: ['id', 'name', 'contractNumber'] },
      { model: HseqRecordSigner, as: 'signers' },
    ],
    order: [['createdAt', 'DESC']],
  });
  res.json(records);
});

const get = asyncHandler(async (req, res) => {
  const record = await HseqRecord.findByPk(req.params.id, {
    include: [
      { model: HseqTemplate },
      { model: Employee, attributes: ['id', 'name', 'documentNumber', 'position'] },
      { model: Project, attributes: ['id', 'name', 'contractNumber'] },
      { model: HseqRecordSigner, as: 'signers' },
    ],
  });
  if (!record) throw new ApiError(404, 'Registro no encontrado');
  res.json(record);
});

const create = asyncHandler(async (req, res) => {
  const { templateId, employeeId, data, signers } = req.body;
  const template = await HseqTemplate.findByPk(templateId);
  if (!template) throw new ApiError(404, 'Plantilla no encontrada');
  if (!template.active) throw new ApiError(400, 'Esta plantilla está desactivada.');

  // El ámbito lo determina la plantilla cuando es fijo; solo cuando es 'ambos' lo elige quien crea
  // el registro (ver HseqTemplate.scope) — igual criterio que no dejar "elegir" lo que ya está
  // determinado, mismo patrón que employeeController.create con la ruta anidada de proyecto.
  let scope;
  if (template.scope === 'ambos') {
    scope = req.params.projectId ? 'contrato' : (req.body.scope || 'empresa');
    if (!['empresa', 'contrato'].includes(scope)) throw new ApiError(400, "scope debe ser 'empresa' o 'contrato'");
  } else {
    scope = template.scope;
  }
  const projectId = scope === 'contrato' ? (req.params.projectId || req.body.projectId) : null;
  if (scope === 'contrato' && !projectId) throw new ApiError(400, 'projectId es obligatorio para un registro de contrato');
  if (projectId && req.params.projectId && !req.user.isAdmin && !req.user.projectIds.includes(req.params.projectId)) {
    throw new ApiError(403, 'No tiene acceso a este proyecto');
  }

  if (template.targetType === 'trabajador' && !employeeId) {
    throw new ApiError(400, 'employeeId es obligatorio para una plantilla "por trabajador"');
  }
  if (template.targetType !== 'trabajador' && employeeId) {
    throw new ApiError(400, 'Esta plantilla no es "por trabajador": no debe indicarse employeeId');
  }

  if (template.signerRoles.length && (!Array.isArray(signers) || signers.length !== template.signerRoles.length)) {
    throw new ApiError(400, `Debe indicar un firmante para cada rol de la plantilla: ${template.signerRoles.map((s) => s.role).join(', ')}`);
  }
  template.signerRoles.forEach((roleDef) => {
    const match = (signers || []).find((s) => s.role === roleDef.role);
    if (!match) throw new ApiError(400, `Falta el firmante para el rol "${roleDef.role}"`);
    if (roleDef.platformUser && !match.userId) throw new ApiError(400, `El rol "${roleDef.role}" firma dentro de la plataforma: userId es obligatorio`);
    if (!roleDef.platformUser && !match.employeeId && !match.name) {
      throw new ApiError(400, `El rol "${roleDef.role}" necesita employeeId (trabajador) o name (firmante externo)`);
    }
  });

  const record = await HseqRecord.create({
    templateId: template.id,
    templateVersion: template.version,
    fieldsSchemaSnapshot: template.fieldsSchema,
    code: template.code,
    scope,
    projectId,
    employeeId: employeeId || null,
    data: data || {},
    createdBy: req.user.id,
  });

  if (template.signerRoles.length) {
    await HseqRecordSigner.bulkCreate(template.signerRoles.map((roleDef) => {
      const match = signers.find((s) => s.role === roleDef.role);
      return {
        recordId: record.id,
        role: roleDef.role,
        signerType: roleDef.platformUser ? 'plataforma' : (match.employeeId ? 'trabajador' : 'externo'),
        employeeId: match.employeeId || null,
        userId: match.userId || null,
        name: match.name || null,
      };
    }));
  }

  const full = await HseqRecord.findByPk(record.id, { include: [{ model: HseqRecordSigner, as: 'signers' }] });
  res.status(201).json(full);
});

const update = asyncHandler(async (req, res) => {
  const record = await HseqRecord.findByPk(req.params.id);
  if (!record) throw new ApiError(404, 'Registro no encontrado');
  if (record.status === 'completado') throw new ApiError(400, 'Este registro ya está completo (todos los firmantes firmaron) y no se puede editar.');
  if (req.body.data !== undefined) record.data = req.body.data;
  await record.save();
  res.json(record);
});

const remove = asyncHandler(async (req, res) => {
  const record = await HseqRecord.findByPk(req.params.id);
  if (!record) throw new ApiError(404, 'Registro no encontrado');
  await HseqRecordSigner.destroy({ where: { recordId: record.id } });
  await record.destroy();
  res.status(204).send();
});

// Marca a un firmante como firmado — la mecánica REAL de firma (dentro de la plataforma o por link
// con código de verificación) es de la fase (c), todavía no implementada; esto solo deja el estado
// consistente para poder probar el motor de principio a fin mientras tanto.
const markSigned = asyncHandler(async (req, res) => {
  const signer = await HseqRecordSigner.findOne({ where: { id: req.params.signerId, recordId: req.params.id } });
  if (!signer) throw new ApiError(404, 'Firmante no encontrado');
  if (signer.status === 'firmado') throw new ApiError(400, 'Este firmante ya firmó.');
  signer.status = 'firmado';
  signer.signedAt = new Date();
  await signer.save();
  const record = await HseqRecord.findByPk(req.params.id);
  await recomputeStatus(record);
  res.json(signer);
});

module.exports = { list, get, create, update, remove, markSigned };
