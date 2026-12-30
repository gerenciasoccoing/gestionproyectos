import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { personnelDashboardApi, employeeContractsApi, companyApi } from '../../api';
import { Card, Badge, money } from '../../components/ui';
import PersonnelSetupWizard from './PersonnelSetupWizard';

const SEVERITY_BADGE = { alta: 'red', media: 'yellow', baja: 'gray' };

// Tablero de Personal (Fase 1c) — pestaña "Inicio" del módulo. Todo viene de
// personnelDashboardController.js#getDashboard, calculado en vivo (sin tabla propia).
export default function PersonnelHomePage() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [contractTypeLabels, setContractTypeLabels] = useState({});
  const [company, setCompany] = useState(null);
  const [wizardSkipped, setWizardSkipped] = useState(false);

  useEffect(() => {
    personnelDashboardApi.get().then(setData);
    companyApi.get().then(setCompany);
    // Reutiliza las mismas etiquetas que ya usa PersonnelListPage (employee-contract-types, ver
    // employeeContractTypeRoutes.js) en vez de duplicarlas en un namespace de i18n nuevo.
    employeeContractsApi.contractTypes().then((types) => {
      setContractTypeLabels(Object.fromEntries(types.map((ct) => [ct.value, ct.label])));
    });
  }, []);

  if (!data) return <div className="text-gray-500">{t('common.loading')}</div>;

  const typeEntries = Object.entries(data.activeByType);
  const projectEntries = Object.entries(data.activeByProject);

  return (
    <div className="space-y-4">
      {company && !company.personnelSetupCompletedAt && !wizardSkipped && (
        <PersonnelSetupWizard company={company} onDone={setCompany} onSkip={() => setWizardSkipped(true)} />
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-xs text-gray-500 uppercase tracking-wide">{t('personnel.home.totalActive')}</div>
          <div className="text-3xl font-bold text-gray-900 mt-1">{data.totalActive}</div>
          <div className="text-xs text-gray-400 mt-1">
            {t('personnel.home.administrativeCount', { count: data.administrativeCount })}
          </div>
        </Card>
        <Card>
          <div className="text-xs text-gray-500 uppercase tracking-wide">{t('personnel.home.estimatedCost')}</div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{money(data.estimatedMonthlyLaborCost)}</div>
          <div className="text-xs text-gray-400 mt-1">{t('personnel.home.estimatedCostNote')}</div>
        </Card>
        <Card>
          <div className="text-xs text-gray-500 uppercase tracking-wide">{t('personnel.home.contractAlerts')}</div>
          <div className="text-3xl font-bold text-gray-900 mt-1">{data.contractAlerts.length}</div>
          <div className="text-xs text-gray-400 mt-1">{t('personnel.home.contractAlertsNote')}</div>
        </Card>
        <Card>
          <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">{t('personnel.home.compliance')}</div>
          <div className="flex gap-3 items-center mt-1">
            <Badge color="green">{data.complianceSummary.verde}</Badge>
            <Badge color="yellow">{data.complianceSummary.amarillo}</Badge>
            <Badge color="red">{data.complianceSummary.rojo}</Badge>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title={t('personnel.home.byType')}>
          {typeEntries.length === 0 ? (
            <p className="text-sm text-gray-400">{t('common.noResults')}</p>
          ) : (
            <ul className="divide-y divide-gray-100 text-sm">
              {typeEntries.map(([type, count]) => (
                <li key={type} className="flex justify-between py-1.5">
                  <span className="text-gray-600">{contractTypeLabels[type] || type}</span>
                  <span className="font-medium text-gray-900">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t('personnel.home.byProject')}>
          {projectEntries.length === 0 ? (
            <p className="text-sm text-gray-400">{t('common.noResults')}</p>
          ) : (
            <ul className="divide-y divide-gray-100 text-sm">
              {projectEntries.map(([project, count]) => (
                <li key={project} className="flex justify-between py-1.5">
                  <span className="text-gray-600">{project}</span>
                  <span className="font-medium text-gray-900">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title={t('personnel.home.alertsTitle')}>
        {data.contractAlerts.length === 0 ? (
          <p className="text-sm text-gray-400">{t('personnel.home.noAlerts')}</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm">
            {data.contractAlerts.map((a, i) => (
              <li key={i} className="py-2 flex items-start justify-between gap-3">
                <div>
                  <Link to={`/personnel/${a.employeeId}`} className="font-medium text-gray-900 hover:text-blue-600">{a.employeeName}</Link>
                  <p className="text-gray-600">{a.message}</p>
                </div>
                <Badge color={SEVERITY_BADGE[a.severity] || 'gray'}>{t(`personnel.home.severity.${a.severity}`)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t('personnel.home.missingDocsTitle')}>
        {data.missingDocsByEmployee.length === 0 ? (
          <p className="text-sm text-gray-400">{t('personnel.home.noMissingDocs')}</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm">
            {data.missingDocsByEmployee.map((m) => (
              <li key={m.employeeId} className="py-2 flex items-center justify-between gap-3">
                <Link to={`/personnel/${m.employeeId}`} className="font-medium text-gray-900 hover:text-blue-600">{m.employeeName}</Link>
                <div className="flex gap-1.5 flex-wrap justify-end">
                  {m.missing.map((doc) => (
                    <Badge key={doc} color={doc === 'arl' ? 'red' : 'yellow'}>{t(`personnel.home.missingDoc.${doc}`)}</Badge>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
