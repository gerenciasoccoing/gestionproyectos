import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

// Nueva navegación del módulo Personal (Fase 1 del módulo de gestión humana, ver la auditoría
// aprobada): Inicio | Trabajadores | Tiempo y ausencias | Nómina | Cumplimiento | Reportes |
// Configuración. Mismo patrón que HseqLayout.jsx/MaterialsInventoryLayout.jsx — un solo permiso
// 'personal' sigue controlando el acceso a TODO el módulo (ver App.jsx), las pestañas no agregan
// permisos nuevos por sí mismas. No pasa contexto propio al <Outlet/>: PersonnelListPage sigue
// distinguiendo "menú principal" de "dentro de un proyecto" por la presencia o no del contexto que
// ProjectLayout.jsx inyecta en su PROPIO Outlet, que es un árbol de rutas totalmente distinto — acá
// nunca hay projectId que propagar.
export default function PersonnelLayout() {
  const { t } = useTranslation();
  const TABS = [
    { to: 'home', label: t('personnel.tabs.home') },
    { to: 'workers', label: t('personnel.tabs.workers') },
    { to: 'attendance', label: t('personnel.tabs.attendance') },
    { to: 'payroll', label: t('personnel.tabs.payroll') },
    { to: 'compliance', label: t('personnel.tabs.compliance') },
    { to: 'reports', label: t('personnel.tabs.reports') },
    { to: 'settings', label: t('personnel.tabs.settings') },
  ];

  return (
    <div>
      <h1 className="text-xl font-bold text-gray-900 mb-3">{t('nav.personnel')}</h1>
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
