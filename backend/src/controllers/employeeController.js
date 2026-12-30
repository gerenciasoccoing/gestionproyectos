const { Op } = require('sequelize');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { sequelize, Employee, SocialSecurityDocument, PaymentReceipt, Severance, EmployeeContractDocument, EmployeeAssignment, Project, Position, EmployeeCertification } = require('../models');
const { relativePath } = require('../middleware/upload');
const { days360, getEffectiveLaborParameters, computeAuxTransporte } = require('../services/laborCalculations');
const { loadScopedEmployee } = require('../utils/employeeProjectAccess');

// Estos controladores atienden DOS montajes de ruta: el anidado en proyecto
// (/projects/:projectId/employees, ver employeeRoutes.js — comportamiento sin cambios) y el global
// (/employees, ver globalEmployeeRoutes.js), usado por Personal del menú principal, donde se ve
// TODO el personal de la empresa (administrativo + de proyecto) con filtros propios. Es la MISMA
// tabla/lógica de negocio en los dos casos (cero duplicación, ver la especificación del cliente):
// cuando la ruta trae :projectId se usa como filtro estricto (igual que antes); cuando no, se opera
// sobre toda la empresa. Mismo patrón ya usado en expenseController.js para Gastos.

// Valor del contrato proporcional al rango de días (entryDate -> contractEndDate), con la MISMA
// convención de días (año comercial de 360, ver laborCalculations.js#days360) que ya usan
// liquidación y nómina — a propósito no es un valor que se guarda: siempre se puede recalcular a
// partir de salaryValue/entryDate/contractEndDate, así que mostrarlo en vivo en el formulario es
// suficiente y evita que quede desactualizado si esos campos cambian después.
const previewContractValue = asyncHandler(async (req, res) => {
  const { salaryValue, entryDate, contractEndDate } = req.body;
  if (salaryValue === undefined || !entryDate || !contractEndDate) {
    throw new ApiError(400, 'salaryValue, entryDate y contractEndDate son obligatorios');
  }
  if (new Date(contractEndDate) < new Date(entryDate)) {
    throw new ApiError(400, 'La fecha de terminación no puede ser anterior a la de inicio');
  }
  const days = days360(entryDate, contractEndDate);
  const dailySalary = Number(salaryValue) / 30;
  const total = dailySalary * days;

  const params = await getEffectiveLaborParameters(entryDate);
  const { applies: auxTransporteApplies, amount: auxTransporteMonthly } = computeAuxTransporte(salaryValue, params);
  const auxTransporteTotal = auxTransporteApplies ? (auxTransporteMonthly / 30) * days : 0;

  res.json({ days, dailySalary, total, auxTransporteApplies, auxTransporteMonthly, auxTransporteTotal, grandTotal: total + auxTransporteTotal });
});

const list = asyncHandler(async (req, res) => {
  const { status, vinculacion, contractType } = req.query; // ?status=retirado para ver histórico
  const where = {};
  if (req.params.projectId) {
    // "Desde cada proyecto: listar solo el personal asignado a ese contrato" (ver la
    // especificación) — ya NO es solo quien tiene este proyecto como projectId principal, sino
    // cualquiera con una EmployeeAssignment ACTIVA a este contrato (un administrativo asignado acá
    // también aparece, sin perder su condición de administrativo — Employee.projectId le sigue
    // quedando null). El script de migración ya creó la asignación correspondiente para todo el
    // personal que antes solo tenía projectId seteado, así que esta consulta cubre ambos casos.
    const activeAssignments = await EmployeeAssignment.findAll({
      where: { projectId: req.params.projectId, status: 'activo' }, attributes: ['employeeId'],
    });
    where.id = activeAssignments.map((a) => a.employeeId);
  } else if (vinculacion === 'administrativo') {
    where.projectId = null;
  } else if (req.query.projectId) {
    // 'none' no aplica acá (ya lo cubre vinculacion=administrativo); un projectId real filtra a
    // ese proyecto específico dentro de la vista general.
    where.projectId = req.query.projectId;
  } else if (vinculacion === 'proyecto') {
    where.projectId = { [Op.ne]: null };
  }
  if (status) where.status = status;
  if (contractType) where.contractType = contractType;
  const employees = await Employee.findAll({
    where,
    include: [
      { model: SocialSecurityDocument, as: 'socialSecurityDocuments' },
      { model: PaymentReceipt, as: 'paymentReceipts' },
      { model: Severance, as: 'severance' },
      // Solo lo necesario para mostrar el estado de firma en la lista (ver PersonnelListPage.jsx):
      // el más reciente por sequenceNumber es "el documento vigente" de firma, mismo criterio que
      // ya usa la ficha del trabajador para el otrosí.
      { model: EmployeeContractDocument, as: 'contractDocuments', attributes: ['id', 'kind', 'sequenceNumber', 'signatureStatus'] },
      { model: Project, attributes: ['id', 'name'] },
      {
        model: EmployeeAssignment, as: 'assignments',
        include: [{ model: Project, attributes: ['id', 'name', 'contractNumber'] }],
      },
    ],
    order: [['entryDate', 'DESC']],
  });
  res.json(employees.map((e) => maskSensitiveFields(e.toJSON(), req)));
});

const get = asyncHandler(async (req, res) => {
  const employee = await loadScopedEmployee({ Employee, EmployeeAssignment }, req, {
    include: [
      { model: SocialSecurityDocument, as: 'socialSecurityDocuments' },
      { model: PaymentReceipt, as: 'paymentReceipts' },
      { model: Severance, as: 'severance' },
      { model: Project, attributes: ['id', 'name'] },
      // Para la ficha: mostrar los requisitos (exámenes/cursos/EPP/documentos) que el cargo del
      // catálogo exige, heredados hacia este trabajador (ver Position.js, Fase 1e).
      { model: Position, as: 'positionCatalog' },
      {
        model: EmployeeAssignment, as: 'assignments',
        include: [{ model: Project, attributes: ['id', 'name', 'contractNumber'] }],
        separate: true, order: [['startDate', 'DESC']],
      },
    ],
  });
  if (!employee) throw new ApiError(404, 'Empleado no encontrado');
  const result = maskSensitiveFields(employee.toJSON(), req);
  // Checklist de requisitos del cargo vs. lo que ya se tiene (Fase 1e, "heredados en la
  // asignación"): compara contra las certificaciones cargadas (EmployeeCertification.name, por
  // coincidencia de texto — no hay catálogo propio de exámenes/cursos, ver Position.js) y contra
  // los documentos base ya existentes en la ficha (cédula/EPS/ARL).
  if (employee.positionCatalog) {
    const certifications = await EmployeeCertification.findAll({ where: { employeeId: employee.id }, attributes: ['name'] });
    const certNames = certifications.map((c) => c.name.toLowerCase());
    const hasCert = (required) => certNames.some((n) => n.includes(required.toLowerCase()) || required.toLowerCase().includes(n));
    result.positionRequirementsChecklist = {
      exams: (employee.positionCatalog.requiredExams || []).map((name) => ({ name, met: hasCert(name) })),
      courses: (employee.positionCatalog.requiredCourses || []).map((name) => ({ name, met: hasCert(name) })),
      epp: (employee.positionCatalog.requiredEpp || []).map((name) => ({ name, met: null })), // la entrega de EPP la lleva HSEQ, no acá — ver Fase 1f/HSEQ
      documents: (employee.positionCatalog.requiredDocuments || []).map((name) => ({ name, met: hasCert(name) })),
    };
  }
  res.json(result);
});

// Campos opcionales, capturados para poder generar las minutas de contrato (ver
// contractTemplates.js) — ninguno es obligatorio para crear/editar un trabajador; solo se exigen
// al momento de generar un contrato según el tipo elegido (employeeContractController.js).
const OPTIONAL_FIELDS = [
  'documentNumber', 'address', 'city', 'phone', 'email', 'contractObject', 'contractEndDate', 'nationality',
  'epsName', 'pensionFundName', 'arlName', 'subcontractorLegalName', 'subcontractorNit', 'subcontractorLegalRep',
  'emergencyContactPhone', 'emergencyContactRelationship',
  // --- Expediente 360° (Fase 1) ---
  'emergencyContactName', 'positionId', 'birthDate', 'gender', 'maritalStatus', 'educationLevel',
  'beneficiaries', 'bankName', 'bankAccountNumber', 'clothingSize', 'shoeSize', 'education', 'experience',
];
// ENUMs de Postgres: un '' del formulario no es un valor válido, hay que normalizarlo a null.
const ENUM_FIELDS = ['documentType', 'contractType', 'bankAccountType'];

// Campos sensibles (salario, salud, cuenta bancaria — ver Fase 0, "acceso restringido") ocultos a
// quien no tenga el permiso 'personal_sensible:view' (ver config/permissions.js). Por defecto solo
// Administrador y Gerente de Proyecto lo tienen; cualquier otro rol se habilita desde
// Administración > Roles, sin tocar código. No se bloquea el endpoint entero (igual criterio que
// hasAnyRole en authorize.js): el resto de la ficha se sigue viendo con normalidad.
const SENSITIVE_FIELDS = [
  'salaryValue', 'epsName', 'pensionFundName', 'arlName',
  'bankName', 'bankAccountType', 'bankAccountNumber', 'documentNumber',
];

function maskSensitiveFields(employeeJson, req) {
  if (req.user?.isAdmin || req.user?.permissions?.has('personal_sensible:view')) return employeeJson;
  const masked = { ...employeeJson };
  SENSITIVE_FIELDS.forEach((f) => { masked[f] = null; });
  masked.sensitiveFieldsHidden = true;
  return masked;
}

function applyOptionalFields(employee, body) {
  OPTIONAL_FIELDS.forEach((f) => { if (body[f] !== undefined) employee[f] = body[f] === '' ? null : body[f]; });
  ENUM_FIELDS.forEach((f) => { if (body[f] !== undefined) employee[f] = body[f] === '' ? null : body[f]; });
}

// "único por número de cédula dentro de cada empresa; bloquea duplicados" (ver la especificación)
// — chequeo explícito para un mensaje claro; el índice único parcial de Employee.js (WHERE
// documentNumber IS NOT NULL) es el respaldo real contra una carrera entre dos peticiones
// simultáneas (ver el catch de SequelizeUniqueConstraintError en create/update de abajo).
async function assertDocumentNumberAvailable(documentNumber, excludeId) {
  if (!documentNumber) return;
  const where = { documentNumber };
  if (excludeId) where.id = { [Op.ne]: excludeId };
  const existing = await Employee.findOne({ where });
  if (existing) throw new ApiError(409, `Ya existe un trabajador con el número de documento ${documentNumber} (${existing.name}).`);
}

const create = asyncHandler(async (req, res) => {
  const { name, position, entryDate, dedicationHours, salaryValue } = req.body;
  if (!name || !position || !entryDate || salaryValue === undefined) {
    throw new ApiError(400, 'name, position, entryDate y salaryValue son obligatorios');
  }
  if (Number(salaryValue) < 0) throw new ApiError(400, 'El salario no puede ser negativo');

  // Ruta anidada: siempre "de proyecto" (projectId viene de la URL, comportamiento sin cambios).
  // Ruta global: el body elige — administrativo (sin proyecto) o de proyecto (con projectId), ver
  // el selector "Vinculación" en PersonnelListPage.jsx.
  const projectId = req.params.projectId || req.body.projectId || null;
  if (projectId && !req.user.isAdmin && !req.user.projectIds.includes(projectId)) {
    throw new ApiError(403, 'No tiene acceso a este proyecto');
  }

  if (req.body.documentNumber) await assertDocumentNumberAvailable(req.body.documentNumber);

  const employee = Employee.build({
    projectId,
    name,
    position,
    entryDate,
    dedicationHours: dedicationHours === '' || dedicationHours === undefined ? null : dedicationHours,
    salaryValue,
    contractFilePath: relativePath(req.file),
  });
  applyOptionalFields(employee, req.body);
  try {
    // Si se crea con un contrato/proyecto (projectId, sea por ruta anidada o elegido en el body),
    // esa primera asignación también queda registrada en EmployeeAssignment — si no, la lista de
    // personal DEL PROYECTO (ver list()) no lo vería hasta que alguien lo "asignara" aparte.
    await sequelize.transaction(async (transaction) => {
      await employee.save({ transaction });
      if (projectId) {
        await EmployeeAssignment.create({
          employeeId: employee.id,
          projectId,
          startDate: entryDate,
          position,
          status: 'activo',
        }, { transaction });
      }
    });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      throw new ApiError(409, `Ya existe un trabajador con el número de documento ${req.body.documentNumber}.`);
    }
    throw err;
  }
  res.status(201).json(employee);
});

const update = asyncHandler(async (req, res) => {
  const employee = await loadScopedEmployee({ Employee, EmployeeAssignment }, req);
  if (!employee) throw new ApiError(404, 'Empleado no encontrado');
  const { name, position, entryDate, dedicationHours, salaryValue } = req.body;
  if (name !== undefined) employee.name = name;
  if (position !== undefined) employee.position = position;
  if (entryDate !== undefined) employee.entryDate = entryDate;
  if (dedicationHours !== undefined) employee.dedicationHours = dedicationHours === '' ? null : dedicationHours;
  if (salaryValue !== undefined) {
    if (Number(salaryValue) < 0) throw new ApiError(400, 'El salario no puede ser negativo');
    employee.salaryValue = salaryValue;
  }
  // La vinculación (administrativo/de proyecto) solo es editable desde la vista general: en la
  // ruta anidada el proyecto queda fijo por la URL, igual que en expenseController.js.
  let previousProjectId;
  let projectChanged = false;
  if (!req.params.projectId && req.body.projectId !== undefined) {
    const newProjectId = req.body.projectId || null;
    if (newProjectId && !req.user.isAdmin && !req.user.projectIds.includes(newProjectId)) {
      throw new ApiError(403, 'No tiene acceso a este proyecto');
    }
    if (newProjectId !== employee.projectId) {
      previousProjectId = employee.projectId;
      projectChanged = true;
      employee.projectId = newProjectId;
    }
  }
  if (req.body.documentNumber !== undefined && req.body.documentNumber !== employee.documentNumber) {
    await assertDocumentNumberAvailable(req.body.documentNumber, employee.id);
  }
  applyOptionalFields(employee, req.body);
  // dataProcessingAuthorizedAt lo pone el servidor, nunca el valor que mande el cliente (Ley 1581
  // de 2012: la fecha de autorización debe ser la real del momento en que se marcó, no un dato
  // editable desde el formulario). Solo se sella al pasar de no-autorizado a autorizado; si ya
  // estaba autorizado y se vuelve a guardar, no se pisa la fecha original.
  if (req.body.dataProcessingAuthorized !== undefined) {
    const nowAuthorized = req.body.dataProcessingAuthorized === true || req.body.dataProcessingAuthorized === 'true';
    if (nowAuthorized && !employee.dataProcessingAuthorized) {
      employee.dataProcessingAuthorizedAt = new Date();
    } else if (!nowAuthorized) {
      employee.dataProcessingAuthorizedAt = null;
    }
    employee.dataProcessingAuthorized = nowAuthorized;
  }
  if (req.file) employee.contractFilePath = relativePath(req.file);
  try {
    await sequelize.transaction(async (transaction) => {
      await employee.save({ transaction });
      // Este editor legado de "vinculación" (único cambio de proyecto existente antes del CRUD
      // dedicado de asignaciones, ver task #27) se refleja también en EmployeeAssignment para que
      // la asignación principal no quede desincronizada con el historial que ya leen list()/get().
      if (projectChanged) {
        const today = new Date().toISOString().slice(0, 10);
        if (previousProjectId) {
          await EmployeeAssignment.update(
            { status: 'finalizado', endDate: today },
            { where: { employeeId: employee.id, projectId: previousProjectId, status: 'activo' }, transaction },
          );
        }
        if (employee.projectId) {
          await EmployeeAssignment.create({
            employeeId: employee.id,
            projectId: employee.projectId,
            startDate: today,
            position: employee.position,
            status: 'activo',
          }, { transaction });
        }
      }
    });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      throw new ApiError(409, `Ya existe un trabajador con el número de documento ${req.body.documentNumber}.`);
    }
    throw err;
  }
  res.json(employee);
});

// El trabajador arrastra registros propios (afiliaciones, comprobantes de pago, contratos/
// otrosíes generados) que no tienen sentido sin él: se borran junto con la ficha, igual que
// APU.js borra sus APUComponent (ver onDelete:'CASCADE' ahí) — son datos de detalle, no
// movimientos de dinero reales por sí solos.
//
// La liquidación (Severance) es distinta: confirmarla ya generó un Expense real (con su propio
// movimiento de caja, ver severanceController#confirmRetirement) — igual que
// purchaseOrderController.remove bloquea si la orden ya se trasladó a un gasto, acá se bloquea la
// eliminación completa del trabajador en vez de borrar en cascada un rastro financiero real.
const remove = asyncHandler(async (req, res) => {
  const employee = await loadScopedEmployee({ Employee, EmployeeAssignment }, req);
  if (!employee) throw new ApiError(404, 'Empleado no encontrado');

  const severance = await Severance.findOne({ where: { employeeId: employee.id } });
  if (severance) {
    throw new ApiError(400, 'Este trabajador ya tiene una liquidación de prestaciones sociales registrada (con su gasto asociado) y no se puede eliminar.');
  }

  await SocialSecurityDocument.destroy({ where: { employeeId: employee.id } });
  await PaymentReceipt.destroy({ where: { employeeId: employee.id } });
  await EmployeeContractDocument.destroy({ where: { employeeId: employee.id } });
  await EmployeeAssignment.destroy({ where: { employeeId: employee.id } });
  await employee.destroy();
  res.status(204).send();
});

const uploadCedula = asyncHandler(async (req, res) => {
  const employee = await loadScopedEmployee({ Employee, EmployeeAssignment }, req);
  if (!employee) throw new ApiError(404, 'Empleado no encontrado');
  if (!req.file) throw new ApiError(400, 'Debe adjuntar el archivo de la cédula');
  employee.cedulaFilePath = relativePath(req.file);
  await employee.save();
  res.json(employee);
});

const addSocialSecurityDocument = asyncHandler(async (req, res) => {
  const employee = await loadScopedEmployee({ Employee, EmployeeAssignment }, req);
  if (!employee) throw new ApiError(404, 'Empleado no encontrado');
  const { type, uploadDate } = req.body;
  if (!['salud', 'arl', 'pension'].includes(type)) throw new ApiError(400, 'type debe ser salud, arl o pension');
  if (!req.file) throw new ApiError(400, 'Debe adjuntar el archivo de afiliación');

  const doc = await SocialSecurityDocument.create({
    employeeId: employee.id,
    type,
    uploadDate: uploadDate || new Date().toISOString().slice(0, 10),
    filePath: relativePath(req.file),
  });
  res.status(201).json(doc);
});

const addPaymentReceipt = asyncHandler(async (req, res) => {
  const employee = await loadScopedEmployee({ Employee, EmployeeAssignment }, req);
  if (!employee) throw new ApiError(404, 'Empleado no encontrado');
  const { date, periodLabel, amount } = req.body;
  if (!date || !periodLabel || amount === undefined) throw new ApiError(400, 'date, periodLabel y amount son obligatorios');
  if (Number(amount) < 0) throw new ApiError(400, 'El monto no puede ser negativo');
  if (!req.file) throw new ApiError(400, 'Debe adjuntar el comprobante de pago');

  const receipt = await PaymentReceipt.create({
    employeeId: employee.id,
    date,
    periodLabel,
    amount,
    filePath: relativePath(req.file),
  });
  res.status(201).json(receipt);
});

module.exports = { list, get, create, update, remove, uploadCedula, addSocialSecurityDocument, addPaymentReceipt, previewContractValue };
