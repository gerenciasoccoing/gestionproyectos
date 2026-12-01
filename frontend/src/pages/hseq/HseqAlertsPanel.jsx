import { useEffect, useState } from 'react';
import { Card, Badge } from '../../components/ui';

// Alertas de vencimiento y de firma pendiente (fase d, ver hseqAlertService.js) — un solo
// componente usado tanto como pestaña completa a nivel empresa (compact=false, ver
// HseqAlertsPage.jsx) como panel compacto arriba de la lista de registros de un proyecto
// (compact=true, ver HseqRecordsSection.jsx), mismo criterio de "cero duplicación" del resto de
// HSEQ: lo único que cambia es `api` (ya resuelve sola el ámbito correcto).
const TYPE_LABELS = { vencido: 'Vencido', por_vencer: 'Por vencer', firma_pendiente: 'Firma pendiente' };
const SEVERITY_COLOR = { alta: 'red', media: 'yellow' };

function alertDetail(alert) {
  if (alert.type === 'vencido') return `Venció hace ${alert.daysOverdue} día${alert.daysOverdue === 1 ? '' : 's'}.`;
  if (alert.type === 'por_vencer') return `Vence en ${alert.daysLeft} día${alert.daysLeft === 1 ? '' : 's'}.`;
  return `${alert.ageDays} días en borrador — falta: ${alert.pendingRoles.join(', ')}.`;
}

export default function HseqAlertsPanel({ api, compact = false }) {
  const [alerts, setAlerts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setAlerts(null);
    api.alerts().then(setAlerts).catch(() => setError('No se pudieron cargar las alertas.'));
  }, [api]);

  if (alerts === null) return compact ? null : <Card title="Alertas"><p className="text-sm text-gray-400">Cargando...</p></Card>;
  if (error) return compact ? null : <Card title="Alertas"><p className="text-sm text-red-600">{error}</p></Card>;
  if (alerts.length === 0) {
    if (compact) return null;
    return <Card title="Alertas"><p className="text-sm text-gray-500">Sin alertas pendientes.</p></Card>;
  }

  const rows = compact ? alerts.slice(0, 5) : alerts;

  return (
    <Card title={compact ? undefined : 'Alertas'} className={compact ? 'bg-amber-50/60 border-amber-200' : undefined}>
      <div className="space-y-2">
        {rows.map((a, i) => (
          <div key={`${a.recordId}-${a.type}-${i}`} className="flex items-start gap-2 text-sm">
            <Badge color={SEVERITY_COLOR[a.severity] || 'gray'}>{TYPE_LABELS[a.type]}</Badge>
            <div>
              <span className="font-medium">{a.code}</span> — {a.templateName}
              {a.employeeName ? ` · ${a.employeeName}` : ''}{a.projectName ? ` · ${a.projectName}` : ''}
              <p className="text-xs text-gray-500">{alertDetail(a)}</p>
            </div>
          </div>
        ))}
        {compact && alerts.length > rows.length && (
          <p className="text-xs text-gray-500">+ {alerts.length - rows.length} más — revisa la pestaña Alertas de HSEQ.</p>
        )}
      </div>
    </Card>
  );
}
