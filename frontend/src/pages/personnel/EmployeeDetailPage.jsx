import { Fragment, useEffect, useState } from 'react';
import { useOutletContext, useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { employeeContractsApi, cashBoxesApi, laborParamsApi, leaveTypesApi, projectsApi, positionsApi } from '../../api';
import { buildEmployeeApi } from './employeeApiFactory';
import { Card, Button, Input, Select, SearchSelect, Table, Badge, ErrorText, extractError, money, formatDate } from '../../components/ui';
import { fileUrl } from '../../api/client';
import Can from '../../components/Can';
import ProviderSelect from '../../components/ProviderSelect';
import ContractValueHelper from '../../components/ContractValueHelper';
import useSubmitGuard from '../../hooks/useSubmitGuard';
import HseqRecordsSection from '../hseq/HseqRecordsSection';

// Atiende tanto /projects/:projectId/personnel/:employeeId (useOutletContext trae projectId/project)
// como /personnel/:employeeId (menú principal, sin ese contexto) — mismo registro, misma ficha, ver
// el comentario al inicio de employeeController.js en el backend. api (buildEmployeeApi) reemplaza
// projectId como lo que se pasa hacia las secciones: ya resuelve sola la ruta correcta.
export default function EmployeeDetailPage() {
  const { t } = useTranslation();
  const outletCtx = useOutletContext();
  const projectId = outletCtx?.projectId;
  const project = outletCtx?.project;
  const isGeneral = !projectId;
  const api = buildEmployeeApi(projectId);
  const { employeeId } = useParams();
  const navigate = useNavigate();
  const [employee, setEmployee] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [tab, setTab] = useState('personal');

  const load = () => api.employees.get(employeeId).then(setEmployee);
  useEffect(() => { load(); }, [projectId, employeeId]);

  const remove = async () => {
    if (!window.confirm(t('personnel.detail.deleteConfirm', { name: employee.name }))) return;
    setDeleteError('');
    try {
      await api.employees.remove(employee.id);
      navigate(isGeneral ? '/personnel' : '../personnel');
    } catch (err) {
      setDeleteError(extractError(err));
    }
  };

  if (!employee) return <div className="text-gray-500">{t('common.loading')}</div>;

  const completeness = computeCompleteness(employee);
  const TABS = [
    { key: 'personal', label: t('personnel.detail.tabs.personal') },
    { key: 'contract', label: t('personnel.detail.tabs.contract') },
    { key: 'socialSecurity', label: t('personnel.detail.tabs.socialSecurity') },
    { key: 'payroll', label: t('personnel.detail.tabs.payroll') },
    { key: 'severance', label: t('personnel.detail.tabs.severance') },
    { key: 'hseq', label: t('personnel.detail.tabs.hseq') },
  ];

  return (
    <div>
      <Link to={isGeneral ? '/personnel' : '../personnel'} className="text-sm text-blue-600 hover:underline">{t('personnel.detail.back')}</Link>
      <div className="sticky top-0 z-10 bg-gray-50 pt-2 pb-3 -mx-3 px-3 sm:mx-0 sm:px-0">
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <h2 className="text-lg font-bold">{employee.name}</h2>
          <Badge color={employee.status === 'activo' ? 'green' : 'gray'}>{t(`personnel.list.status.${employee.status}`, employee.status)}</Badge>
          {isGeneral && (
            <Badge color={employee.projectId ? 'gray' : 'blue'}>
              {employee.projectId ? `${t('personnel.list.vinculacion.proyecto')}${employee.Project ? ` — ${employee.Project.name}` : ''}` : t('personnel.list.vinculacion.administrativo')}
            </Badge>
          )}
          <span className="text-xs text-gray-500 flex items-center gap-1.5" title={t('personnel.detail.completenessHint')}>
            {t('personnel.detail.completeness')}
            <span className="w-20 h-1.5 bg-gray-200 rounded overflow-hidden">
              <span className={`block h-full ${completeness >= 80 ? 'bg-green-500' : completeness >= 50 ? 'bg-yellow-500' : 'bg-red-500'}`} style={{ width: `${completeness}%` }} />
            </span>
            {completeness}%
          </span>
          <Can module="personal" action="delete">
            <Button variant="danger" className="ml-auto" onClick={remove}>{t('personnel.detail.delete')}</Button>
          </Can>
        </div>
        <ErrorText>{deleteError}</ErrorText>
        <nav className="flex gap-1 overflow-x-auto whitespace-nowrap">
          {TABS.map((tb) => (
            <button
              key={tb.key}
              type="button"
              onClick={() => setTab(tb.key)}
              className={`shrink-0 px-3 py-1.5 text-sm rounded ${tab === tb.key ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}
            >
              {tb.label}
            </button>
          ))}
        </nav>
      </div>

      {tab === 'personal' && (
        <>
          <BasicDataSection api={api} employee={employee} onChange={load} />
          {employee.positionRequirementsChecklist && <PositionRequirementsCard checklist={employee.positionRequirementsChecklist} />}
          <PersonalFileSection api={api} employee={employee} onChange={load} />
          <CertificationsSection api={api} employee={employee} />
        </>
      )}

      {tab === 'contract' && (
        <>
          <AssignmentsSection api={api} employee={employee} isGeneral={isGeneral} />
          <ContractsSection api={api} project={project} employee={employee} onChange={load} />
        </>
      )}

      {tab === 'socialSecurity' && (
        <SocialSecuritySection api={api} employee={employee} onChange={load} />
      )}

      {tab === 'payroll' && (
        <>
          {IS_NOMINA_ELIGIBLE(employee.contractType) ? (
            <LeavesSection api={api} employee={employee} />
          ) : (
            <Card title={t('personnel.detail.leaves.title')}>
              <p className="text-sm text-gray-500">{t('personnel.detail.payments.notEligible')}</p>
            </Card>
          )}
          {IS_NOMINA_ELIGIBLE(employee.contractType) ? (
            <DeductionsSection api={api} employee={employee} />
          ) : (
            <Card title={t('personnel.detail.deductions.title')}>
              <p className="text-sm text-gray-500">{t('personnel.detail.payments.notEligible')}</p>
            </Card>
          )}
          {IS_NOMINA_ELIGIBLE(employee.contractType) ? (
            <PaymentsSection api={api} employee={employee} onChange={load} />
          ) : (
            <Card title={t('personnel.detail.payments.title')}>
              <p className="text-sm text-gray-500">{t('personnel.detail.payments.notEligible')}</p>
            </Card>
          )}
        </>
      )}

      {tab === 'severance' && (
        IS_LABORAL(employee.contractType) ? (
          employee.status === 'activo' ? (
            <SeveranceSection api={api} employee={employee} onChange={load} />
          ) : (
            <SeveranceSummary api={api} employee={employee} onChange={load} />
          )
        ) : (
          <Card title={t('personnel.detail.severance.title')}>
            <p className="text-sm text-gray-500">{t('personnel.detail.severance.notEligible')}</p>
          </Card>
        )
      )}

      {tab === 'hseq' && (
        <Can module="hseq" action="view">
          <HseqRecordsSection projectId={projectId} employeeId={employee.id} lockEmployee title={t('personnel.detail.hseq.title')} />
        </Can>
      )}
    </div>
  );
}

const NEEDS_END_DATE = new Set(['termino_fijo', 'aprendizaje', 'prestacion_servicios', 'subcontratista_natural', 'subcontratista_juridica']);
const IS_SUBCONTRATISTA_JURIDICA = (t) => t === 'subcontratista_juridica';
const IS_LABORAL = (t) => ['obra_labor', 'termino_fijo', 'termino_indefinido'].includes(t);
// Nómina (salario mensual + posible auxilio de transporte) sí aplica a aprendizaje (apoyo de
// sostenimiento mensual) además de los contratos laborales — pero NO a prestación de servicios ni
// subcontratación, cuyo salaryValue es el valor TOTAL del contrato/honorarios, no mensual. Ver
// NOMINA_ELIGIBLE_TYPES en backend/contractTemplates.js para el detalle legal completo.
const IS_NOMINA_ELIGIBLE = (t) => IS_LABORAL(t) || t === 'aprendizaje';
// Para estos tipos, salaryValue YA es el valor total del contrato: el campo se etiqueta distinto y
// no tiene sentido calcularle "valor total = salario x días" (ver ContractValueHelper más abajo).
const IS_TOTAL_CONTRACT_VALUE = (t) => ['prestacion_servicios', 'subcontratista_natural', 'subcontratista_juridica'].includes(t);

// % de expediente completo (encabezado fijo, ver la especificación) — campos que en la práctica se
// piden para cualquier trabajador activo, sea cual sea su tipo de contrato; no incluye los que solo
// aplican a algunos (p. ej. pensión no aplica a aprendizaje). Cálculo solo en el cliente a partir de
// lo que ya trae la ficha (employee), sin llamada aparte al backend.
const COMPLETENESS_FIELDS = [
  'documentType', 'documentNumber', 'address', 'city', 'phone', 'email',
  'epsName', 'arlName', 'cedulaFilePath', 'emergencyContactName', 'emergencyContactPhone',
  'bankAccountNumber', 'birthDate',
];
function computeCompleteness(employee) {
  const filled = COMPLETENESS_FIELDS.filter((f) => employee[f] !== null && employee[f] !== undefined && employee[f] !== '').length;
  return Math.round((filled / COMPLETENESS_FIELDS.length) * 100);
}

// Requisitos heredados del cargo del catálogo (Fase 1e, "heredados en la asignación") — lo arma
// employeeController.js#get en positionRequirementsChecklist comparando contra EmployeeCertification.
// EPP no se marca cumplido/no-cumplido acá: su entrega se registra en HSEQ, no en Personal.
function PositionRequirementsCard({ checklist }) {
  const { t } = useTranslation();
  const groups = [
    { key: 'exams', label: t('personnel.positions.requiredExams'), items: checklist.exams },
    { key: 'courses', label: t('personnel.positions.requiredCourses'), items: checklist.courses },
    { key: 'documents', label: t('personnel.positions.requiredDocuments'), items: checklist.documents },
    { key: 'epp', label: t('personnel.positions.requiredEpp'), items: checklist.epp },
  ].filter((g) => g.items.length);
  if (!groups.length) return null;
  return (
    <Card title={t('personnel.positions.inheritedRequirements')}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
        {groups.map((g) => (
          <div key={g.key}>
            <div className="text-gray-500 mb-1">{g.label}</div>
            <ul className="space-y-1">
              {g.items.map((item, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  {item.met === null ? <Badge color="gray">{t('personnel.positions.seeHseq')}</Badge> : <Badge color={item.met ? 'green' : 'red'}>{item.met ? t('personnel.positions.met') : t('personnel.positions.pending')}</Badge>}
                  <span>{item.name}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}

function BasicDataSection({ api, employee, onChange }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [cedulaFile, setCedulaFile] = useState(null);
  const [contractTypes, setContractTypes] = useState([]);
  const [laborParams, setLaborParams] = useState(null);
  const [positions, setPositions] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => { employeeContractsApi.contractTypes().then(setContractTypes); }, []);
  useEffect(() => { laborParamsApi.current().then(setLaborParams).catch(() => {}); }, []);
  useEffect(() => { positionsApi.list().then(setPositions); }, []);

  const startEdit = () => {
    setForm({
      name: employee.name || '', entryDate: employee.entryDate || '',
      position: employee.position || '', positionId: employee.positionId || '', salaryValue: employee.salaryValue || '', dedicationHours: employee.dedicationHours || '',
      documentType: employee.documentType || '', documentNumber: employee.documentNumber || '',
      address: employee.address || '', city: employee.city || '', phone: employee.phone || '', email: employee.email || '', nationality: employee.nationality || 'Colombiana',
      contractType: employee.contractType || '', contractObject: employee.contractObject || '', contractEndDate: employee.contractEndDate || '',
      epsName: employee.epsName || '', pensionFundName: employee.pensionFundName || '', arlName: employee.arlName || '',
      subcontractorLegalName: employee.subcontractorLegalName || '', subcontractorNit: employee.subcontractorNit || '', subcontractorLegalRep: employee.subcontractorLegalRep || '',
    });
    setError('');
    setEditing(true);
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.employees.update(employee.id, form);
      if (cedulaFile) {
        const fd = new FormData();
        fd.append('file', cedulaFile);
        await api.employees.uploadCedula(employee.id, fd);
        setCedulaFile(null);
      }
      setEditing(false);
      onChange();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const contractTypeLabel = contractTypes.find((ct) => ct.value === employee.contractType)?.label;

  return (
    <Card title={t('personnel.detail.basicData')} actions={
      <Can module="personal" action="edit">
        <Button variant="secondary" onClick={() => (editing ? setEditing(false) : startEdit())}>
          {editing ? t('common.cancel') : t('common.edit')}
        </Button>
      </Can>
    }>
      {!editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-sm">
          <div><span className="text-gray-500">{t('personnel.detail.position')}:</span> {employee.position}</div>
          <div><span className="text-gray-500">{t('personnel.positions.catalogPosition')}:</span> {employee.positionCatalog?.name || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.entry')}:</span> {formatDate(employee.entryDate)}</div>
          <div><span className="text-gray-500">{t('personnel.detail.exit')}:</span> {formatDate(employee.exitDate) || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.salary')}:</span> {money(employee.salaryValue)}</div>
          <div><span className="text-gray-500">{t('personnel.detail.dedication')}:</span> {employee.dedicationHours || '-'} h</div>
          <div><span className="text-gray-500">{t('personnel.detail.contract')}:</span> {employee.contractFilePath ? <a className="text-blue-600 hover:underline" href={fileUrl(employee.contractFilePath)} target="_blank" rel="noreferrer">{t('common.view')}</a> : '-'}</div>
          <div><span className="text-gray-500">{t('personnel.contract.type')}:</span> {contractTypeLabel || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.documentType')}:</span> {employee.documentType ? `${employee.documentType} ${employee.documentNumber || ''}` : '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.address')}:</span> {employee.address || '-'}{employee.city ? `, ${employee.city}` : ''}</div>
          <div><span className="text-gray-500">{t('personnel.detail.phone')}:</span> {employee.phone || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.email')}:</span> {employee.email || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.nationality')}:</span> {employee.nationality || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.eps')}:</span> {employee.epsName || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.pensionFund')}:</span> {employee.pensionFundName || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.arl')}:</span> {employee.arlName || '-'}</div>
          <div><span className="text-gray-500">{t('personnel.detail.cedula')}:</span> {employee.cedulaFilePath ? <a className="text-blue-600 hover:underline" href={fileUrl(employee.cedulaFilePath)} target="_blank" rel="noreferrer">{t('common.view')}</a> : '-'}</div>
          {IS_SUBCONTRATISTA_JURIDICA(employee.contractType) && (
            <>
              <div><span className="text-gray-500">{t('personnel.contract.subcontractorLegalName')}:</span> {employee.subcontractorLegalName || '-'}</div>
              <div><span className="text-gray-500">{t('personnel.contract.subcontractorNit')}:</span> {employee.subcontractorNit || '-'}</div>
              <div><span className="text-gray-500">{t('personnel.contract.subcontractorLegalRep')}:</span> {employee.subcontractorLegalRep || '-'}</div>
            </>
          )}
          {employee.contractObject && <div className="col-span-full"><span className="text-gray-500">{t('personnel.contract.object')}:</span> {employee.contractObject}</div>}
        </div>
      ) : (
        <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Input label={t('personnel.list.name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Input label={t('personnel.list.entryDate')} type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} required />
          <Input label={t('personnel.detail.position')} value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
          <Select label={t('personnel.positions.catalogPosition')} value={form.positionId} onChange={(e) => setForm({ ...form, positionId: e.target.value })}>
            <option value="">{t('personnel.positions.noCatalogPosition')}</option>
            {positions.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Input
            label={IS_TOTAL_CONTRACT_VALUE(form.contractType) ? t('personnel.list.totalContractValue') : t('personnel.list.salaryBase')}
            type="number" min="0" step="0.01" value={form.salaryValue} onChange={(e) => setForm({ ...form, salaryValue: e.target.value })}
          />
          <Input label={t('personnel.detail.dedication')} type="number" min="0" step="0.01" value={form.dedicationHours} onChange={(e) => setForm({ ...form, dedicationHours: e.target.value })} />
          <ContractValueHelper
            laborParams={laborParams}
            previewFn={(data) => api.employees.previewContractValue(data)}
            salaryValue={form.salaryValue}
            entryDate={form.entryDate}
            contractEndDate={form.contractEndDate}
            showRange={NEEDS_END_DATE.has(form.contractType) && IS_NOMINA_ELIGIBLE(form.contractType)}
          />

          <Select label={t('personnel.contract.type')} value={form.contractType} onChange={(e) => setForm({ ...form, contractType: e.target.value })}>
            <option value="">{t('personnel.contract.selectType')}</option>
            {contractTypes.map((ct) => <option key={ct.value} value={ct.value}>{ct.label}</option>)}
          </Select>
          <Select label={t('personnel.detail.documentType')} value={form.documentType} onChange={(e) => setForm({ ...form, documentType: e.target.value })}>
            <option value="">-</option>
            <option value="CC">{t('personnel.detail.documentTypes.CC')}</option>
            <option value="CE">{t('personnel.detail.documentTypes.CE')}</option>
            <option value="PASAPORTE">{t('personnel.detail.documentTypes.PASAPORTE')}</option>
            <option value="PEP">{t('personnel.detail.documentTypes.PEP')}</option>
          </Select>
          <Input label={t('personnel.detail.documentNumber')} value={form.documentNumber} onChange={(e) => setForm({ ...form, documentNumber: e.target.value })} />

          <Input label={t('personnel.detail.address')} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <Input label={t('personnel.detail.city')} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          <Input label={t('personnel.detail.phone')} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label={t('personnel.detail.email')} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder={t('personnel.detail.emailPlaceholder')} />
          <Input label={t('personnel.detail.nationality')} value={form.nationality} onChange={(e) => setForm({ ...form, nationality: e.target.value })} />

          <Input label={t('personnel.contract.object')} value={form.contractObject} onChange={(e) => setForm({ ...form, contractObject: e.target.value })} className="lg:col-span-2" />
          {NEEDS_END_DATE.has(form.contractType) && (
            <Input label={t('personnel.contract.endDate')} type="date" value={form.contractEndDate} onChange={(e) => setForm({ ...form, contractEndDate: e.target.value })} />
          )}

          {(IS_LABORAL(form.contractType) || form.contractType === 'aprendizaje') && (
            <>
              <ProviderSelect type="eps" label={t('personnel.detail.eps')} value={form.epsName} onChange={(v) => setForm({ ...form, epsName: v })} />
              {form.contractType !== 'aprendizaje' && (
                <ProviderSelect type="pension" label={t('personnel.detail.pensionFund')} value={form.pensionFundName} onChange={(v) => setForm({ ...form, pensionFundName: v })} />
              )}
              <ProviderSelect type="arl" label={t('personnel.detail.arl')} value={form.arlName} onChange={(v) => setForm({ ...form, arlName: v })} />
            </>
          )}
          {form.contractType === 'subcontratista_natural' && (
            <ProviderSelect type="arl" label={t('personnel.detail.arl')} value={form.arlName} onChange={(v) => setForm({ ...form, arlName: v })} />
          )}

          {IS_SUBCONTRATISTA_JURIDICA(form.contractType) && (
            <>
              <Input label={t('personnel.contract.subcontractorLegalName')} value={form.subcontractorLegalName} onChange={(e) => setForm({ ...form, subcontractorLegalName: e.target.value })} />
              <Input label={t('personnel.contract.subcontractorNit')} value={form.subcontractorNit} onChange={(e) => setForm({ ...form, subcontractorNit: e.target.value })} />
              <Input label={t('personnel.contract.subcontractorLegalRep')} value={form.subcontractorLegalRep} onChange={(e) => setForm({ ...form, subcontractorLegalRep: e.target.value })} />
            </>
          )}

          <Input label={t('personnel.detail.cedula')} type="file" onChange={(e) => setCedulaFile(e.target.files[0])} />

          <Button type="submit" className="col-span-full">{t('common.save')}</Button>
          <div className="col-span-full"><ErrorText>{error}</ErrorText></div>
        </form>
      )}
    </Card>
  );
}

const GENDER_OPTIONS = ['masculino', 'femenino', 'otro'];
const MARITAL_STATUS_OPTIONS = ['soltero', 'casado', 'union_libre', 'separado', 'viudo'];
const EDUCATION_LEVEL_OPTIONS = ['primaria', 'bachillerato', 'tecnico', 'tecnologo', 'pregrado', 'posgrado'];
const emptyBeneficiary = { name: '', relationship: '', birthDate: '' };

// Expediente 360° (Fase 1d, ver la especificación): datos personales adicionales a los de
// BasicDataSection (contacto de emergencia, núcleo familiar, cuenta bancaria, tallas, formación/
// experiencia) + autorización de tratamiento de datos (Ley 1581 de 2012). Todo opcional/nullable:
// nada de esto existía antes, así que ningún trabajador queda "incompleto" por no tenerlo aún.
function PersonalFileSection({ api, employee, onChange }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  const startEdit = () => {
    setForm({
      emergencyContactName: employee.emergencyContactName || '', emergencyContactPhone: employee.emergencyContactPhone || '', emergencyContactRelationship: employee.emergencyContactRelationship || '',
      birthDate: employee.birthDate || '', gender: employee.gender || '', maritalStatus: employee.maritalStatus || '', educationLevel: employee.educationLevel || '',
      bankName: employee.bankName || '', bankAccountType: employee.bankAccountType || '', bankAccountNumber: employee.bankAccountNumber || '',
      clothingSize: employee.clothingSize || '', shoeSize: employee.shoeSize || '',
      education: employee.education || '', experience: employee.experience || '',
      beneficiaries: employee.beneficiaries?.length ? employee.beneficiaries : [],
      dataProcessingAuthorized: employee.dataProcessingAuthorized || false,
    });
    setError('');
    setEditing(true);
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.employees.update(employee.id, form);
      setEditing(false);
      onChange();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const addBeneficiary = () => setForm({ ...form, beneficiaries: [...form.beneficiaries, { ...emptyBeneficiary }] });
  const updateBeneficiary = (i, field, value) => {
    const next = [...form.beneficiaries];
    next[i] = { ...next[i], [field]: value };
    setForm({ ...form, beneficiaries: next });
  };
  const removeBeneficiary = (i) => setForm({ ...form, beneficiaries: form.beneficiaries.filter((_, idx) => idx !== i) });

  return (
    <Card title={t('personnel.detail.personalFile.title')} actions={
      <Can module="personal" action="edit">
        <Button variant="secondary" onClick={() => (editing ? setEditing(false) : startEdit())}>
          {editing ? t('common.cancel') : t('common.edit')}
        </Button>
      </Can>
    }>
      {!editing ? (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div><span className="text-gray-500">{t('personnel.detail.personalFile.emergencyContact')}:</span> {employee.emergencyContactName || '-'}{employee.emergencyContactPhone ? ` (${employee.emergencyContactPhone})` : ''}</div>
            <div><span className="text-gray-500">{t('personnel.detail.personalFile.emergencyContactRelationship')}:</span> {employee.emergencyContactRelationship || '-'}</div>
            <div><span className="text-gray-500">{t('personnel.detail.personalFile.birthDate')}:</span> {formatDate(employee.birthDate) || '-'}</div>
            <div><span className="text-gray-500">{t('personnel.detail.personalFile.gender')}:</span> {employee.gender ? t(`personnel.detail.personalFile.genderOptions.${employee.gender}`, employee.gender) : '-'}</div>
            <div><span className="text-gray-500">{t('personnel.detail.personalFile.maritalStatus')}:</span> {employee.maritalStatus ? t(`personnel.detail.personalFile.maritalStatusOptions.${employee.maritalStatus}`, employee.maritalStatus) : '-'}</div>
            <div><span className="text-gray-500">{t('personnel.detail.personalFile.educationLevel')}:</span> {employee.educationLevel ? t(`personnel.detail.personalFile.educationLevelOptions.${employee.educationLevel}`, employee.educationLevel) : '-'}</div>
            <div><span className="text-gray-500">{t('personnel.detail.personalFile.bankAccount')}:</span> {employee.bankName ? `${employee.bankName} — ${employee.bankAccountType ? t(`personnel.detail.personalFile.bankAccountTypeOptions.${employee.bankAccountType}`) : ''} ${employee.bankAccountNumber || ''}` : '-'}</div>
            <div><span className="text-gray-500">{t('personnel.detail.personalFile.sizes')}:</span> {employee.clothingSize || employee.shoeSize ? `${employee.clothingSize || '-'} / ${employee.shoeSize || '-'}` : '-'}</div>
          </div>
          {employee.education && <div><span className="text-gray-500">{t('personnel.detail.personalFile.education')}:</span> {employee.education}</div>}
          {employee.experience && <div><span className="text-gray-500">{t('personnel.detail.personalFile.experience')}:</span> {employee.experience}</div>}
          <div>
            <span className="text-gray-500 block mb-1">{t('personnel.detail.personalFile.beneficiaries')}:</span>
            {employee.beneficiaries?.length ? (
              <ul className="list-disc pl-5">
                {employee.beneficiaries.map((b, i) => (
                  <li key={i}>{b.name} {b.relationship ? `— ${b.relationship}` : ''} {b.birthDate ? `(${formatDate(b.birthDate)})` : ''}</li>
                ))}
              </ul>
            ) : <span className="text-gray-400">{t('common.noResults')}</span>}
          </div>
          <div className="flex items-center gap-2 pt-2 border-t">
            <Badge color={employee.dataProcessingAuthorized ? 'green' : 'gray'}>
              {employee.dataProcessingAuthorized ? t('personnel.detail.personalFile.dataAuthorized') : t('personnel.detail.personalFile.dataNotAuthorized')}
            </Badge>
            {employee.dataProcessingAuthorized && employee.dataProcessingAuthorizedAt && (
              <span className="text-xs text-gray-500">{t('personnel.detail.personalFile.dataAuthorizedAt')}: {formatDate(employee.dataProcessingAuthorizedAt)}</span>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <Input label={t('personnel.detail.personalFile.emergencyContact')} value={form.emergencyContactName} onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} />
            <Input label={t('personnel.detail.phone')} value={form.emergencyContactPhone} onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })} />
            <Input label={t('personnel.detail.personalFile.emergencyContactRelationship')} value={form.emergencyContactRelationship} onChange={(e) => setForm({ ...form, emergencyContactRelationship: e.target.value })} />
            <Input label={t('personnel.detail.personalFile.birthDate')} type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
            <Select label={t('personnel.detail.personalFile.gender')} value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="">-</option>
              {GENDER_OPTIONS.map((g) => <option key={g} value={g}>{t(`personnel.detail.personalFile.genderOptions.${g}`)}</option>)}
            </Select>
            <Select label={t('personnel.detail.personalFile.maritalStatus')} value={form.maritalStatus} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })}>
              <option value="">-</option>
              {MARITAL_STATUS_OPTIONS.map((m) => <option key={m} value={m}>{t(`personnel.detail.personalFile.maritalStatusOptions.${m}`)}</option>)}
            </Select>
            <Select label={t('personnel.detail.personalFile.educationLevel')} value={form.educationLevel} onChange={(e) => setForm({ ...form, educationLevel: e.target.value })}>
              <option value="">-</option>
              {EDUCATION_LEVEL_OPTIONS.map((lvl) => <option key={lvl} value={lvl}>{t(`personnel.detail.personalFile.educationLevelOptions.${lvl}`)}</option>)}
            </Select>
            <Input label={t('personnel.detail.personalFile.bankName')} value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} />
            <Select label={t('personnel.detail.personalFile.bankAccountType')} value={form.bankAccountType} onChange={(e) => setForm({ ...form, bankAccountType: e.target.value })}>
              <option value="">-</option>
              <option value="ahorros">{t('personnel.detail.personalFile.bankAccountTypeOptions.ahorros')}</option>
              <option value="corriente">{t('personnel.detail.personalFile.bankAccountTypeOptions.corriente')}</option>
            </Select>
            <Input label={t('personnel.detail.personalFile.bankAccountNumber')} value={form.bankAccountNumber} onChange={(e) => setForm({ ...form, bankAccountNumber: e.target.value })} />
            <Input label={t('personnel.detail.personalFile.clothingSize')} value={form.clothingSize} onChange={(e) => setForm({ ...form, clothingSize: e.target.value })} />
            <Input label={t('personnel.detail.personalFile.shoeSize')} value={form.shoeSize} onChange={(e) => setForm({ ...form, shoeSize: e.target.value })} />
          </div>
          <label className="block text-sm">
            <span className="text-gray-700">{t('personnel.detail.personalFile.education')}</span>
            <textarea className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm" rows={2} value={form.education} onChange={(e) => setForm({ ...form, education: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="text-gray-700">{t('personnel.detail.personalFile.experience')}</span>
            <textarea className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm" rows={2} value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })} />
          </label>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm text-gray-700">{t('personnel.detail.personalFile.beneficiaries')}</span>
              <Button type="button" variant="secondary" onClick={addBeneficiary}>{t('common.add', '+ Agregar')}</Button>
            </div>
            {form.beneficiaries.map((b, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-2 items-end">
                <Input label={t('personnel.list.name')} value={b.name} onChange={(e) => updateBeneficiary(i, 'name', e.target.value)} />
                <Input label={t('personnel.detail.personalFile.emergencyContactRelationship')} value={b.relationship} onChange={(e) => updateBeneficiary(i, 'relationship', e.target.value)} />
                <Input label={t('personnel.detail.personalFile.birthDate')} type="date" value={b.birthDate} onChange={(e) => updateBeneficiary(i, 'birthDate', e.target.value)} />
                <Button type="button" variant="danger" onClick={() => removeBeneficiary(i)}>{t('common.remove')}</Button>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2 text-sm pt-2 border-t">
            <input type="checkbox" checked={form.dataProcessingAuthorized} onChange={(e) => setForm({ ...form, dataProcessingAuthorized: e.target.checked })} />
            {t('personnel.detail.personalFile.dataAuthorizationCheckbox')}
          </label>

          <Button type="submit">{t('common.save')}</Button>
          <ErrorText>{error}</ErrorText>
        </form>
      )}
    </Card>
  );
}

// Licencias/cursos con vencimiento (alturas, CONTE, licencia de conducción, etc.) — ver
// models/EmployeeCertification.js. Semáforo igual al del Tablero de Personal: rojo si ya venció,
// amarillo si vence en <=30 días.
function CertificationsSection({ api, employee }) {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', issueDate: '', expiryDate: '', notes: '' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');

  const load = () => api.certifications.list(employee.id).then(setItems);
  useEffect(() => { load(); }, [employee.id]);

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) { setError(t('personnel.detail.certifications.nameRequired')); return; }
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => { if (v) fd.append(k, v); });
      if (file) fd.append('file', file);
      await api.certifications.create(employee.id, fd);
      setForm({ name: '', issueDate: '', expiryDate: '', notes: '' });
      setFile(null);
      setAdding(false);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const remove = async (id) => {
    if (!window.confirm(t('common.delete') + '?')) return;
    await api.certifications.remove(employee.id, id);
    load();
  };

  const expiryBadge = (expiryDate) => {
    if (!expiryDate) return null;
    const days = Math.round((new Date(expiryDate) - new Date()) / 86400000);
    if (days < 0) return <Badge color="red">{t('personnel.detail.certifications.expired')}</Badge>;
    if (days <= 30) return <Badge color="yellow">{t('personnel.detail.certifications.expiresIn', { count: days })}</Badge>;
    return null;
  };

  return (
    <Card title={t('personnel.detail.certifications.title')} actions={
      <Can module="personal" action="edit">
        <Button variant="secondary" onClick={() => setAdding(!adding)}>{adding ? t('common.cancel') : t('common.add', '+ Agregar')}</Button>
      </Can>
    }>
      {adding && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4 pb-4 border-b">
          <Input label={t('personnel.detail.certifications.name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Input label={t('personnel.detail.certifications.issueDate')} type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} />
          <Input label={t('personnel.detail.certifications.expiryDate')} type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
          <Input label={t('personnel.detail.certifications.file')} type="file" onChange={(e) => setFile(e.target.files[0])} />
          <Input label={t('common.notes', 'Notas')} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="lg:col-span-3" />
          <Button type="submit" disabled={submitting}>{t('common.save')}</Button>
          <div className="col-span-full"><ErrorText>{error}</ErrorText></div>
        </form>
      )}
      {items.length ? (
        <Table columns={[t('personnel.detail.certifications.name'), t('personnel.detail.certifications.issueDate'), t('personnel.detail.certifications.expiryDate'), '', t('common.actions')]}>
          {items.map((c) => (
            <tr key={c.id}>
              <td className="px-3 py-2">{c.name}</td>
              <td className="px-3 py-2">{formatDate(c.issueDate) || '-'}</td>
              <td className="px-3 py-2">{formatDate(c.expiryDate) || '-'}</td>
              <td className="px-3 py-2">{expiryBadge(c.expiryDate)}</td>
              <td className="px-3 py-2 text-right space-x-2">
                {c.filePath && <a className="text-blue-600 hover:underline" href={fileUrl(c.filePath)} target="_blank" rel="noreferrer">{t('common.view')}</a>}
                <Can module="personal" action="delete">
                  <button type="button" className="text-red-600 hover:underline" onClick={() => remove(c.id)}>{t('common.delete')}</button>
                </Can>
              </td>
            </tr>
          ))}
        </Table>
      ) : <p className="text-sm text-gray-500">{t('common.noResults')}</p>}
    </Card>
  );
}

const emptyExternalForm = { contractType: '', startDate: '', endDate: '', salaryValue: '', alreadySigned: false, notes: '' };
const EXTERNAL_SCAN_FIELDS = ['contractType', 'startDate', 'endDate', 'salaryValue'];
const onlyDigits = (s) => String(s || '').replace(/\D/g, '');

function ContractsSection({ api, project, employee, onChange }) {
  const { t } = useTranslation();
  const [docs, setDocs] = useState([]);
  const [contractTypes, setContractTypes] = useState([]);
  const [error, setError] = useState('');
  const [missingFields, setMissingFields] = useState([]);
  const [otrosiForm, setOtrosiForm] = useState({ newContractObject: '', newEndDate: '', newSalaryValue: '' });
  const [showOtrosi, setShowOtrosi] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [sendingSignatureId, setSendingSignatureId] = useState(null);
  const [signatureNotes, setSignatureNotes] = useState({});

  // Si el trabajador tiene varias asignaciones activas, el backend rechaza generar/subir un
  // contrato sin saber a cuál corresponde (ver employeeContractController.js#resolveContractAssignment)
  // y devuelve la lista para elegir — se guarda acá y se reintenta la MISMA acción con assignmentId.
  const [assignmentChoices, setAssignmentChoices] = useState(null);
  const [chosenAssignmentId, setChosenAssignmentId] = useState('');
  const [pendingAction, setPendingAction] = useState(null);
  const handleAssignmentAmbiguity = (err, action) => {
    const choices = err?.response?.data?.details?.assignments;
    if (choices && choices.length) {
      setAssignmentChoices(choices);
      setPendingAction(action);
      return true;
    }
    return false;
  };

  // --- Subir contrato externo (segunda opción de "Generar contrato") ---
  const [showExternalForm, setShowExternalForm] = useState(false);
  const [externalForm, setExternalForm] = useState(emptyExternalForm);
  const [externalFile, setExternalFile] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState('');
  const [uncertainFields, setUncertainFields] = useState(new Set());
  const [personMismatchWarning, setPersonMismatchWarning] = useState('');
  const [salaryMismatch, setSalaryMismatch] = useState(null); // { scanned, current } mientras no se resuelve
  const [replacingId, setReplacingId] = useState(null);
  const [replaceFile, setReplaceFile] = useState(null);
  const [replaceSigned, setReplaceSigned] = useState(false);

  const load = () => api.contracts.list(employee.id).then(setDocs);
  useEffect(() => { load(); }, [employee.id]);
  useEffect(() => { employeeContractsApi.contractTypes().then(setContractTypes); }, []);

  const typeLabel = (value) => contractTypes.find((ct) => ct.value === value)?.label || value;

  const [generate, generating] = useSubmitGuard(async () => {
    setError(''); setMissingFields([]);
    try {
      await api.contracts.generate(employee.id, chosenAssignmentId ? { assignmentId: chosenAssignmentId } : undefined);
      setAssignmentChoices(null); setChosenAssignmentId(''); setPendingAction(null);
      load();
    } catch (err) {
      if (handleAssignmentAmbiguity(err, 'generate')) return;
      setError(extractError(err));
      setMissingFields(err?.response?.data?.details?.missingFields || []);
    }
  });

  const resetExternalForm = () => {
    setExternalForm(emptyExternalForm);
    setExternalFile(null);
    setScanNotice('');
    setUncertainFields(new Set());
    setPersonMismatchWarning('');
    setSalaryMismatch(null);
  };

  const startExternal = () => {
    setShowOtrosi(false);
    resetExternalForm();
    setError('');
    setShowExternalForm((s) => !s);
  };

  const clearUncertain = (key) => setUncertainFields((prev) => {
    if (!prev.has(key)) return prev;
    const next = new Set(prev);
    next.delete(key);
    return next;
  });

  // .docx no se puede leer con IA (ver aiVisionService.js): se deshabilita el botón para ese
  // formato en vez de dejar que el usuario espere un error — el formulario sigue disponible para
  // llenado manual exactamente igual (ver especificación, "si la lectura falla... sigue disponible").
  const isDocxFile = (file) => file && /\.(docx?|doc)$/i.test(file.name);

  const scanExternalFile = async () => {
    if (!externalFile) return;
    setScanning(true);
    setError('');
    setScanNotice('');
    setPersonMismatchWarning('');
    setSalaryMismatch(null);
    try {
      const fd = new FormData();
      fd.append('file', externalFile);
      const result = await api.contracts.scan(employee.id, fd);

      const uncertain = new Set(EXTERNAL_SCAN_FIELDS.filter((k) => result[k] === null || result[k] === undefined));
      setUncertainFields(uncertain);

      const currentSalary = Number(employee.salaryValue) || null;
      const scannedSalary = result.salaryValue === null || result.salaryValue === undefined ? null : Number(result.salaryValue);
      const salaryDiffers = scannedSalary !== null && currentSalary !== null && scannedSalary !== currentSalary;

      setExternalForm((f) => ({
        ...f,
        contractType: result.contractType && contractTypes.some((ct) => ct.value === result.contractType) ? result.contractType : f.contractType,
        startDate: result.startDate || f.startDate,
        endDate: result.endDate || f.endDate,
        salaryValue: salaryDiffers ? f.salaryValue : (scannedSalary ?? f.salaryValue),
        alreadySigned: result.appearsSigned === true,
      }));

      if (salaryDiffers) setSalaryMismatch({ scanned: scannedSalary, current: currentSalary });

      if (result.personDocumentNumber && employee.documentNumber && onlyDigits(result.personDocumentNumber) !== onlyDigits(employee.documentNumber)) {
        setPersonMismatchWarning(t('personnel.contract.external.documentMismatch', { read: result.personDocumentNumber, expected: employee.documentNumber }));
      } else if (result.personName && employee.name) {
        const firstName = employee.name.trim().split(/\s+/)[0]?.toLowerCase();
        if (firstName && !result.personName.toLowerCase().includes(firstName)) {
          setPersonMismatchWarning(t('personnel.contract.external.nameMismatch', { read: result.personName, expected: employee.name }));
        }
      }

      setScanNotice(t('personnel.contract.external.scanDone'));
    } catch (err) {
      // La lectura con IA es best-effort: si falla (sin configurar, tiempo agotado, documento
      // ilegible), el formulario sigue disponible para llenado manual — nunca se bloquea.
      setError(t('personnel.contract.external.scanFailed', { error: extractError(err) }));
    } finally {
      setScanning(false);
    }
  };

  const [submitExternal, submittingExternal] = useSubmitGuard(async (e) => {
    e?.preventDefault?.();
    setError('');
    if (!externalFile) { setError(t('personnel.contract.external.fileRequired')); return; }
    if (!externalForm.contractType) { setError(t('personnel.contract.external.typeRequired')); return; }
    if (!externalForm.startDate) { setError(t('personnel.contract.external.startDateRequired')); return; }
    try {
      const fd = new FormData();
      fd.append('contractType', externalForm.contractType);
      fd.append('startDate', externalForm.startDate);
      if (externalForm.endDate) fd.append('endDate', externalForm.endDate);
      if (externalForm.salaryValue) fd.append('salaryValue', externalForm.salaryValue);
      fd.append('alreadySigned', String(externalForm.alreadySigned));
      if (externalForm.notes) fd.append('notes', externalForm.notes);
      if (chosenAssignmentId) fd.append('assignmentId', chosenAssignmentId);
      fd.append('file', externalFile);
      await api.contracts.uploadExternal(employee.id, fd);
      setAssignmentChoices(null); setChosenAssignmentId(''); setPendingAction(null);
      resetExternalForm();
      setShowExternalForm(false);
      load();
      onChange();
    } catch (err) {
      if (handleAssignmentAmbiguity(err, 'external')) return;
      setError(extractError(err));
    }
  });

  const startReplace = (doc) => {
    setReplacingId(doc.id);
    setReplaceFile(null);
    setReplaceSigned(doc.signatureStatus === 'firmado');
    setError('');
  };

  const [submitReplace, submittingReplace] = useSubmitGuard(async () => {
    if (!replaceFile) { setError(t('personnel.contract.external.fileRequired')); return; }
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', replaceFile);
      fd.append('alreadySigned', String(replaceSigned));
      await api.contracts.replaceFile(employee.id, replacingId, fd);
      setReplacingId(null);
      setReplaceFile(null);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const [submitOtrosi, submittingOtrosi] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    const last = docs[docs.length - 1];
    if (!last) return;
    try {
      const payload = {};
      if (otrosiForm.newContractObject) payload.newContractObject = otrosiForm.newContractObject;
      if (otrosiForm.newEndDate) payload.newEndDate = otrosiForm.newEndDate;
      if (otrosiForm.newSalaryValue) payload.newSalaryValue = otrosiForm.newSalaryValue;
      await api.contracts.generateOtrosi(employee.id, last.id, payload);
      setOtrosiForm({ newContractObject: '', newEndDate: '', newSalaryValue: '' });
      setShowOtrosi(false);
      load();
      onChange();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const sendSignature = async (doc) => {
    setSendingSignatureId(doc.id);
    setSignatureNotes((n) => ({ ...n, [doc.id]: null }));
    try {
      const res = await api.contracts.requestSignature(employee.id, doc.id);
      setSignatureNotes((n) => ({
        ...n,
        [doc.id]: res.emailSent
          ? { text: t('personnel.contract.signatureSent'), isError: false }
          : { text: t('personnel.contract.signatureEmailFailed', { link: res.signUrl }), isError: true, link: res.signUrl },
      }));
      load();
    } catch (err) {
      setSignatureNotes((n) => ({ ...n, [doc.id]: { text: extractError(err), isError: true } }));
    } finally {
      setSendingSignatureId(null);
    }
  };

  const removeDoc = async (doc) => {
    if (!window.confirm(t('personnel.contract.confirmDelete'))) return;
    setError('');
    setDeletingId(doc.id);
    try {
      await api.contracts.remove(employee.id, doc.id);
      load();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Card title={t('personnel.contract.title')} actions={
      <Can module="personal" action="edit">
        <div className="flex gap-2 flex-wrap">
          {employee.contractType === 'obra_labor' && docs.length > 0 && (
            <Button variant="secondary" onClick={() => { setShowExternalForm(false); setShowOtrosi((s) => !s); }}>{showOtrosi ? t('common.cancel') : t('personnel.contract.newOtrosi')}</Button>
          )}
          <Button variant="secondary" onClick={startExternal}>{showExternalForm ? t('common.cancel') : t('personnel.contract.external.upload')}</Button>
          <Button onClick={generate} loading={generating}>{generating ? t('personnel.contract.generating') : t('personnel.contract.generate')}</Button>
        </div>
      </Can>
    }>
      <ErrorText>{error}</ErrorText>
      {missingFields.length > 0 && (
        <p className="text-sm text-yellow-700 mb-2">{t('personnel.contract.missingFields')}: {missingFields.join(', ')}</p>
      )}
      {assignmentChoices && (
        <div className="flex flex-wrap items-end gap-3 mb-3 border-b pb-3">
          <Select
            label={t('personnel.contract.chooseAssignment')}
            value={chosenAssignmentId}
            onChange={(e) => setChosenAssignmentId(e.target.value)}
          >
            <option value="">{t('common.selectPlaceholder')}</option>
            {assignmentChoices.map((a) => (
              <option key={a.id} value={a.id}>{a.project ? `${a.project.name}${a.project.contractNumber ? ` (${a.project.contractNumber})` : ''}` : a.projectId}</option>
            ))}
          </Select>
          <Button
            disabled={!chosenAssignmentId}
            onClick={() => (pendingAction === 'generate' ? generate() : submitExternal())}
          >
            {t('common.continue')}
          </Button>
          <Button variant="secondary" onClick={() => { setAssignmentChoices(null); setChosenAssignmentId(''); setPendingAction(null); }}>{t('common.cancel')}</Button>
        </div>
      )}
      {employee.projectId && !project?.contractNumber && (
        <p className="text-xs text-yellow-700 mb-2">{t('contractual.contractNumber.warning')}</p>
      )}
      {showOtrosi && (
        <form onSubmit={submitOtrosi} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3 items-end border-b pb-3">
          <Input label={t('personnel.contract.newObject')} value={otrosiForm.newContractObject} onChange={(e) => setOtrosiForm({ ...otrosiForm, newContractObject: e.target.value })} />
          <Input label={t('personnel.contract.newEndDate')} type="date" value={otrosiForm.newEndDate} onChange={(e) => setOtrosiForm({ ...otrosiForm, newEndDate: e.target.value })} />
          <Input label={t('personnel.contract.newValue')} type="number" min="0" step="0.01" value={otrosiForm.newSalaryValue} onChange={(e) => setOtrosiForm({ ...otrosiForm, newSalaryValue: e.target.value })} />
          <Button type="submit" loading={submittingOtrosi}>{t('personnel.contract.generateOtrosi')}</Button>
        </form>
      )}
      {showExternalForm && (
        <form onSubmit={submitExternal} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4 items-end border-b pb-4">
          <div className="col-span-full grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <Input
              label={t('personnel.contract.external.file')} type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
              onChange={(e) => { setExternalFile(e.target.files[0]); setScanNotice(''); }}
            />
            <Button
              type="button" variant="secondary"
              disabled={!externalFile || scanning || isDocxFile(externalFile)}
              onClick={scanExternalFile}
            >
              {scanning ? t('personnel.contract.external.reading') : t('personnel.contract.external.readAuto')}
            </Button>
          </div>
          {externalFile && isDocxFile(externalFile) && (
            <p className="text-xs text-gray-400 col-span-full">{t('personnel.contract.external.docxNoScan')}</p>
          )}
          {scanNotice && <p className="text-sm text-green-700 col-span-full">{scanNotice}</p>}
          {personMismatchWarning && <p className="text-sm text-yellow-700 col-span-full bg-yellow-50 border border-yellow-200 rounded p-2">⚠ {personMismatchWarning}</p>}
          {salaryMismatch && (
            <div className="col-span-full bg-yellow-50 border border-yellow-200 rounded p-2 text-sm flex items-center gap-3 flex-wrap">
              <span>{t('personnel.contract.external.salaryMismatch', { read: money(salaryMismatch.scanned), current: money(salaryMismatch.current) })}</span>
              <Button type="button" variant="secondary" onClick={() => { setExternalForm((f) => ({ ...f, salaryValue: salaryMismatch.current })); setSalaryMismatch(null); }}>{t('personnel.contract.external.keepCurrent')}</Button>
              <Button type="button" variant="secondary" onClick={() => { setExternalForm((f) => ({ ...f, salaryValue: salaryMismatch.scanned })); setSalaryMismatch(null); }}>{t('personnel.contract.external.useRead')}</Button>
            </div>
          )}

          <Select
            label={t('personnel.contract.type')}
            value={externalForm.contractType}
            onChange={(e) => { setExternalForm({ ...externalForm, contractType: e.target.value }); clearUncertain('contractType'); }}
            className={uncertainFields.has('contractType') ? 'bg-yellow-50 border border-yellow-300 rounded p-1' : ''}
            required
          >
            <option value="">{t('personnel.contract.selectType')}</option>
            {contractTypes.map((ct) => <option key={ct.value} value={ct.value}>{ct.label}</option>)}
          </Select>
          <Input
            label={t('personnel.contract.external.startDate')} type="date" value={externalForm.startDate}
            onChange={(e) => { setExternalForm({ ...externalForm, startDate: e.target.value }); clearUncertain('startDate'); }}
            className={uncertainFields.has('startDate') ? 'bg-yellow-50 border border-yellow-300 rounded p-1' : ''}
            required
          />
          {NEEDS_END_DATE.has(externalForm.contractType) && (
            <Input
              label={t('personnel.contract.external.endDate')} type="date" value={externalForm.endDate}
              onChange={(e) => { setExternalForm({ ...externalForm, endDate: e.target.value }); clearUncertain('endDate'); }}
              className={uncertainFields.has('endDate') ? 'bg-yellow-50 border border-yellow-300 rounded p-1' : ''}
            />
          )}
          <Input
            label={IS_TOTAL_CONTRACT_VALUE(externalForm.contractType) ? t('personnel.list.totalContractValue') : t('personnel.list.salaryBase')}
            type="number" min="0" step="0.01" value={externalForm.salaryValue}
            onChange={(e) => { setExternalForm({ ...externalForm, salaryValue: e.target.value }); clearUncertain('salaryValue'); }}
            className={uncertainFields.has('salaryValue') ? 'bg-yellow-50 border border-yellow-300 rounded p-1' : ''}
          />
          <label className="flex items-center gap-2 text-sm mb-2">
            <input type="checkbox" checked={externalForm.alreadySigned} onChange={(e) => setExternalForm({ ...externalForm, alreadySigned: e.target.checked })} />
            {t('personnel.contract.external.alreadySigned')}
          </label>
          <Input label={t('personnel.contract.external.notes')} value={externalForm.notes} onChange={(e) => setExternalForm({ ...externalForm, notes: e.target.value })} className="lg:col-span-2" />
          <Button type="submit" className="col-span-full" loading={submittingExternal}>{t('personnel.contract.external.save')}</Button>
        </form>
      )}
      <Table columns={[
        t('personnel.contract.table.type'), t('personnel.contract.table.number'), t('personnel.contract.table.from'), t('personnel.contract.table.to'), t('personnel.contract.table.value'),
        t('personnel.contract.table.origin'), t('personnel.contract.table.pdf'), t('personnel.contract.table.docx'), t('personnel.contract.table.original'), t('personnel.contract.table.signature'), '',
      ]}>
        {docs.map((d) => (
          <Fragment key={d.id}>
            <tr className="border-b border-gray-100 align-top">
              <td className="py-1 pr-3">{d.kind === 'otrosi' ? `${t('personnel.contract.otrosiLabel')} ${d.sequenceNumber}` : typeLabel(d.contractType)}</td>
              <td className="py-1 pr-3">{d.contractPrefix ? `${d.contractPrefix}-${d.sequenceNumber}` : d.sequenceNumber}</td>
              <td className="py-1 pr-3">{formatDate(d.effectiveFrom) || '-'}</td>
              <td className="py-1 pr-3">{formatDate(d.effectiveTo) || '-'}</td>
              <td className="py-1 pr-3">{money(d.valueAtIssue)}</td>
              <td className="py-1 pr-3"><Badge color={d.source === 'externo' ? 'blue' : 'gray'}>{t(`personnel.contract.source.${d.source || 'generado'}`)}</Badge></td>
              <td className="py-1 pr-3">{d.pdfFilePath ? <a className="text-blue-600 hover:underline" href={fileUrl(d.pdfFilePath)} target="_blank" rel="noreferrer">PDF</a> : '-'}</td>
              <td className="py-1 pr-3">{d.docxFilePath ? <a className="text-blue-600 hover:underline" href={fileUrl(d.docxFilePath)} target="_blank" rel="noreferrer">Word</a> : '-'}</td>
              <td className="py-1 pr-3">{d.originalFilePath ? <a className="text-blue-600 hover:underline" href={fileUrl(d.originalFilePath)} target="_blank" rel="noreferrer">{t('common.view')}</a> : '-'}</td>
              <td className="py-1 pr-3">
                {d.signatureStatus === 'firmado' ? (
                  <div className="flex flex-col gap-1">
                    <Badge color="green">{t('personnel.contract.signatureStatus.firmado')}</Badge>
                    {d.signedPdfFilePath && (
                      <a className="text-blue-600 hover:underline text-xs" href={fileUrl(d.signedPdfFilePath)} target="_blank" rel="noreferrer">{t('personnel.contract.viewSigned')}</a>
                    )}
                  </div>
                ) : d.signatureStatus === 'pendiente' ? (
                  <Badge color="yellow">{t('personnel.contract.signatureStatus.pendiente')}</Badge>
                ) : (
                  <Badge>{t('personnel.contract.signatureStatus.no_solicitado')}</Badge>
                )}
              </td>
              <td className="py-1 pr-3 text-right whitespace-nowrap">
                <Can module="personal" action="edit">
                  {d.signatureStatus !== 'firmado' && d.pdfFilePath && (
                    <Button variant="secondary" loading={sendingSignatureId === d.id} onClick={() => sendSignature(d)}>
                      {d.signatureStatus === 'pendiente' ? t('personnel.contract.resendSignature') : t('personnel.contract.sendSignature')}
                    </Button>
                  )}
                  {d.source === 'externo' && (
                    <Button variant="secondary" className="ml-2" onClick={() => startReplace(d)}>{t('personnel.contract.external.replaceFile')}</Button>
                  )}
                </Can>
                <Can module="personal" action="delete">
                  <Button variant="danger" className="ml-2" loading={deletingId === d.id} onClick={() => removeDoc(d)}>{t('common.delete')}</Button>
                </Can>
              </td>
            </tr>
            {signatureNotes[d.id] && (
              <tr key={`${d.id}-note`} className="border-b border-gray-100 bg-gray-50">
                <td colSpan={11} className={`py-1 px-3 text-xs ${signatureNotes[d.id].isError ? 'text-yellow-700' : 'text-green-700'}`}>
                  {signatureNotes[d.id].text}
                  {signatureNotes[d.id].link && (
                    <button
                      type="button"
                      className="ml-2 text-blue-600 hover:underline"
                      onClick={() => navigator.clipboard?.writeText(signatureNotes[d.id].link)}
                    >
                      {t('personnel.contract.copyLink')}
                    </button>
                  )}
                </td>
              </tr>
            )}
            {replacingId === d.id && (
              <tr key={`${d.id}-replace`} className="border-b border-gray-100 bg-gray-50">
                <td colSpan={11} className="py-2 px-3">
                  <div className="flex items-end gap-3 flex-wrap">
                    <Input label={t('personnel.contract.external.newFile')} type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={(e) => setReplaceFile(e.target.files[0])} />
                    <label className="flex items-center gap-2 text-sm mb-2">
                      <input type="checkbox" checked={replaceSigned} onChange={(e) => setReplaceSigned(e.target.checked)} />
                      {t('personnel.contract.external.alreadySigned')}
                    </label>
                    <Button loading={submittingReplace} onClick={submitReplace}>{t('common.save')}</Button>
                    <Button variant="secondary" onClick={() => setReplacingId(null)}>{t('common.cancel')}</Button>
                  </div>
                </td>
              </tr>
            )}
          </Fragment>
        ))}
        {docs.length === 0 && <tr><td colSpan={11} className="py-2 text-center text-gray-400">{t('personnel.contract.empty')}</td></tr>}
      </Table>
    </Card>
  );
}

function SocialSecuritySection({ api, employee, onChange }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ type: 'salud', uploadDate: '' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    if (!file) { setError(t('personnel.detail.socialSecurity.missingFile')); return; }
    try {
      const fd = new FormData();
      fd.append('type', form.type);
      fd.append('uploadDate', form.uploadDate || new Date().toISOString().slice(0, 10));
      fd.append('file', file);
      await api.employees.addSocialSecurity(employee.id, fd);
      setFile(null);
      onChange();
    } catch (err) {
      setError(extractError(err));
    }
  });

  return (
    <Card title={t('personnel.detail.socialSecurity.title')}>
      <Can module="personal" action="edit">
        <form onSubmit={submit} className="flex flex-wrap gap-3 items-end mb-3">
          <Select label={t('personnel.detail.socialSecurity.type')} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="salud">{t('personnel.detail.socialSecurity.types.salud')}</option>
            <option value="arl">{t('personnel.detail.socialSecurity.types.arl')}</option>
            <option value="pension">{t('personnel.detail.socialSecurity.types.pension')}</option>
          </Select>
          <Input label={t('personnel.detail.socialSecurity.date')} type="date" value={form.uploadDate} onChange={(e) => setForm({ ...form, uploadDate: e.target.value })} />
          <Input label={t('personnel.detail.socialSecurity.file')} type="file" onChange={(e) => setFile(e.target.files[0])} required />
          <Button type="submit" loading={submitting}>{t('personnel.detail.socialSecurity.attach')}</Button>
        </form>
        <ErrorText>{error}</ErrorText>
      </Can>
      <Table columns={[t('personnel.detail.socialSecurity.table.type'), t('personnel.detail.socialSecurity.table.date'), t('personnel.detail.socialSecurity.table.file')]}>
        {employee.socialSecurityDocuments?.map((d) => (
          <tr key={d.id} className="border-b border-gray-100">
            <td className="py-1 pr-3">{t(`personnel.detail.socialSecurity.types.${d.type}`, d.type)}</td>
            <td className="py-1 pr-3">{formatDate(d.uploadDate)}</td>
            <td className="py-1 pr-3"><a className="text-blue-600 hover:underline" href={fileUrl(d.filePath)} target="_blank" rel="noreferrer">{t('common.view')}</a></td>
          </tr>
        ))}
        {(!employee.socialSecurityDocuments || employee.socialSecurityDocuments.length === 0) && (
          <tr><td colSpan={3} className="py-2 text-center text-gray-400">{t('personnel.detail.socialSecurity.empty')}</td></tr>
        )}
      </Table>
    </Card>
  );
}

const emptyAssignmentForm = { projectId: '', startDate: '', position: '', observations: '' };

// Historial de asignaciones a contratos/proyectos (ver EmployeeAssignment.js/
// employeeAssignmentController.js) — un trabajador puede estar activo en varios a la vez sin que
// esto cambie su vinculación principal (administrativo/de proyecto, editable en BasicDataSection
// más arriba). Desde dentro de un proyecto, "asignar" fija ese proyecto automáticamente (igual que
// crear un trabajador por la ruta anidada); desde el menú principal, hay que elegirlo.
function AssignmentsSection({ api, employee, isGeneral }) {
  const { t } = useTranslation();
  const [assignments, setAssignments] = useState([]);
  const [projects, setProjects] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyAssignmentForm);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ position: '', observations: '' });
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = () => api.assignments.list(employee.id).then(setAssignments);
  useEffect(() => { load(); }, [employee.id]);
  useEffect(() => { if (isGeneral) projectsApi.list().then(setProjects); }, [isGeneral]);

  const startCreate = () => { setForm({ ...emptyAssignmentForm, startDate: new Date().toISOString().slice(0, 10) }); setError(''); setShowForm(true); };

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    try {
      const data = { startDate: form.startDate, position: form.position || undefined, observations: form.observations || undefined };
      if (isGeneral) data.projectId = form.projectId;
      await api.assignments.create(employee.id, data);
      setForm(emptyAssignmentForm);
      setShowForm(false);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const startEdit = (a) => { setEditingId(a.id); setEditForm({ position: a.position || '', observations: a.observations || '' }); };

  const saveEdit = async (a) => {
    setError('');
    setBusyId(a.id);
    try {
      await api.assignments.update(employee.id, a.id, editForm);
      setEditingId(null);
      load();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusyId(null);
    }
  };

  const finalize = async (a) => {
    if (!window.confirm(t('personnel.detail.assignments.confirmFinalize'))) return;
    setError('');
    setBusyId(a.id);
    try {
      await api.assignments.finalize(employee.id, a.id, {});
      load();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (a) => {
    if (!window.confirm(t('personnel.detail.assignments.confirmDelete'))) return;
    setError('');
    setBusyId(a.id);
    try {
      await api.assignments.remove(employee.id, a.id);
      load();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card title={t('personnel.detail.assignments.title')} actions={
      <Can module="personal" action="edit">
        <Button onClick={() => (showForm ? setShowForm(false) : startCreate())}>
          {showForm ? t('common.cancel') : t('personnel.detail.assignments.newAssignment')}
        </Button>
      </Can>
    }>
      <p className="text-sm text-gray-500 mb-3">{t('personnel.detail.assignments.help')}</p>
      {showForm && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4 items-end">
          {isGeneral && (
            <SearchSelect
              label={t('personnel.list.filters.project')}
              options={projects.map((p) => ({ value: p.id, label: p.name }))}
              value={form.projectId}
              onChange={(v) => setForm((f) => ({ ...f, projectId: v }))}
              placeholder={t('common.selectPlaceholder')}
            />
          )}
          <Input label={t('personnel.detail.assignments.startDate')} type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
          <Input label={t('personnel.detail.assignments.position')} value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} placeholder={employee.position} />
          <Input label={t('personnel.detail.assignments.observations')} value={form.observations} onChange={(e) => setForm({ ...form, observations: e.target.value })} className="lg:col-span-2" />
          <Button type="submit" className="col-span-full" loading={submitting} disabled={isGeneral && !form.projectId}>{t('common.save')}</Button>
          <div className="col-span-full"><ErrorText>{error}</ErrorText></div>
        </form>
      )}
      {!showForm && <ErrorText>{error}</ErrorText>}
      <Table columns={[
        t('personnel.detail.assignments.table.project'), t('personnel.detail.assignments.table.position'),
        t('personnel.detail.assignments.table.startDate'), t('personnel.detail.assignments.table.endDate'),
        t('personnel.detail.assignments.table.status'), t('personnel.detail.assignments.table.observations'), '',
      ]}>
        {assignments.map((a) => (
          <tr key={a.id} className="border-b border-gray-100">
            <td className="py-1 pr-3">{a.Project ? `${a.Project.name}${a.Project.contractNumber ? ` (${a.Project.contractNumber})` : ''}` : '-'}</td>
            <td className="py-1 pr-3">
              {editingId === a.id
                ? <Input value={editForm.position} onChange={(e) => setEditForm({ ...editForm, position: e.target.value })} />
                : (a.position || '-')}
            </td>
            <td className="py-1 pr-3">{formatDate(a.startDate)}</td>
            <td className="py-1 pr-3">{a.endDate ? formatDate(a.endDate) : '-'}</td>
            <td className="py-1 pr-3"><Badge color={a.status === 'activo' ? 'green' : 'gray'}>{t(`personnel.detail.assignments.status.${a.status}`)}</Badge></td>
            <td className="py-1 pr-3">
              {editingId === a.id
                ? <Input value={editForm.observations} onChange={(e) => setEditForm({ ...editForm, observations: e.target.value })} />
                : (a.observations || '-')}
            </td>
            <td className="py-1 pr-3 text-right whitespace-nowrap">
              <Can module="personal" action="edit">
                {editingId === a.id ? (
                  <>
                    <button type="button" className="text-blue-600 hover:underline text-xs" disabled={busyId === a.id} onClick={() => saveEdit(a)}>{t('common.save')}</button>
                    <button type="button" className="text-gray-500 hover:underline text-xs ml-2" onClick={() => setEditingId(null)}>{t('common.cancel')}</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="text-blue-600 hover:underline text-xs" onClick={() => startEdit(a)}>{t('common.edit')}</button>
                    {a.status === 'activo' && (
                      <button type="button" className="text-amber-600 hover:underline text-xs ml-2" disabled={busyId === a.id} onClick={() => finalize(a)}>{t('personnel.detail.assignments.finalize')}</button>
                    )}
                  </>
                )}
              </Can>
              <Can module="personal" action="delete">
                <button type="button" className="text-red-600 hover:underline text-xs ml-2" disabled={busyId === a.id} onClick={() => remove(a)}>{t('common.delete')}</button>
              </Can>
            </td>
          </tr>
        ))}
        {assignments.length === 0 && <tr><td colSpan={7} className="py-2 text-center text-gray-400">{t('personnel.detail.assignments.empty')}</td></tr>}
      </Table>
    </Card>
  );
}

const LEAVE_TYPES = ['incapacidad_general', 'incapacidad_laboral', 'vacaciones', 'licencia_remunerada', 'licencia_no_remunerada'];
const IS_INCAPACIDAD = (type) => type === 'incapacidad_general' || type === 'incapacidad_laboral';

const emptyLeaveForm = { type: '', startDate: '', endDate: '', leaveTypeId: '', parentLeaveId: '', notes: '' };

// Novedades de nómina (incapacidades, vacaciones, licencias) — ver EmployeeLeave.js y
// laborCalculations.js en el backend para cómo afectan el cálculo de un período (días no
// trabajados, split empleador/EPS/ARL de una incapacidad, etc.). Solo se muestra para contratos con
// nómina (mismo gate que PaymentsSection): un contrato civil no tiene incapacidades/vacaciones de
// Ley que registrar acá.
function LeavesSection({ api, employee }) {
  const { t } = useTranslation();
  const [leaves, setLeaves] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [balance, setBalance] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyLeaveForm);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  const load = () => {
    api.leaves.list(employee.id).then(setLeaves);
    api.leaves.vacationBalance(employee.id).then(setBalance);
  };
  useEffect(() => { load(); }, [employee.id]);
  useEffect(() => { leaveTypesApi.list().then(setLeaveTypes); }, []);

  const activeLeaveTypes = leaveTypes.filter((lt) => lt.active);
  const incapacidadOptions = leaves.filter((l) => IS_INCAPACIDAD(l.type));

  const startCreate = () => { setForm(emptyLeaveForm); setFile(null); setError(''); setShowForm(true); };

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    try {
      const fd = new FormData();
      fd.append('type', form.type);
      fd.append('startDate', form.startDate);
      fd.append('endDate', form.endDate);
      if (form.type === 'licencia_remunerada' && form.leaveTypeId) fd.append('leaveTypeId', form.leaveTypeId);
      if (IS_INCAPACIDAD(form.type) && form.parentLeaveId) fd.append('parentLeaveId', form.parentLeaveId);
      if (form.notes) fd.append('notes', form.notes);
      if (file) fd.append('file', file);
      await api.leaves.create(employee.id, fd);
      setForm(emptyLeaveForm);
      setFile(null);
      setShowForm(false);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const remove = async (leave) => {
    if (!window.confirm(t('personnel.detail.leaves.confirmDelete'))) return;
    setError('');
    setDeletingId(leave.id);
    try {
      await api.leaves.remove(employee.id, leave.id);
      load();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Card title={t('personnel.detail.leaves.title')} actions={
      <Can module="personal" action="edit">
        <Button onClick={() => (showForm ? setShowForm(false) : startCreate())}>
          {showForm ? t('common.cancel') : t('personnel.detail.leaves.newLeave')}
        </Button>
      </Can>
    }>
      {balance && (
        <div className="flex flex-wrap gap-4 text-sm mb-3 bg-gray-50 border border-gray-200 rounded px-3 py-2">
          <span>{t('personnel.detail.leaves.balance.accrued')}: <strong>{balance.accruedDays}</strong></span>
          <span>{t('personnel.detail.leaves.balance.taken')}: <strong>{balance.takenDays}</strong></span>
          <span>{t('personnel.detail.leaves.balance.pending')}: <strong>{balance.pendingDays}</strong></span>
        </div>
      )}
      {showForm && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4 items-end">
          <Select label={t('personnel.detail.leaves.type')} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value, leaveTypeId: '', parentLeaveId: '' })} required>
            <option value="">{t('common.selectPlaceholder')}</option>
            {LEAVE_TYPES.map((lt) => <option key={lt} value={lt}>{t(`personnel.detail.leaves.types.${lt}`)}</option>)}
          </Select>
          <Input label={t('personnel.detail.leaves.startDate')} type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
          <Input label={t('personnel.detail.leaves.endDate')} type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} required />
          {form.type === 'licencia_remunerada' && (
            <Select label={t('personnel.detail.leaves.leaveType')} value={form.leaveTypeId} onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })} required>
              <option value="">{t('common.selectPlaceholder')}</option>
              {activeLeaveTypes.map((lt) => <option key={lt.id} value={lt.id}>{lt.name}</option>)}
            </Select>
          )}
          {IS_INCAPACIDAD(form.type) && (
            <Select label={t('personnel.detail.leaves.parentLeave')} value={form.parentLeaveId} onChange={(e) => setForm({ ...form, parentLeaveId: e.target.value })}>
              <option value="">{t('personnel.detail.leaves.parentLeaveNone')}</option>
              {incapacidadOptions.map((l) => (
                <option key={l.id} value={l.id}>{t(`personnel.detail.leaves.types.${l.type}`)} {formatDate(l.startDate)} - {formatDate(l.endDate)}</option>
              ))}
            </Select>
          )}
          <Input label={t('personnel.detail.leaves.support')} type="file" onChange={(e) => setFile(e.target.files[0])} />
          <Input label={t('personnel.detail.leaves.notes')} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="lg:col-span-2" />
          <Button type="submit" className="col-span-full" loading={submitting}>{t('common.save')}</Button>
          <div className="col-span-full"><ErrorText>{error}</ErrorText></div>
        </form>
      )}
      {!showForm && <ErrorText>{error}</ErrorText>}
      <Table columns={[t('personnel.detail.leaves.table.type'), t('personnel.detail.leaves.table.startDate'), t('personnel.detail.leaves.table.endDate'), t('personnel.detail.leaves.table.leaveType'), t('personnel.detail.leaves.table.support'), '']}>
        {leaves.map((l) => (
          <tr key={l.id} className="border-b border-gray-100">
            <td className="py-1 pr-3">{t(`personnel.detail.leaves.types.${l.type}`)}</td>
            <td className="py-1 pr-3">{formatDate(l.startDate)}</td>
            <td className="py-1 pr-3">{formatDate(l.endDate)}</td>
            <td className="py-1 pr-3">{l.LeaveType?.name || '-'}</td>
            <td className="py-1 pr-3">{l.supportFilePath ? <a className="text-blue-600 hover:underline" href={fileUrl(l.supportFilePath)} target="_blank" rel="noreferrer">{t('common.view')}</a> : '-'}</td>
            <td className="py-1 pr-3 text-right whitespace-nowrap">
              <Can module="personal" action="delete">
                <Button variant="danger" loading={deletingId === l.id} onClick={() => remove(l)}>{t('common.delete')}</Button>
              </Can>
            </td>
          </tr>
        ))}
        {leaves.length === 0 && <tr><td colSpan={6} className="py-2 text-center text-gray-400">{t('personnel.detail.leaves.empty')}</td></tr>}
      </Table>
    </Card>
  );
}

const DEDUCTION_TYPES = ['prestamo', 'libranza', 'embargo', 'otro'];
const REQUIRES_AUTHORIZATION_FILE = (type) => type === 'prestamo' || type === 'libranza' || type === 'otro';

const emptyDeductionForm = { type: '', concept: '', embargoKind: '', totalAmount: '', installmentAmount: '', startDate: '', notes: '' };

// Otros descuentos de nómina (préstamos/anticipos, libranzas, embargos judiciales, otros
// descuentos autorizados) — ver EmployeeDeduction.js y laborCalculations.js#computeOtherDeductions
// en el backend para cómo se aplican y, en el caso de un embargo, cómo se limita al tope legal.
// Mismo gate que Novedades/Nómina: un contrato civil no tiene estas figuras.
function DeductionsSection({ api, employee }) {
  const { t } = useTranslation();
  const [deductions, setDeductions] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyDeductionForm);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = () => api.deductions.list(employee.id).then(setDeductions);
  useEffect(() => { load(); }, [employee.id]);

  const startCreate = () => { setForm(emptyDeductionForm); setFile(null); setError(''); setShowForm(true); };

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    try {
      const fd = new FormData();
      fd.append('type', form.type);
      fd.append('concept', form.concept);
      if (form.type === 'embargo') fd.append('embargoKind', form.embargoKind);
      if (form.totalAmount) fd.append('totalAmount', form.totalAmount);
      fd.append('installmentAmount', form.installmentAmount);
      if (form.startDate) fd.append('startDate', form.startDate);
      if (form.notes) fd.append('notes', form.notes);
      if (file) fd.append('file', file);
      await api.deductions.create(employee.id, fd);
      setForm(emptyDeductionForm);
      setFile(null);
      setShowForm(false);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const toggleStatus = async (deduction) => {
    setError('');
    setBusyId(deduction.id);
    try {
      await api.deductions.setStatus(employee.id, deduction.id, !deduction.active);
      load();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (deduction) => {
    if (!window.confirm(t('personnel.detail.deductions.confirmDelete'))) return;
    setError('');
    setBusyId(deduction.id);
    try {
      await api.deductions.remove(employee.id, deduction.id);
      load();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card title={t('personnel.detail.deductions.title')} actions={
      <Can module="personal" action="edit">
        <Button onClick={() => (showForm ? setShowForm(false) : startCreate())}>
          {showForm ? t('common.cancel') : t('personnel.detail.deductions.newDeduction')}
        </Button>
      </Can>
    }>
      <p className="text-sm text-gray-500 mb-3">{t('personnel.detail.deductions.help')}</p>
      {showForm && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4 items-end">
          <Select label={t('personnel.detail.deductions.type')} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value, embargoKind: '' })} required>
            <option value="">{t('common.selectPlaceholder')}</option>
            {DEDUCTION_TYPES.map((dt) => <option key={dt} value={dt}>{t(`personnel.detail.deductions.types.${dt}`)}</option>)}
          </Select>
          <Input label={t('personnel.detail.deductions.concept')} value={form.concept} onChange={(e) => setForm({ ...form, concept: e.target.value })} required className="lg:col-span-2" />
          {form.type === 'embargo' && (
            <Select label={t('personnel.detail.deductions.embargoKind')} value={form.embargoKind} onChange={(e) => setForm({ ...form, embargoKind: e.target.value })} required>
              <option value="">{t('common.selectPlaceholder')}</option>
              <option value="ordinario">{t('personnel.detail.deductions.embargoKinds.ordinario')}</option>
              <option value="alimentos">{t('personnel.detail.deductions.embargoKinds.alimentos')}</option>
            </Select>
          )}
          <Input label={t('personnel.detail.deductions.totalAmount')} type="number" min="0" step="0.01" value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} />
          <Input label={t('personnel.detail.deductions.installmentAmount')} type="number" min="0" step="0.01" value={form.installmentAmount} onChange={(e) => setForm({ ...form, installmentAmount: e.target.value })} required />
          <Input label={t('personnel.detail.deductions.startDate')} type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          <Input
            label={REQUIRES_AUTHORIZATION_FILE(form.type) ? t('personnel.detail.deductions.authorizationRequired') : t('personnel.detail.deductions.authorizationOptional')}
            type="file" onChange={(e) => setFile(e.target.files[0])} required={REQUIRES_AUTHORIZATION_FILE(form.type)}
          />
          <Input label={t('personnel.detail.deductions.notes')} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="lg:col-span-2" />
          <Button type="submit" className="col-span-full" loading={submitting}>{t('common.save')}</Button>
          <div className="col-span-full"><ErrorText>{error}</ErrorText></div>
        </form>
      )}
      {!showForm && <ErrorText>{error}</ErrorText>}
      <Table columns={[t('personnel.detail.deductions.table.type'), t('personnel.detail.deductions.table.concept'), t('personnel.detail.deductions.table.installment'), t('personnel.detail.deductions.table.balance'), t('personnel.detail.deductions.table.status'), t('personnel.detail.deductions.table.support'), '']}>
        {deductions.map((d) => (
          <tr key={d.id} className="border-b border-gray-100">
            <td className="py-1 pr-3">{t(`personnel.detail.deductions.types.${d.type}`)}</td>
            <td className="py-1 pr-3">{d.concept}</td>
            <td className="py-1 pr-3">{money(d.installmentAmount)}</td>
            <td className="py-1 pr-3">{d.balance != null ? money(d.balance) : t('personnel.detail.deductions.indefinite')}</td>
            <td className="py-1 pr-3"><Badge color={d.active ? 'green' : 'gray'}>{t(d.active ? 'admin.leaveTypes.active' : 'admin.leaveTypes.inactive')}</Badge></td>
            <td className="py-1 pr-3">{d.authorizationFilePath ? <a className="text-blue-600 hover:underline" href={fileUrl(d.authorizationFilePath)} target="_blank" rel="noreferrer">{t('common.view')}</a> : '-'}</td>
            <td className="py-1 pr-3 text-right whitespace-nowrap">
              <Can module="personal" action="edit">
                <button type="button" className="text-blue-600 hover:underline text-xs" disabled={busyId === d.id} onClick={() => toggleStatus(d)}>
                  {d.active ? t('admin.leaveTypes.deactivate') : t('admin.leaveTypes.activate')}
                </button>
              </Can>
              <Can module="personal" action="delete">
                <button type="button" className="text-red-600 hover:underline text-xs ml-2" disabled={busyId === d.id} onClick={() => remove(d)}>{t('common.delete')}</button>
              </Can>
            </td>
          </tr>
        ))}
        {deductions.length === 0 && <tr><td colSpan={7} className="py-2 text-center text-gray-400">{t('personnel.detail.deductions.empty')}</td></tr>}
      </Table>
    </Card>
  );
}

// Las 7 horas extra/recargos de Ley (ver OVERTIME_TYPES en laborCalculations.js, backend) — mismo
// orden y mismas claves, para que overtimeHours viaje tal cual al payload de preview/confirm.
const OVERTIME_FIELDS = [
  'horaExtraDiurna', 'horaExtraNocturna', 'recargoNocturno', 'recargoDominical',
  'recargoNocturnoDominical', 'horaExtraDiurnaDominical', 'horaExtraNocturnaDominical',
];
const EMPTY_OVERTIME = Object.fromEntries(OVERTIME_FIELDS.map((f) => [f, '']));

// Personal ADMINISTRATIVO (employee.projectId null) exige caja de origen: confirmar su nómina
// genera automáticamente el Gasto administrativo correspondiente (ver payrollController.js#confirm)
// — personal de proyecto sigue funcionando exactamente igual que antes (sin caja, sin Gasto).
function PayrollCalculator({ api, employee, onChange }) {
  const { t } = useTranslation();
  const isAdministrative = !employee.projectId;
  const [form, setForm] = useState({ periodStart: '', periodEnd: '', paymentDate: '', cashBoxId: '', retefuente: '' });
  const [overtime, setOvertime] = useState(EMPTY_OVERTIME);
  const [showOvertime, setShowOvertime] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [cashBoxes, setCashBoxes] = useState([]);

  useEffect(() => { if (isAdministrative) cashBoxesApi.list().then(setCashBoxes); }, [isAdministrative]);
  const cashBoxOptions = cashBoxes.filter((cb) => cb.status === 'activa');

  const buildPayload = () => ({
    ...form,
    overtimeHours: Object.fromEntries(OVERTIME_FIELDS.map((f) => [f, Number(overtime[f]) || 0])),
  });

  const doPreview = async (e) => {
    e.preventDefault();
    setError('');
    setPreview(null);
    try {
      const result = await api.payroll.preview(employee.id, buildPayload());
      setPreview(result);
    } catch (err) {
      setError(extractError(err));
    }
  };

  const [confirm, confirming] = useSubmitGuard(async () => {
    if (isAdministrative && !form.cashBoxId) { setError(t('personnel.detail.payments.payroll.cashBoxRequired')); return; }
    setError('');
    setWarning('');
    try {
      const result = await api.payroll.confirm(employee.id, buildPayload());
      if (result.warning) setWarning(result.warning);
      setPreview(null);
      setForm({ periodStart: '', periodEnd: '', paymentDate: '', cashBoxId: '', retefuente: '' });
      setOvertime(EMPTY_OVERTIME);
      onChange();
    } catch (err) {
      setError(extractError(err));
    }
  });

  return (
    <div className="mb-4 pb-4 border-b">
      <h4 className="font-medium text-sm text-gray-700 mb-2">{t('personnel.detail.payments.payroll.title')}</h4>
      <form onSubmit={doPreview} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3 items-end">
        <Input label={t('personnel.detail.payments.payroll.periodStart')} type="date" value={form.periodStart} onChange={(e) => setForm({ ...form, periodStart: e.target.value })} required />
        <Input label={t('personnel.detail.payments.payroll.periodEnd')} type="date" value={form.periodEnd} onChange={(e) => setForm({ ...form, periodEnd: e.target.value })} required />
        <Input label={t('personnel.detail.payments.payroll.paymentDate')} type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} required />
        {isAdministrative && (
          <Select label={t('expenses.cashBox')} value={form.cashBoxId} onChange={(e) => setForm({ ...form, cashBoxId: e.target.value })} required>
            <option value="">{t('common.selectPlaceholder')}</option>
            {cashBoxOptions.map((cb) => <option key={cb.id} value={cb.id}>{cb.name} ({money(cb.balance)})</option>)}
          </Select>
        )}
        <Input label={t('personnel.detail.payments.payroll.retefuente')} type="number" min="0" step="0.01" value={form.retefuente} onChange={(e) => setForm({ ...form, retefuente: e.target.value })} />
        <div className="col-span-full">
          <button type="button" className="text-blue-600 hover:underline text-xs" onClick={() => setShowOvertime((s) => !s)}>
            {showOvertime ? t('personnel.detail.payments.payroll.hideOvertime') : t('personnel.detail.payments.payroll.showOvertime')}
          </button>
        </div>
        {showOvertime && (
          <div className="col-span-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-t pt-3">
            {OVERTIME_FIELDS.map((f) => (
              <Input
                key={f}
                label={t(`personnel.detail.payments.payroll.overtime.${f}`)}
                type="number" min="0" step="0.5"
                value={overtime[f]}
                onChange={(e) => setOvertime({ ...overtime, [f]: e.target.value })}
              />
            ))}
          </div>
        )}
        <Button type="submit">{t('personnel.detail.payments.payroll.calculate')}</Button>
      </form>
      <ErrorText>{error}</ErrorText>
      {warning && <p className="text-sm text-yellow-600 mb-2">⚠ {warning}</p>}
      {preview && (
        <div className="mt-2">
          <PayrollBreakdownTable breakdown={preview.breakdown} />
          <div className="flex items-center justify-end mt-2">
            <Button onClick={confirm} loading={confirming}>
              {confirming ? t('personnel.detail.payments.payroll.processing') : t('personnel.detail.payments.payroll.confirmButton')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PaymentsSection({ api, employee, onChange }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ date: '', periodLabel: '', amount: '' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    if (!file) { setError(t('personnel.detail.payments.missingFile')); return; }
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      fd.append('file', file);
      await api.employees.addPayment(employee.id, fd);
      setForm({ date: '', periodLabel: '', amount: '' });
      setFile(null);
      onChange();
    } catch (err) {
      setError(extractError(err));
    }
  });

  return (
    <Card title={t('personnel.detail.payments.title')}>
      <Can module="personal" action="edit">
        <PayrollCalculator api={api} employee={employee} onChange={onChange} />
        <h4 className="font-medium text-sm text-gray-700 mb-2">{t('personnel.detail.payments.manualTitle')}</h4>
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3 items-end">
          <Input label={t('personnel.detail.payments.date')} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
          <Input label={t('personnel.detail.payments.period')} placeholder={t('personnel.detail.payments.periodPlaceholder')} value={form.periodLabel} onChange={(e) => setForm({ ...form, periodLabel: e.target.value })} required />
          <Input label={t('personnel.detail.payments.amount')} type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          <Input label={t('personnel.detail.payments.receipt')} type="file" onChange={(e) => setFile(e.target.files[0])} required />
          <Button type="submit" className="col-span-full" loading={submitting}>{t('personnel.detail.payments.attach')}</Button>
        </form>
        <ErrorText>{error}</ErrorText>
      </Can>
      <Table columns={[t('personnel.detail.payments.table.date'), t('personnel.detail.payments.table.period'), t('personnel.detail.payments.table.amount'), t('personnel.detail.payments.table.file'), t('personnel.detail.payments.table.pdf')]}>
        {employee.paymentReceipts?.map((p) => (
          <tr key={p.id} className="border-b border-gray-100">
            <td className="py-1 pr-3">{formatDate(p.date)}</td>
            <td className="py-1 pr-3">{p.periodLabel}</td>
            <td className="py-1 pr-3">{money(p.amount)}</td>
            <td className="py-1 pr-3">{p.filePath ? <a className="text-blue-600 hover:underline" href={fileUrl(p.filePath)} target="_blank" rel="noreferrer">{t('common.view')}</a> : '-'}</td>
            <td className="py-1 pr-3">{p.pdfFilePath ? <a className="text-blue-600 hover:underline" href={fileUrl(p.pdfFilePath)} target="_blank" rel="noreferrer">PDF</a> : '-'}</td>
          </tr>
        ))}
        {(!employee.paymentReceipts || employee.paymentReceipts.length === 0) && (
          <tr><td colSpan={5} className="py-2 text-center text-gray-400">{t('personnel.detail.payments.empty')}</td></tr>
        )}
      </Table>
    </Card>
  );
}

function BreakdownTable({ breakdown }) {
  const { t } = useTranslation();
  return (
    <Table columns={[t('personnel.detail.breakdown.concept'), t('personnel.detail.breakdown.formula'), t('personnel.detail.breakdown.value')]}>
      {breakdown.conceptos.map((c, i) => (
        <tr key={i} className="border-b border-gray-100">
          <td className="py-1 pr-3 font-medium">{c.concepto}</td>
          <td className="py-1 pr-3 text-xs text-gray-500">{c.formula}</td>
          <td className="py-1 pr-3">{money(c.valor)}</td>
        </tr>
      ))}
    </Table>
  );
}

// Nómina (a partir de la Fase 2 de horas extra/recargos/deducciones) agrupa el desglose en
// Devengados / Deducciones / Neto a pagar — distinto de BreakdownTable (lista plana), que sigue
// usando Liquidación, sin deducciones de ley.
function PayrollBreakdownTable({ breakdown }) {
  const { t } = useTranslation();
  const rows = (items) => items.map((c, i) => (
    <tr key={i} className="border-b border-gray-100">
      <td className="py-1 pr-3 font-medium">{c.concepto}</td>
      <td className="py-1 pr-3 text-xs text-gray-500">{c.formula}</td>
      <td className="py-1 pr-3">{money(c.valor)}</td>
    </tr>
  ));
  return (
    <div>
      {breakdown.overtimeWarning && <p className="text-sm text-yellow-600 mb-2">⚠ {breakdown.overtimeWarning}</p>}
      <h5 className="text-xs font-semibold text-gray-600 mb-1">{t('personnel.detail.payments.payroll.earned')}</h5>
      <Table columns={[t('personnel.detail.breakdown.concept'), t('personnel.detail.breakdown.formula'), t('personnel.detail.breakdown.value')]}>
        {rows(breakdown.devengados)}
      </Table>
      <p className="text-right text-sm font-semibold mt-1">{t('personnel.detail.payments.payroll.totalEarned')}: {money(breakdown.totalDevengado)}</p>

      <h5 className="text-xs font-semibold text-gray-600 mb-1 mt-3">{t('personnel.detail.payments.payroll.deductions')}</h5>
      {breakdown.deducciones.length ? (
        <Table columns={[t('personnel.detail.breakdown.concept'), t('personnel.detail.breakdown.formula'), t('personnel.detail.breakdown.value')]}>
          {rows(breakdown.deducciones)}
        </Table>
      ) : (
        <p className="text-sm text-gray-400">{t('personnel.detail.payments.payroll.noDeductions')}</p>
      )}
      <p className="text-right text-sm font-semibold mt-1">{t('personnel.detail.payments.payroll.totalDeductions')}: {money(breakdown.totalDeducciones)}</p>

      <p className="text-right font-bold text-lg mt-2 border-t pt-2">{t('personnel.detail.payments.payroll.netPay')}: {money(breakdown.total)}</p>
    </div>
  );
}

function SeveranceSection({ api, employee, onChange }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ exitDate: '', cause: 'renuncia', cashBoxId: '' });
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [cashBoxes, setCashBoxes] = useState([]);

  useEffect(() => { cashBoxesApi.list().then(setCashBoxes); }, []);
  const cashBoxOptions = cashBoxes.filter((cb) => cb.status === 'activa');

  const doPreview = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const result = await api.employees.severancePreview(employee.id, form);
      setPreview(result);
    } catch (err) {
      setError(extractError(err));
    }
  };

  const [confirm, confirming] = useSubmitGuard(async () => {
    if (!form.cashBoxId) { setError(t('personnel.detail.severance.cashBoxRequired')); return; }
    if (!window.confirm(t('personnel.detail.severance.confirmDialog'))) return;
    setError('');
    setWarning('');
    try {
      const result = await api.employees.severanceConfirm(employee.id, form);
      if (result.warning) setWarning(result.warning);
      onChange();
    } catch (err) {
      setError(extractError(err));
    }
  });

  return (
    <Card title={t('personnel.detail.severance.title')}>
      <Can module="personal" action="edit">
        <form onSubmit={doPreview} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-3 items-end">
          <Input label={t('personnel.detail.severance.exitDate')} type="date" value={form.exitDate} onChange={(e) => setForm({ ...form, exitDate: e.target.value })} required />
          <Select label={t('personnel.detail.severance.cause')} value={form.cause} onChange={(e) => setForm({ ...form, cause: e.target.value })}>
            <option value="renuncia">{t('personnel.detail.severance.causes.renuncia')}</option>
            <option value="justa_causa">{t('personnel.detail.severance.causes.justa_causa')}</option>
            <option value="sin_justa_causa">{t('personnel.detail.severance.causes.sin_justa_causa')}</option>
            <option value="terminacion_termino">{t('personnel.detail.severance.causes.terminacion_termino')}</option>
          </Select>
          <Select label={t('expenses.cashBox')} value={form.cashBoxId} onChange={(e) => setForm({ ...form, cashBoxId: e.target.value })}>
            <option value="">{t('common.selectPlaceholder')}</option>
            {cashBoxOptions.map((cb) => <option key={cb.id} value={cb.id}>{cb.name} ({money(cb.balance)})</option>)}
          </Select>
          <Button type="submit">{t('personnel.detail.severance.calculate')}</Button>
        </form>
        <ErrorText>{error}</ErrorText>
        {warning && <p className="text-sm text-yellow-600 mt-1">⚠ {warning}</p>}
      </Can>

      {preview && (
        <div className="mt-3 border-t pt-3">
          <BreakdownTable breakdown={preview.breakdown} />
          <p className="text-right font-bold text-lg mt-2">{t('common.total')}: {money(preview.total)}</p>
          <Can module="personal" action="edit">
            <div className="text-right mt-2">
              <Button variant="danger" onClick={confirm} loading={confirming}>
                {confirming ? t('personnel.detail.severance.processing') : t('personnel.detail.severance.confirmButton')}
              </Button>
            </div>
          </Can>
        </div>
      )}
    </Card>
  );
}

function SeveranceSummary({ api, employee, onChange }) {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const severance = employee.severance;
  if (!severance) return null;

  const upload = async () => {
    if (!file) return;
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.employees.uploadPazYSalvo(employee.id, fd);
      setFile(null);
      onChange();
    } catch (err) {
      setError(extractError(err));
    }
  };

  return (
    <Card title={t('personnel.detail.severance.summaryTitle')}>
      <BreakdownTable breakdown={severance.breakdown} />
      <p className="text-right font-bold text-lg mt-2">{t('common.total')}: {money(severance.total)}</p>
      {severance.pdfFilePath && (
        <p className="mt-2">
          <a className="text-blue-600 hover:underline text-sm" href={fileUrl(severance.pdfFilePath)} target="_blank" rel="noreferrer">{t('personnel.detail.severance.viewPdf')}</a>
        </p>
      )}
      <div className="mt-3 border-t pt-3 flex items-center gap-3">
        {severance.pazYSalvoFilePath ? (
          <a className="text-blue-600 hover:underline text-sm" href={fileUrl(severance.pazYSalvoFilePath)} target="_blank" rel="noreferrer">{t('personnel.detail.severance.viewSigned')}</a>
        ) : (
          <Can module="personal" action="edit">
            <Input type="file" onChange={(e) => setFile(e.target.files[0])} />
            <Button onClick={upload}>{t('personnel.detail.severance.uploadSigned')}</Button>
          </Can>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
