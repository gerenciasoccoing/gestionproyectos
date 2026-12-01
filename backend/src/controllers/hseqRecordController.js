// Registros HSEQ reales (ver HseqRecord.js) — un solo controlador para las tres vistas (menú
// principal, cada proyecto, ficha del trabajador): lo que cambia es solo el filtro aplicado en
// list(), nunca la lógica de creación/lectura (ver la especificación: "cero duplicación").
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { Op } = require('sequelize');
const { HseqTemplate, HseqRecord, HseqRecordSigner, EmployeeAssignment, Employee, Project, User } = require('../models');
const { saveGeneratedFile } = require('../middleware/upload');
const { generateHseqRecordPdf } = require('../services/pdfService');
const { getLetterheadForProject } = require('../services/letterheadService');
const { recomputeStatus, requestExternalSignature } = require('../services/hseqSignatureService');
const { computeAlerts } = require('../services/hseqAlertService');

// Nunca se exponen signatureTokenHash/verificationCode* en una respuesta a un usuario autenticado
// de la empresa: son estado interno del enlace público (ver hseqSignatureService.js), sin uso en
// esta pantalla y sin motivo para que ni siquiera un hash de ellos viaje al navegador.
const SIGNER_ATTRIBUTES = ['id', 'recordId', 'role', 'signerType', 'employeeId', 'userId', 'name', 'email', 'status', 'signedAt', 'signatureImagePath'];

// Resuelve los campos con systemSource (ver hseqFieldTypes.js#SYSTEM_SOURCES) al crear un
// registro — nunca se piden en el formulario de captura, se calculan acá y sobrescriben
// cualquier valor que el frontend llegara a mandar para esas keys. company viene de
// getLetterheadForProject (consorcio del proyecto si tiene uno, si no la empresa principal), el
// mismo criterio que usa el PDF para el membrete.
const SYSTEM_FIELD_GETTERS = {
  'company.name': (ctx) => ctx.company?.companyName,
  'company.nit': (ctx) => ctx.company?.nit,
  'project.name': (ctx) => ctx.project?.name,
  'project.contractNumber': (ctx) => ctx.project?.contractNumber,
  'project.client': (ctx) => ctx.project?.client,
  'employee.name': (ctx) => ctx.employee?.name,
  'employee.documentNumber': (ctx) => ctx.employee?.documentNumber,
  'employee.position': (ctx) => ctx.employee?.position,
  'employee.epsName': (ctx) => ctx.employee?.epsName,
  'employee.pensionFundName': (ctx) => ctx.employee?.pensionFundName,
  'employee.arlName': (ctx) => ctx.employee?.arlName,
  'employee.phone': (ctx) => ctx.employee?.phone,
  'employee.emergencyContactPhone': (ctx) => ctx.employee?.emergencyContactPhone,
  'employee.emergencyContactRelationship': (ctx) => ctx.employee?.emergencyContactRelationship,
};

function resolveSystemFields(fieldsSchema, ctx) {
  const resolved = {};
  fieldsSchema.forEach((field) => {
    if (!field.systemSource) return;
    const getter = SYSTEM_FIELD_GETTERS[field.systemSource];
    const value = getter ? getter(ctx) : undefined;
    if (value !== undefined && value !== null) resolved[field.key] = value;
  });
  return resolved;
}

// Reusado por list() y alerts() — ambos necesitan la plantilla (periodicityDays para las alertas
// de vencimiento, nombre para mostrar), el trabajador/proyecto para el rótulo, y los firmantes
// (status para saber qué falta firmar).
const RECORD_INCLUDES = [
  { model: HseqTemplate, attributes: ['id', 'code', 'name', 'scope', 'targetType', 'periodicityDays'] },
  { model: Employee, attributes: ['id', 'name', 'documentNumber'] },
  { model: Project, attributes: ['id', 'name', 'contractNumber'] },
  { model: HseqRecordSigner, as: 'signers', attributes: SIGNER_ATTRIBUTES },
];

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

  const records = await HseqRecord.findAll({ where, include: RECORD_INCLUDES, order: [['createdAt', 'DESC']] });
  res.json(records);
});

// Alertas de vencimiento y de firma pendiente (fase d, ver hseqAlertService.js) — a diferencia de
// list(), la vista global NO se restringe a scope='empresa': quien mira las alertas quiere ver
// TODO lo que necesita atención en la empresa, no solo lo de nivel empresa (eso es solo un filtro
// de conveniencia para la lista de registros, no tiene sentido para una vista de "qué falta").
// Dentro de un proyecto sí se mantiene acotado a ese contrato + su personal, igual que list().
const alerts = asyncHandler(async (req, res) => {
  const where = {};
  if (req.params.projectId) {
    const activeEmployeeIds = (await EmployeeAssignment.findAll({
      where: { projectId: req.params.projectId, status: 'activo' }, attributes: ['employeeId'],
    })).map((a) => a.employeeId);
    where[Op.or] = [
      { scope: 'contrato', projectId: req.params.projectId },
      { scope: 'empresa', employeeId: activeEmployeeIds.length ? activeEmployeeIds : null },
    ];
  }
  const records = await HseqRecord.findAll({ where, include: RECORD_INCLUDES });
  res.json(computeAlerts(records));
});

// Para el selector de "quién firma" de un rol 'platformUser' al crear un registro — igual criterio
// que userController.list pero sin exigir permiso 'admin' (nombre/correo solamente, nada de roles
// ni proyectos): cualquiera con permiso para crear un registro HSEQ necesita poder elegir entre
// los usuarios de la empresa, no solo un Administrador.
const listUsersBrief = asyncHandler(async (req, res) => {
  const users = await User.findAll({ where: { active: true }, attributes: ['id', 'name', 'email'], order: [['name', 'ASC']] });
  res.json(users);
});

const get = asyncHandler(async (req, res) => {
  const record = await HseqRecord.findByPk(req.params.id, {
    include: [
      { model: HseqTemplate },
      { model: Employee, attributes: ['id', 'name', 'documentNumber', 'position'] },
      { model: Project, attributes: ['id', 'name', 'contractNumber'] },
      { model: HseqRecordSigner, as: 'signers', attributes: SIGNER_ATTRIBUTES },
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

  const [company, project, employee] = await Promise.all([
    projectId ? getLetterheadForProject(projectId) : null,
    projectId ? Project.findByPk(projectId) : null,
    employeeId ? Employee.findByPk(employeeId) : null,
  ]);
  const systemData = resolveSystemFields(template.fieldsSchema, { company, project, employee });

  const record = await HseqRecord.create({
    templateId: template.id,
    templateVersion: template.version,
    fieldsSchemaSnapshot: template.fieldsSchema,
    code: template.code,
    scope,
    projectId,
    employeeId: employeeId || null,
    data: { ...(data || {}), ...systemData },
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

  const full = await HseqRecord.findByPk(record.id, { include: [{ model: HseqRecordSigner, as: 'signers', attributes: SIGNER_ATTRIBUTES }] });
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

// Firma DENTRO de la plataforma (ver la especificación: "Los firmantes que son usuarios de la
// plataforma firman dentro de ella") — mismo mecanismo (canvas + nombre) que
// voucherSignatureService.js#signInApp. Solo el usuario ya asignado a ese rol (o un Administrador)
// puede firmarlo; un firmante 'trabajador'/'externo' firma por enlace (ver requestSignature abajo y
// hseqSignatureService.js), nunca por acá.
const sign = asyncHandler(async (req, res) => {
  const record = await HseqRecord.findByPk(req.params.id);
  if (!record) throw new ApiError(404, 'Registro no encontrado');
  const signer = await HseqRecordSigner.findOne({ where: { id: req.params.signerId, recordId: record.id } });
  if (!signer) throw new ApiError(404, 'Firmante no encontrado');
  if (signer.status === 'firmado') throw new ApiError(400, 'Este firmante ya firmó.');
  if (signer.signerType !== 'plataforma') {
    throw new ApiError(400, 'Este firmante firma por enlace — usa "Enviar enlace de firma" en vez de este botón.');
  }
  if (!req.user.isAdmin && signer.userId !== req.user.id) {
    throw new ApiError(403, 'Solo la persona asignada a este rol puede firmarlo.');
  }
  const { signatureDataUrl, signerName } = req.body;
  if (!signatureDataUrl || !String(signerName || '').trim()) {
    throw new ApiError(400, 'signatureDataUrl y signerName son obligatorios');
  }
  const base64 = signatureDataUrl.split(',')[1] || signatureDataUrl;
  const buffer = Buffer.from(base64, 'base64');
  signer.signatureImagePath = saveGeneratedFile(record.companyId, 'hseq-signatures', `${record.id}-${signer.role}-${Date.now()}.png`, buffer);
  signer.name = String(signerName).trim();
  signer.status = 'firmado';
  signer.signedAt = new Date();
  await signer.save();
  await recomputeStatus(record);
  res.json(signer);
});

// Genera/reenvía el enlace de firma (con código de verificación) de un firmante 'trabajador' o
// 'externo' (fase (c), ver hseqSignatureService.js) — acción autenticada (quien la pide ya tiene
// permiso de edición sobre HSEQ), a diferencia de las que siguen (getSignable/sendCode/verifyCode/
// signExternal en hseqSignatureController.js), que atiende quien recibe el enlace, sin sesión.
const requestSignature = asyncHandler(async (req, res) => {
  const result = await requestExternalSignature({ recordId: req.params.id, signerId: req.params.signerId, email: req.body.email });
  res.json(result);
});

// PDF en vivo de un registro ya creado — mismo renderizador que el formato en blanco (ver
// pdfService.js#generateHseqRecordPdf), ahora con record.data y las firmas ya registradas.
const pdf = asyncHandler(async (req, res) => {
  const record = await HseqRecord.findByPk(req.params.id, {
    include: [
      { model: HseqTemplate },
      { model: Employee, attributes: ['id', 'name', 'documentNumber', 'position'] },
      { model: Project, attributes: ['id', 'name', 'contractNumber'] },
      { model: HseqRecordSigner, as: 'signers', attributes: SIGNER_ATTRIBUTES },
    ],
  });
  if (!record) throw new ApiError(404, 'Registro no encontrado');
  const company = await getLetterheadForProject(record.projectId);
  const doc = generateHseqRecordPdf({
    template: record.HseqTemplate, record, company, project: record.Project, employee: record.Employee, signers: record.signers,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${record.code}.pdf"`);
  doc.pipe(res);
});

// Lista de personal de ingreso (FT-E-07, ver la especificación 2.3.1 y pdfService.js#
// drawPersonnelRosterTable) — se genera en vivo a partir del personal con EmployeeAssignment
// ACTIVA a este proyecto, nunca se crea un HseqRecord para ella (no hay nada que diligenciar:
// "HSEQ solo lo revisa y lo exporta"). Solo tiene sentido por proyecto, de ahí que viva únicamente
// en la ruta anidada (ver hseqRecordRoutes.js), nunca en la global.
const personnelRosterPdf = asyncHandler(async (req, res) => {
  const { projectId } = req.params;
  const template = await HseqTemplate.findOne({ where: { legacyCode: 'FT-E-07' } });
  if (!template) throw new ApiError(404, 'No existe la plantilla "Lista de personal de ingreso" — crea una plantilla con código anterior FT-E-07.');

  const activeAssignments = await EmployeeAssignment.findAll({ where: { projectId, status: 'activo' }, attributes: ['employeeId'] });
  const employees = await Employee.findAll({ where: { id: activeAssignments.map((a) => a.employeeId) } });
  const rosterRows = employees.map((e, i) => ({
    item: i + 1, nombre: e.name, cargo: e.position, cedula: e.documentNumber,
    arl: e.arlName, eps: e.epsName, afp: e.pensionFundName,
    telefono: e.emergencyContactPhone, parentesco: e.emergencyContactRelationship,
  }));

  const project = await Project.findByPk(projectId);
  const company = await getLetterheadForProject(projectId);
  const doc = generateHseqRecordPdf({ template, record: null, company, project, employee: null, signers: [], rosterRows });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${template.code}.pdf"`);
  doc.pipe(res);
});

module.exports = { list, alerts, get, create, update, remove, sign, requestSignature, pdf, personnelRosterPdf, listUsersBrief };
