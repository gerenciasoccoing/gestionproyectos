// Reporte consolidado HSEQ (fase d) — vista de solo lectura a nivel de empresa, agregando lo que
// ya calculan/guardan los otros módulos (registros, alertas, matriz legal) en vez de mantener su
// propio estado: totales por estado, desglose por formato y por proyecto, conteo de alertas y
// resumen de cumplimiento legal.
const { HseqRecord, HseqTemplate, HseqRecordSigner, Employee, Project, HseqLegalRequirement } = require('../models');
const { computeAlerts } = require('./hseqAlertService');

async function buildSummary() {
  const records = await HseqRecord.findAll({
    include: [
      { model: HseqTemplate, attributes: ['id', 'code', 'name', 'periodicityDays'] },
      { model: Project, attributes: ['id', 'name'] },
      { model: Employee, attributes: ['id', 'name'] },
      { model: HseqRecordSigner, as: 'signers', attributes: ['id', 'status'] },
    ],
  });

  const totals = { records: records.length, completado: 0, borrador: 0 };
  const byTemplateMap = new Map();
  const byProjectMap = new Map();

  records.forEach((r) => {
    if (r.status === 'completado') totals.completado += 1; else totals.borrador += 1;

    const tplKey = r.templateId;
    if (!byTemplateMap.has(tplKey)) {
      byTemplateMap.set(tplKey, { templateId: tplKey, code: r.HseqTemplate?.code, name: r.HseqTemplate?.name, total: 0, completado: 0, borrador: 0 });
    }
    const tplRow = byTemplateMap.get(tplKey);
    tplRow.total += 1;
    if (r.status === 'completado') tplRow.completado += 1; else tplRow.borrador += 1;

    if (r.projectId) {
      if (!byProjectMap.has(r.projectId)) {
        byProjectMap.set(r.projectId, { projectId: r.projectId, projectName: r.Project?.name || '', total: 0, completado: 0, borrador: 0 });
      }
      const projRow = byProjectMap.get(r.projectId);
      projRow.total += 1;
      if (r.status === 'completado') projRow.completado += 1; else projRow.borrador += 1;
    }
  });

  const alerts = computeAlerts(records);
  const alertCounts = { vencido: 0, por_vencer: 0, firma_pendiente: 0 };
  alerts.forEach((a) => { alertCounts[a.type] += 1; });

  const legalItems = await HseqLegalRequirement.findAll({ where: { applicability: 'aplica' } });
  const legalSummary = { total: legalItems.length, cumple: 0, parcial: 0, no_cumple: 0 };
  legalItems.forEach((it) => { legalSummary[it.complianceStatus] += 1; });

  return {
    totals,
    byTemplate: [...byTemplateMap.values()].sort((a, b) => b.total - a.total),
    byProject: [...byProjectMap.values()].sort((a, b) => b.total - a.total),
    alertCounts,
    legalSummary,
  };
}

module.exports = { buildSummary };
