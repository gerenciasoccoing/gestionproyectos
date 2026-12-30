import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui';

// Placeholder HONESTO para las pestañas cuyo contenido se construye en una fase posterior ya
// aprobada (ver personnel.comingSoon.*) — no oculta que falta, dice exactamente en qué fase llega.
// Se reemplaza pestaña por pestaña a medida que cada fase se entrega (ver tareas Fase 1c/1f/Fase
// 2/3/4/5); nunca queda así por omisión silenciosa.
export default function PersonnelComingSoonPage({ phaseKey }) {
  const { t } = useTranslation();
  return (
    <Card>
      <h2 className="text-lg font-semibold text-gray-900 mb-2">{t(`personnel.comingSoon.${phaseKey}.title`)}</h2>
      <p className="text-sm text-gray-600">{t(`personnel.comingSoon.${phaseKey}.body`)}</p>
    </Card>
  );
}
