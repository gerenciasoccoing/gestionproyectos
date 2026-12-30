// Motor de alertas de vencimiento contractual (Fase 1f) — usado por el Tablero de Personal (Fase
// 1c) y, más adelante, por Reportes (Fase 5). Reglas de la especificación:
// - Término fijo: escrito, máximo 4 años incluidas prórrogas; aviso de no prórroga con 30 días;
//   tras la cuarta prórroga, la siguiente debe ser mínimo de un año (CST art. 46, Ley 50/1990).
// - Obra o labor: advertir si el trabajador sigue activo después de que el proyecto ya terminó.
// - Aprendizaje: máximo 3 años (Ley 789/2002).
// - Aviso informativo ante contratos sucesivos (ver nota en getFourthProrrogaAlerts: se aproxima
//   contando otrosíes de tipo término fijo, no es un conteo legal certificado — "por validar con
//   asesor laboral" si el caso es dudoso).
const { Op } = require('sequelize');
const { Employee, Project, EmployeeContractDocument } = require('../models');

const HAS_END_DATE_TYPES = ['termino_fijo', 'aprendizaje', 'prestacion_servicios', 'subcontratista_natural', 'subcontratista_juridica'];
const WARNING_WINDOW_DAYS = 60; // ventana más amplia de vigilancia; se clasifica por severidad abajo

function daysBetween(a, b) {
  return Math.ceil((new Date(b) - new Date(a)) / (1000 * 60 * 60 * 24));
}

function severityForDays(days) {
  if (days <= 30) return 'alta';
  if (days <= 45) return 'media';
  return 'baja';
}

// Contratos por vencer (30/45/60 días) — termino_fijo, aprendizaje, prestación de servicios,
// subcontratista natural/jurídica (los únicos tipos con fecha de fin, ver Employee.js).
async function getExpiringContracts(atDate = new Date()) {
  const windowEnd = new Date(atDate);
  windowEnd.setDate(windowEnd.getDate() + WARNING_WINDOW_DAYS);
  const employees = await Employee.findAll({
    where: {
      status: 'activo',
      contractType: { [Op.in]: HAS_END_DATE_TYPES },
      contractEndDate: { [Op.ne]: null, [Op.lte]: windowEnd.toISOString().slice(0, 10) },
    },
  });
  return employees.map((e) => {
    const days = daysBetween(atDate, e.contractEndDate);
    return {
      type: 'contrato_por_vencer',
      severity: days < 0 ? 'alta' : severityForDays(days),
      employeeId: e.id,
      employeeName: e.name,
      contractType: e.contractType,
      dueDate: e.contractEndDate,
      daysRemaining: days,
      message: days < 0
        ? `El contrato de ${e.name} venció hace ${Math.abs(days)} día(s) (${e.contractEndDate}).`
        : `El contrato de ${e.name} vence en ${days} día(s) (${e.contractEndDate}).`,
    };
  });
}

// Obra o labor: el trabajador sigue activo pero el proyecto ya terminó/se liquidó.
async function getObraLaborAfterCompletionAlerts() {
  const employees = await Employee.findAll({
    where: { status: 'activo', contractType: 'obra_labor' },
    include: [{ model: Project, attributes: ['id', 'name', 'status'] }],
  });
  return employees
    .filter((e) => e.Project && ['terminado', 'liquidado'].includes(e.Project.status))
    .map((e) => ({
      type: 'obra_labor_tras_terminacion',
      severity: 'alta',
      employeeId: e.id,
      employeeName: e.name,
      message: `${e.name} sigue activo con contrato por obra o labor, pero el proyecto "${e.Project.name}" ya está ${e.Project.status}. Verifica si la obra/labor contratada realmente terminó.`,
    }));
}

// Aprendizaje: máximo 3 años (Ley 789 de 2002) — advierte cuando se acerca o ya superó ese tope.
async function getAprendizajeMaxDurationAlerts(atDate = new Date()) {
  const employees = await Employee.findAll({ where: { status: 'activo', contractType: 'aprendizaje' } });
  return employees
    .map((e) => {
      const maxEnd = new Date(e.entryDate);
      maxEnd.setFullYear(maxEnd.getFullYear() + 3);
      const days = daysBetween(atDate, maxEnd);
      return { e, days, maxEnd };
    })
    .filter(({ days }) => days <= WARNING_WINDOW_DAYS)
    .map(({ e, days, maxEnd }) => ({
      type: 'aprendizaje_tope_legal',
      severity: days < 0 ? 'alta' : severityForDays(days),
      employeeId: e.id,
      employeeName: e.name,
      dueDate: maxEnd.toISOString().slice(0, 10),
      daysRemaining: days,
      message: days < 0
        ? `El contrato de aprendizaje de ${e.name} superó el tope legal de 3 años (Ley 789 de 2002) hace ${Math.abs(days)} día(s).`
        : `El contrato de aprendizaje de ${e.name} llega al tope legal de 3 años (Ley 789 de 2002) en ${days} día(s).`,
    }));
}

// Cuarta prórroga de término fijo (CST art. 46): aproximado contando otrosíes de tipo
// término_fijo ya emitidos para el trabajador — no es un conteo legal certificado si el trabajador
// cambió de tipo de contrato en el camino; en un caso dudoso, márcalo "por validar con asesor
// laboral" en vez de asumir.
async function getFourthProrrogaAlerts() {
  const employees = await Employee.findAll({ where: { status: 'activo', contractType: 'termino_fijo' } });
  const alerts = [];
  for (const e of employees) {
    const prorrogaCount = await EmployeeContractDocument.count({
      where: { employeeId: e.id, kind: 'otrosi', contractType: 'termino_fijo' },
    });
    if (prorrogaCount >= 4) {
      alerts.push({
        type: 'cuarta_prorroga',
        severity: 'media',
        employeeId: e.id,
        employeeName: e.name,
        prorrogaCount,
        message: `${e.name} ya tiene ${prorrogaCount} prórroga(s) de término fijo registradas: la siguiente debe ser mínimo de un año (CST art. 46, Ley 50 de 1990). Verifica con tu asesor laboral si corresponde pasar a término indefinido.`,
      });
    }
  }
  return alerts;
}

async function getAllContractAlerts(atDate = new Date()) {
  const [expiring, obraLabor, aprendizaje, cuartaProrroga] = await Promise.all([
    getExpiringContracts(atDate),
    getObraLaborAfterCompletionAlerts(),
    getAprendizajeMaxDurationAlerts(atDate),
    getFourthProrrogaAlerts(),
  ]);
  return [...expiring, ...obraLabor, ...aprendizaje, ...cuartaProrroga];
}

module.exports = {
  getExpiringContracts, getObraLaborAfterCompletionAlerts, getAprendizajeMaxDurationAlerts,
  getFourthProrrogaAlerts, getAllContractAlerts,
};
