import { buildHseqRecordsApi } from './hseqRecordsApiFactory';
import HseqAlertsPanel from './HseqAlertsPanel';

// Pestaña "Alertas" de /hseq (menú principal) — TODA la empresa, sin el filtro a scope='empresa'
// que sí aplica la pestaña "Registros" (ver hseqRecordController.js#alerts).
export default function HseqAlertsPage() {
  const api = buildHseqRecordsApi();
  return <HseqAlertsPanel api={api} />;
}
