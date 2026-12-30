const asyncHandler = require('../utils/asyncHandler');
const { Op } = require('sequelize');
const { Employee, Project } = require('../models');
const { getAllContractAlerts } = require('../services/contractAlertService');

const NOMINA_ELIGIBLE_TYPES = ['obra_labor', 'termino_fijo', 'termino_indefinido', 'aprendizaje'];

// Documentos mínimos que ya existen hoy como campos de Employee (cédula, EPS, pensión, ARL) — el
// checklist completo por cargo (Position.requiredDocuments) llega en la Fase 1e; esto es un
// proxy razonable mientras tanto, igual de válido para el semáforo ("si falta la ARL, bloquear
// el inicio de labores" es la regla más estricta de la especificación, así que se resalta aparte).
function missingDocuments(e) {
  const missing = [];
  if (!e.cedulaFilePath) missing.push('cedula');
  if (!e.epsName) missing.push('eps');
  if (!e.pensionFundName) missing.push('pension');
  if (!e.arlName) missing.push('arl');
  return missing;
}

// Tablero de Personal (Fase 1c) — vista general de inicio del módulo. Todo se calcula en vivo (sin
// tabla propia): activos por tipo/proyecto, costo laboral ESTIMADO del mes (ver nota abajo),
// contratos por vencer (ver contractAlertService.js), documentos faltantes y semáforo de
// cumplimiento por trabajador.
const getDashboard = asyncHandler(async (req, res) => {
  const employees = await Employee.findAll({
    where: { status: 'activo' },
    include: [{ model: Project, attributes: ['id', 'name', 'status'] }],
  });

  const activeByType = {};
  const activeByProject = {};
  let administrativeCount = 0;
  // Costo laboral del mes: ESTIMADO a partir del salario básico de los trabajadores con contrato
  // elegible a nómina (ver NOMINA_ELIGIBLE_TYPES) — todavía no incluye parafiscales/aportes de
  // empleador/provisiones (eso es exactamente lo que corrige la Fase 3, ver auditoría de Fase 0);
  // se etiqueta "estimado" en el frontend para no sugerir una precisión que hoy no existe.
  let estimatedMonthlyLaborCost = 0;

  employees.forEach((e) => {
    activeByType[e.contractType || 'sin_definir'] = (activeByType[e.contractType || 'sin_definir'] || 0) + 1;
    if (e.projectId) {
      const key = e.Project ? e.Project.name : e.projectId;
      activeByProject[key] = (activeByProject[key] || 0) + 1;
    } else {
      administrativeCount += 1;
    }
    if (NOMINA_ELIGIBLE_TYPES.includes(e.contractType)) {
      estimatedMonthlyLaborCost += Number(e.salaryValue || 0);
    }
  });

  const missingDocsByEmployee = employees
    .map((e) => ({ employeeId: e.id, employeeName: e.name, missing: missingDocuments(e) }))
    .filter((m) => m.missing.length > 0);

  const contractAlerts = await getAllContractAlerts();

  // Semáforo por trabajador: rojo si le falta la ARL (bloqueante, ver especificación) o tiene una
  // alerta de severidad alta; amarillo si le falta cualquier otro documento o tiene una alerta de
  // severidad media; verde en cualquier otro caso.
  const alertsByEmployee = {};
  contractAlerts.forEach((a) => {
    if (!alertsByEmployee[a.employeeId]) alertsByEmployee[a.employeeId] = [];
    alertsByEmployee[a.employeeId].push(a);
  });
  const trafficLight = employees.map((e) => {
    const missing = missingDocuments(e);
    const alerts = alertsByEmployee[e.id] || [];
    let status = 'verde';
    if (missing.includes('arl') || alerts.some((a) => a.severity === 'alta')) status = 'rojo';
    else if (missing.length > 0 || alerts.some((a) => a.severity === 'media')) status = 'amarillo';
    return { employeeId: e.id, employeeName: e.name, status };
  });
  const complianceSummary = {
    verde: trafficLight.filter((t) => t.status === 'verde').length,
    amarillo: trafficLight.filter((t) => t.status === 'amarillo').length,
    rojo: trafficLight.filter((t) => t.status === 'rojo').length,
  };

  res.json({
    totalActive: employees.length,
    administrativeCount,
    activeByType,
    activeByProject,
    estimatedMonthlyLaborCost,
    missingDocsByEmployee,
    contractAlerts,
    trafficLight,
    complianceSummary,
  });
});

module.exports = { getDashboard };
