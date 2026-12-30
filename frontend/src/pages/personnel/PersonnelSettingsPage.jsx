import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui';
import Can from '../../components/Can';

// Hub de "Configuración" del módulo Personal: por ahora reúne enlaces a lo que ya existía bajo
// Administración (Parámetros Laborales, Tipos de Licencia, Festivos — sin cambios, no se
// duplican), más lo que se construye en esta misma Fase 1 (Cargos) y lo que falta (Asistente
// inicial, Fase 1g). Un solo lugar para todo lo configurable de Personal, en vez de obligar a
// buscarlo disperso dentro de Administración.
export default function PersonnelSettingsPage() {
  const { t } = useTranslation();
  const items = [
    { to: '/personnel/positions', labelKey: 'positions', can: ['personal', 'view'] },
    { to: '/admin/labor-parameters', labelKey: 'laborParameters', can: ['admin', 'view'] },
    { to: '/admin/leave-types', labelKey: 'leaveTypes', can: ['admin', 'view'] },
    { to: '/admin/public-holidays', labelKey: 'publicHolidays', can: ['admin', 'view'] },
  ];
  return (
    <Card>
      <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('personnel.settings.title')}</h2>
      <ul className="divide-y divide-gray-100">
        {items.map((item) => (
          <Can key={item.to} module={item.can[0]} action={item.can[1]}>
            <li>
              <Link to={item.to} className="flex items-center justify-between py-3 text-sm text-gray-700 hover:text-blue-600">
                <span>{t(`personnel.settings.items.${item.labelKey}`)}</span>
                <span aria-hidden="true">&rsaquo;</span>
              </Link>
            </li>
          </Can>
        ))}
      </ul>
      <p className="text-xs text-gray-400 mt-4">{t('personnel.settings.onboardingNote')}</p>
    </Card>
  );
}
