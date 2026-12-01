import { useEffect, useState } from 'react';
import { hseqReportsApi } from '../../api';
import { Card, Table, Badge } from '../../components/ui';

function StatTile({ label, value, color = 'gray' }) {
  const colors = {
    gray: 'bg-gray-50 text-gray-900', green: 'bg-green-50 text-green-700',
    yellow: 'bg-yellow-50 text-yellow-700', red: 'bg-red-50 text-red-700', blue: 'bg-blue-50 text-blue-700',
  };
  return (
    <div className={`rounded-lg p-4 ${colors[color]}`}>
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs">{label}</p>
    </div>
  );
}

// Reporte consolidado HSEQ (fase d, ver hseqReportService.js) — una sola vista a nivel de empresa:
// totales, desglose por formato y por proyecto, alertas activas y cumplimiento de la matriz legal.
export default function HseqReportsPage() {
  const [data, setData] = useState(null);

  useEffect(() => { hseqReportsApi.summary().then(setData); }, []);

  if (!data) return <Card title="Reportes"><p className="text-sm text-gray-400">Cargando...</p></Card>;

  const completionPct = data.totals.records ? Math.round((data.totals.completado / data.totals.records) * 100) : 0;
  const legalPct = data.legalSummary.total ? Math.round((data.legalSummary.cumple / data.legalSummary.total) * 100) : 0;

  return (
    <div>
      <Card title="Resumen general">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatTile label="Registros totales" value={data.totals.records} color="blue" />
          <StatTile label="Completados" value={`${data.totals.completado} (${completionPct}%)`} color="green" />
          <StatTile label="En borrador" value={data.totals.borrador} color="yellow" />
          <StatTile label="Requisitos legales al día" value={`${data.legalSummary.cumple}/${data.legalSummary.total} (${legalPct}%)`} color={legalPct === 100 ? 'green' : 'yellow'} />
        </div>
      </Card>

      <Card title="Alertas activas">
        <div className="grid grid-cols-3 gap-3">
          <StatTile label="Vencidos" value={data.alertCounts.vencido} color={data.alertCounts.vencido ? 'red' : 'gray'} />
          <StatTile label="Por vencer" value={data.alertCounts.por_vencer} color={data.alertCounts.por_vencer ? 'yellow' : 'gray'} />
          <StatTile label="Firma pendiente" value={data.alertCounts.firma_pendiente} color={data.alertCounts.firma_pendiente ? 'yellow' : 'gray'} />
        </div>
      </Card>

      <Card title="Registros por formato">
        <Table columns={['Código', 'Formato', 'Total', 'Completados', 'Borrador']}>
          {data.byTemplate.map((t) => (
            <tr key={t.templateId} className="border-b border-gray-100">
              <td className="py-1 pr-3 font-mono text-xs">{t.code}</td>
              <td className="py-1 pr-3">{t.name}</td>
              <td className="py-1 pr-3">{t.total}</td>
              <td className="py-1 pr-3">{t.completado}</td>
              <td className="py-1 pr-3">{t.borrador}</td>
            </tr>
          ))}
          {data.byTemplate.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-gray-400">Sin registros.</td></tr>}
        </Table>
      </Card>

      <Card title="Registros por proyecto">
        <Table columns={['Proyecto', 'Total', 'Completados', 'Borrador', 'Avance']}>
          {data.byProject.map((p) => {
            const pct = p.total ? Math.round((p.completado / p.total) * 100) : 0;
            return (
              <tr key={p.projectId} className="border-b border-gray-100">
                <td className="py-1 pr-3">{p.projectName}</td>
                <td className="py-1 pr-3">{p.total}</td>
                <td className="py-1 pr-3">{p.completado}</td>
                <td className="py-1 pr-3">{p.borrador}</td>
                <td className="py-1 pr-3"><Badge color={pct === 100 ? 'green' : pct >= 50 ? 'yellow' : 'red'}>{pct}%</Badge></td>
              </tr>
            );
          })}
          {data.byProject.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-gray-400">Sin registros de contrato.</td></tr>}
        </Table>
      </Card>
    </div>
  );
}
