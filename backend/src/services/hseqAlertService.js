// Alertas de vencimiento HSEQ (fase d, ver HseqTemplate.js#periodicityDays) — puramente de
// lectura, no persiste nada: se recalculan en vivo cada vez que se piden, a partir de los
// registros ya cargados (con su plantilla y firmantes) por el controlador. Dos tipos de alerta:
//
//   - 'vencido'/'por_vencer': la plantilla tiene periodicityDays (vigencia) y el registro ya pasó
//     esa fecha, o está por pasarla. La vigencia se cuenta desde que el registro se CREÓ
//     (diligenció), no desde que terminó de firmarse — igual criterio que el comentario del
//     modelo: "Vigencia/periodicidad en días", una propiedad del formato, no de la firma.
//   - 'firma_pendiente': el registro sigue en borrador (le falta al menos un firmante) varios días
//     después de creado — generalmente señal de que alguien no está firmando a tiempo.
//
// Sin alerta: una plantilla sin periodicityDays (null = no vence) nunca genera la primera; un
// registro ya completado nunca genera la segunda.
const WARNING_DAYS = 15; // "por vencer" si faltan esto o menos días
const PENDING_SIGNATURE_WARNING_DAYS = 3; // "firma pendiente" si lleva al menos esto en borrador
const PENDING_SIGNATURE_HIGH_DAYS = 7; // a partir de acá, severidad alta en vez de media

const DAY_MS = 24 * 60 * 60 * 1000;

function recordLabel(record) {
  return { code: record.code, templateName: record.HseqTemplate?.name || '' };
}

function computeAlerts(records) {
  const now = new Date();
  const alerts = [];

  for (const record of records) {
    const periodicityDays = record.HseqTemplate?.periodicityDays;
    if (periodicityDays) {
      const createdAt = new Date(record.createdAt);
      const expiresAt = new Date(createdAt.getTime() + periodicityDays * DAY_MS);
      const daysLeft = Math.ceil((expiresAt - now) / DAY_MS);
      if (daysLeft < 0) {
        alerts.push({
          type: 'vencido', severity: 'alta', recordId: record.id, ...recordLabel(record),
          scope: record.scope, projectName: record.Project?.name || null, employeeName: record.Employee?.name || null,
          expiresAt: expiresAt.toISOString(), daysOverdue: -daysLeft,
        });
      } else if (daysLeft <= WARNING_DAYS) {
        alerts.push({
          type: 'por_vencer', severity: daysLeft <= 5 ? 'alta' : 'media', recordId: record.id, ...recordLabel(record),
          scope: record.scope, projectName: record.Project?.name || null, employeeName: record.Employee?.name || null,
          expiresAt: expiresAt.toISOString(), daysLeft,
        });
      }
    }

    if (record.status === 'borrador') {
      const ageDays = Math.floor((now - new Date(record.createdAt)) / DAY_MS);
      if (ageDays >= PENDING_SIGNATURE_WARNING_DAYS) {
        const pending = (record.signers || []).filter((s) => s.status === 'pendiente');
        if (pending.length) {
          alerts.push({
            type: 'firma_pendiente', severity: ageDays >= PENDING_SIGNATURE_HIGH_DAYS ? 'alta' : 'media',
            recordId: record.id, ...recordLabel(record),
            scope: record.scope, projectName: record.Project?.name || null, employeeName: record.Employee?.name || null,
            ageDays, pendingRoles: pending.map((s) => s.role),
          });
        }
      }
    }
  }

  // Más urgente primero: vencido > firma_pendiente > por_vencer, y dentro de cada uno, severidad
  // alta primero — así la pantalla no necesita ordenar nada, solo pintar en el orden que llega.
  const typeOrder = { vencido: 0, firma_pendiente: 1, por_vencer: 2 };
  const severityOrder = { alta: 0, media: 1 };
  alerts.sort((a, b) => (typeOrder[a.type] - typeOrder[b.type]) || (severityOrder[a.severity] - severityOrder[b.severity]));
  return alerts;
}

module.exports = { computeAlerts, WARNING_DAYS, PENDING_SIGNATURE_WARNING_DAYS };
