import { useOutletContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import HseqRecordsSection from './HseqRecordsSection';

// Pestaña "HSEQ" dentro de un proyecto (ver ProjectLayout.jsx) — registros de este contrato, más
// los de empresa del personal asignado a él (ver hseqRecordController.js#list).
export default function ProjectHseqPage() {
  const { t } = useTranslation();
  const { projectId } = useOutletContext();
  return <HseqRecordsSection projectId={projectId} title={t('hseq.tabs.records')} />;
}
