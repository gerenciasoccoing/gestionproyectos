import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

// HSEQ del menú principal: dos pestañas, mismo patrón que MaterialsInventoryLayout.jsx —
// "Registros" (nivel empresa: inducciones, documentos del sistema sin proyecto) y "Plantillas"
// (configuración de formatos, ver HseqTemplatesPage.jsx, sin cambios).
export default function HseqLayout() {
  const { t } = useTranslation();
  const TABS = [
    { to: 'records', label: t('hseq.tabs.records') },
    { to: 'alerts', label: t('hseq.tabs.alerts') },
    { to: 'legal-requirements', label: t('hseq.tabs.legalRequirements') },
    { to: 'reports', label: t('hseq.tabs.reports') },
    { to: 'templates', label: t('hseq.tabs.templates') },
  ];

  return (
    <div>
      <h1 className="text-xl font-bold text-gray-900 mb-3">{t('nav.hseq')}</h1>
      <nav className="flex gap-1 mb-4 overflow-x-auto whitespace-nowrap -mx-3 px-3 sm:mx-0 sm:px-0">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              `shrink-0 px-3 py-1.5 text-sm rounded ${isActive ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
