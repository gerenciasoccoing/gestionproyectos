import { useEffect, useMemo, useState } from 'react';
import { Card, Button, Select, Table, Badge, ErrorText, extractError, formatDateTime } from '../../components/ui';
import { hseqTemplatesApi, employeesApi, generalEmployeesApi } from '../../api';
import { buildHseqRecordsApi } from './hseqRecordsApiFactory';
import { useAuth } from '../../context/AuthContext';
import useSubmitGuard from '../../hooks/useSubmitGuard';
import SignaturePad from '../../components/SignaturePad';
import HseqField from './HseqField';
import HseqAlertsPanel from './HseqAlertsPanel';

// Pantalla "diligenciar y firmar registros" (fases b-final y c completas: firma en-app para roles
// de plataforma, firma por enlace con código de verificación para trabajador/externo, ver
// hseqSignatureService.js). Un solo componente usado desde las tres vistas (menú principal,
// proyecto, ficha del trabajador): lo que cambia es solo projectId/employeeId, nunca la lógica
// (mismo criterio que el backend, ver hseqRecordController.js).
export default function HseqRecordsSection({ projectId, employeeId, lockEmployee, title }) {
  const { user, isAdmin } = useAuth();
  const api = useMemo(() => buildHseqRecordsApi(projectId), [projectId]);
  const [records, setRecords] = useState(null);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [detailId, setDetailId] = useState(null);

  const load = () => api.list(employeeId ? { employeeId } : undefined).then(setRecords).catch((err) => setError(extractError(err)));
  useEffect(() => { setRecords(null); load(); }, [projectId, employeeId]);

  const afterCreate = () => { setShowCreate(false); load(); };

  if (records === null) return <Card title={title}><p className="text-sm text-gray-400">Cargando...</p></Card>;

  return (
    <>
      {!employeeId && <HseqAlertsPanel api={api} compact />}
      <Card title={title} actions={
        <div className="flex gap-2">
          {projectId && (
            <a href={api.personnelRosterPdfUrl?.()} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline self-center">
              Lista de personal de ingreso (PDF)
            </a>
          )}
          <Button onClick={() => setShowCreate((s) => !s)}>{showCreate ? 'Cancelar' : '+ Nuevo registro'}</Button>
        </div>
      }>
        <ErrorText>{error}</ErrorText>

        {showCreate && (
          <CreateRecordForm
            api={api} projectId={projectId} employeeId={employeeId} lockEmployee={lockEmployee}
            onDone={afterCreate} onCancel={() => setShowCreate(false)}
          />
        )}

        {detailId && (
          <RecordDetail
            api={api} recordId={detailId} currentUser={user} isAdmin={isAdmin}
            onClose={() => setDetailId(null)} onChanged={load}
          />
        )}

        <Table columns={['Código', 'Formato', 'Ámbito', 'Trabajador', 'Estado', 'Fecha', '']}>
          {records.map((r) => (
            <tr key={r.id} className="border-b border-gray-100">
              <td className="py-1 pr-3 font-mono text-xs">{r.code}</td>
              <td className="py-1 pr-3">{r.HseqTemplate?.name}</td>
              <td className="py-1 pr-3 text-xs">{r.scope === 'empresa' ? 'Empresa' : (r.Project?.name || 'Contrato')}</td>
              <td className="py-1 pr-3 text-xs">{r.Employee?.name || '-'}</td>
              <td className="py-1 pr-3"><Badge color={r.status === 'completado' ? 'green' : 'yellow'}>{r.status === 'completado' ? 'Completo' : 'Borrador'}</Badge></td>
              <td className="py-1 pr-3 text-xs text-gray-500">{formatDateTime(r.createdAt)}</td>
              <td className="py-1 pr-3 text-right">
                <button type="button" className="text-blue-600 hover:underline text-xs" onClick={() => setDetailId(r.id)}>Ver / Firmar</button>
              </td>
            </tr>
          ))}
          {records.length === 0 && <tr><td colSpan={7} className="py-3 text-center text-gray-400">Sin registros.</td></tr>}
        </Table>
      </Card>
    </>
  );
}

// --- Crear registro --------------------------------------------------------------------------
function CreateRecordForm({ api, projectId, employeeId, lockEmployee, onDone, onCancel }) {
  const [templates, setTemplates] = useState(null);
  const [templateId, setTemplateId] = useState('');
  const [selEmployeeId, setSelEmployeeId] = useState(employeeId || '');
  const [employees, setEmployees] = useState([]);
  const [data, setData] = useState({});
  const [signerAssignments, setSignerAssignments] = useState({});
  const [signableUsers, setSignableUsers] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    setTemplates(null);
    api.signableUsers().then(setSignableUsers).catch(() => setSignableUsers([]));
    // Carga primero el personal (lo necesita selectTemplate para precargar la matriz
    // trabajador×elemento) y solo entonces habilita el formulario, para no quedar con esa matriz
    // armada vacía si el usuario elige el formato antes de que termine de llegar el roster.
    const loadEmployees = projectId ? employeesApi.list(projectId) : generalEmployeesApi.list();
    loadEmployees
      .catch(() => [])
      .then((emps) => {
        setEmployees(emps);
        return hseqTemplatesApi.list();
      })
      .then((all) => {
        const eligible = all.filter((t) => {
          if (t.legacyCode === 'FT-E-07') return false; // se genera solo, nunca se diligencia
          if (!t.active) return false;
          if (projectId) return ['contrato', 'ambos'].includes(t.scope);
          return ['empresa', 'ambos'].includes(t.scope);
        });
        setTemplates(eligible);
      });
  }, [projectId]);

  const template = templates?.find((t) => t.id === templateId) || null;

  const selectTemplate = (id) => {
    setTemplateId(id);
    setError('');
    const tpl = templates.find((t) => t.id === id);
    setSignerAssignments({});
    if (tpl?.fieldsSchema?.some((f) => f.type === 'matriz_trabajador_elemento')) {
      const field = tpl.fieldsSchema.find((f) => f.type === 'matriz_trabajador_elemento');
      setData({ [field.key]: employees.map((e) => ({ nombre: e.name, cedula: e.documentNumber, cargo: e.position, observaciones: '', ratings: {} })) });
    } else {
      setData({});
    }
  };

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    if (!template) { setError('Selecciona un formato.'); return; }
    if (template.targetType === 'trabajador' && !selEmployeeId) { setError('Selecciona el trabajador.'); return; }
    const missingRole = template.signerRoles.find((roleDef) => {
      const a = signerAssignments[roleDef.role];
      return roleDef.platformUser ? !a?.userId : !(a?.employeeId || a?.name);
    });
    if (missingRole) { setError(`Falta indicar el firmante para "${missingRole.label}".`); return; }
    try {
      const signers = template.signerRoles.map((roleDef) => ({ role: roleDef.role, ...signerAssignments[roleDef.role] }));
      await api.create({
        templateId: template.id,
        employeeId: template.targetType === 'trabajador' ? selEmployeeId : undefined,
        scope: template.scope === 'ambos' ? (projectId ? 'contrato' : 'empresa') : undefined,
        data,
        signers,
      });
      onDone();
    } catch (err) {
      setError(extractError(err));
    }
  });

  if (templates === null) return <p className="text-sm text-gray-400 mb-3">Cargando formatos...</p>;

  return (
    <form onSubmit={submit} className="border border-gray-200 rounded p-3 mb-4 bg-gray-50/50">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <Select label="Formato" value={templateId} onChange={(e) => selectTemplate(e.target.value)} required>
          <option value="">Selecciona...</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}
        </Select>
        {template?.targetType === 'trabajador' && (
          lockEmployee ? null : (
            <Select label="Trabajador" value={selEmployeeId} onChange={(e) => setSelEmployeeId(e.target.value)} required>
              <option value="">Selecciona...</option>
              {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
            </Select>
          )
        )}
      </div>

      {template && (
        <>
          {template.description && <p className="text-xs text-gray-500 mb-3">{template.description}</p>}
          {/* Los campos con systemSource (empresa/proyecto/trabajador) los resuelve el backend al
              crear el registro (ver hseqRecordController.js#resolveSystemFields) — nunca se piden acá. */}
          {template.fieldsSchema.filter((field) => !field.systemSource).map((field) => (
            <HseqField key={field.key} field={field} value={data[field.key]} onChange={(v) => setData({ ...data, [field.key]: v })} editable />
          ))}

          {template.signerRoles.length > 0 && (
            <div className="mt-3 border-t border-gray-200 pt-3">
              <p className="text-sm font-medium text-gray-700 mb-2">Firmantes</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {template.signerRoles.map((roleDef) => (
                  <Select
                    key={roleDef.role}
                    label={roleDef.label}
                    value={roleDef.platformUser ? (signerAssignments[roleDef.role]?.userId || '') : (signerAssignments[roleDef.role]?.employeeId || '')}
                    onChange={(e) => setSignerAssignments({
                      ...signerAssignments,
                      [roleDef.role]: roleDef.platformUser ? { userId: e.target.value } : { employeeId: e.target.value },
                    })}
                  >
                    <option value="">Selecciona...</option>
                    {(roleDef.platformUser ? signableUsers : employees).map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </Select>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-2">
                Los roles que no son usuarios de la plataforma firman por un enlace que se envía después de crear el registro, desde la sección "Firmas" de abajo.
              </p>
            </div>
          )}
        </>
      )}

      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2 mt-3">
        <Button type="submit" loading={submitting} disabled={!template}>Crear registro</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  );
}

// --- Ver / firmar registro --------------------------------------------------------------------
function RecordDetail({ api, recordId, currentUser, isAdmin, onClose, onChanged }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [signingSignerId, setSigningSignerId] = useState(null);
  const [linkSignerId, setLinkSignerId] = useState(null);
  const [linkEmail, setLinkEmail] = useState('');
  const [linkResult, setLinkResult] = useState(null);

  const load = () => api.get(recordId).then(setRecord).catch((err) => setError(extractError(err)));
  useEffect(() => { load(); }, [recordId]);

  const [doSign, signing] = useSubmitGuard(async (signerId, payload) => {
    setError('');
    try {
      await api.sign(recordId, signerId, payload);
      setSigningSignerId(null);
      await load();
      onChanged();
    } catch (err) {
      setError(extractError(err));
    }
  });

  // "Enviar enlace de firma" (fase (c), ver hseqSignatureService.js) — para 'trabajador' el correo
  // se resuelve solo del lado del servidor (ficha del trabajador); para 'externo' hay que indicarlo
  // acá, la primera vez (se guarda para reenvíos). Mismo patrón que VoucherSignaturePanel.
  const [doRequestLink, requestingLink] = useSubmitGuard(async (signerId) => {
    setError('');
    setLinkResult(null);
    try {
      const res = await api.requestSignature(recordId, signerId, linkEmail.trim() || undefined);
      setLinkResult(res);
      await load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  if (!record) return <p className="text-sm text-gray-400 mb-4">Cargando registro...</p>;

  const fields = record.fieldsSchemaSnapshot || record.HseqTemplate?.fieldsSchema || [];

  return (
    <div className="border border-blue-200 bg-blue-50/30 rounded p-3 mb-4">
      <div className="flex items-center justify-between mb-2">
        <div>
          <p className="font-semibold">{record.code} — {record.HseqTemplate?.name}</p>
          {record.Employee && <p className="text-xs text-gray-500">Trabajador: {record.Employee.name}</p>}
        </div>
        <div className="flex gap-2">
          <a href={api.pdfUrl(record.id)} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline self-center">Ver PDF</a>
          <button type="button" className="text-xs text-gray-500 hover:underline" onClick={onClose}>Cerrar</button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>

      {fields.map((field) => (
        <HseqField key={field.key} field={field} value={record.data?.[field.key]} editable={false} />
      ))}

      {record.signers?.length > 0 && (
        <div className="mt-3 border-t border-gray-200 pt-3 space-y-2">
          <p className="text-sm font-medium text-gray-700">Firmas</p>
          {record.signers.map((signer) => {
            const firmado = signer.status === 'firmado';
            const canSignThis = signer.signerType === 'plataforma' && !firmado && (isAdmin || signer.userId === currentUser?.id);
            const canRequestLink = signer.signerType !== 'plataforma' && !firmado;
            return (
              <div key={signer.id} className="text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <span className="font-medium">{signer.role}:</span>{' '}
                    {firmado ? (
                      <span className="text-green-700">Firmado por {signer.name} — {formatDateTime(signer.signedAt)}</span>
                    ) : (
                      <span className="text-gray-500">Pendiente{signer.email ? ` (${signer.email})` : ''}</span>
                    )}
                  </span>
                  {canSignThis && (
                    <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => setSigningSignerId(signingSignerId === signer.id ? null : signer.id)}>
                      Firmar
                    </button>
                  )}
                  {canRequestLink && (
                    <button
                      type="button"
                      className="text-xs text-blue-600 hover:underline"
                      onClick={() => {
                        setLinkSignerId(linkSignerId === signer.id ? null : signer.id);
                        setLinkEmail(signer.email || '');
                        setLinkResult(null);
                      }}
                    >
                      {signer.email ? 'Reenviar enlace' : 'Enviar enlace de firma'}
                    </button>
                  )}
                </div>
                {signingSignerId === signer.id && (
                  <div className="mt-2 max-w-sm">
                    <SignaturePad submitting={signing} onSubmit={(payload) => doSign(signer.id, payload)} />
                  </div>
                )}
                {linkSignerId === signer.id && (
                  <div className="border border-blue-200 bg-blue-50/50 rounded p-3 mt-2 max-w-sm">
                    {signer.signerType === 'externo' && (
                      <>
                        <label className="block text-xs text-gray-600 mb-1">Correo del firmante</label>
                        <input
                          type="email"
                          className="w-full border border-gray-300 rounded px-2 py-1 text-sm mb-2"
                          value={linkEmail}
                          onChange={(e) => setLinkEmail(e.target.value)}
                        />
                      </>
                    )}
                    {signer.signerType === 'trabajador' && (
                      <p className="text-xs text-gray-500 mb-2">Se enviará al correo registrado del trabajador en su ficha.</p>
                    )}
                    <div className="flex gap-2 items-center">
                      <Button type="button" className="text-xs px-3 py-1" onClick={() => doRequestLink(signer.id)} loading={requestingLink}>
                        Enviar
                      </Button>
                      <button type="button" className="text-xs text-gray-500 hover:underline" onClick={() => setLinkSignerId(null)}>Cancelar</button>
                    </div>
                    {linkResult && (
                      <div className="text-xs mt-2">
                        {linkResult.emailSent && <p className="text-green-700">Correo enviado.</p>}
                        {!linkResult.emailSent && <p className="text-amber-700">El correo no se pudo enviar — copia el enlace y envíalo tú mismo.</p>}
                        <p className="text-gray-600 break-all mt-1">Enlace: <a className="text-blue-600 hover:underline" href={linkResult.signUrl} target="_blank" rel="noreferrer">{linkResult.signUrl}</a></p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
