import { useTranslation } from 'react-i18next';
import HseqRecordsSection from './HseqRecordsSection';

// Pestaña "Registros" de /hseq (menú principal, sin proyecto ni trabajador): solo nivel empresa
// (inducciones generales, documentos del sistema) — ver hseqRecordController.js#list.
export default function HseqGeneralRecordsPage() {
  const { t } = useTranslation();
  return <HseqRecordsSection title={t('hseq.tabs.records')} />;
}
