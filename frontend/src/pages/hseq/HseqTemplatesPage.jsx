import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hseqTemplatesApi } from '../../api';
import { Card, Button, Input, Select, Table, Badge, ErrorText, extractError } from '../../components/ui';
import useSubmitGuard from '../../hooks/useSubmitGuard';

const EMPTY_FIELDS_JSON = JSON.stringify([
  { key: 'ejemplo', label: 'Campo de ejemplo', type: 'texto', required: true },
], null, 2);
const EMPTY_SIGNERS_JSON = JSON.stringify([
  { role: 'responsable', label: 'Responsable', platformUser: true },
], null, 2);

const EMPTY_FORM = {
  name: '', description: '', scope: 'contrato', targetType: 'documento', codeTipo: 'ft',
  legacyCode: '', periodicityDays: '', fieldsSchemaJson: EMPTY_FIELDS_JSON, signerRolesJson: EMPTY_SIGNERS_JSON,
};

// Constructor de plantillas HSEQ (ver hseqTemplateController.js) — una sola vista a nivel de
// empresa, ver la especificación de HSEQ: "Una entrada 'HSEQ' en el menú principal". Los campos y
// los roles de firma se editan como JSON (mismo criterio que LaborParametersPage.jsx para sus
// tramos/brackets): el motor es deliberadamente abierto y una tabla de atributos variable no gana
// nada con un formulario dedicado por tipo de campo.
export default function HseqTemplatesPage() {
  const { t } = useTranslation();
  const [templates, setTemplates] = useState([]);
  const [equivalence, setEquivalence] = useState([]);
  const [showEquivalence, setShowEquivalence] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');

  const load = () => hseqTemplatesApi.list().then(setTemplates);
  useEffect(() => { load(); }, []);

  const startCreate = () => { setEditingId(null); setForm(EMPTY_FORM); setError(''); setShowForm(true); };
  const startEdit = (tpl) => {
    setEditingId(tpl.id);
    setForm({
      name: tpl.name, description: tpl.description || '', scope: tpl.scope, targetType: tpl.targetType, codeTipo: tpl.codeTipo,
      legacyCode: tpl.legacyCode || '', periodicityDays: tpl.periodicityDays || '',
      fieldsSchemaJson: JSON.stringify(tpl.fieldsSchema, null, 2),
      signerRolesJson: JSON.stringify(tpl.signerRoles, null, 2),
      code: tpl.code, active: tpl.active,
    });
    setError('');
    setShowForm(true);
  };

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    let fieldsSchema;
    let signerRoles;
    try {
      fieldsSchema = JSON.parse(form.fieldsSchemaJson);
      signerRoles = JSON.parse(form.signerRolesJson);
    } catch {
      setError(t('hseq.templates.invalidJson'));
      return;
    }
    const payload = {
      name: form.name, description: form.description || null, scope: form.scope, targetType: form.targetType,
      legacyCode: form.legacyCode || null, periodicityDays: form.periodicityDays || null,
      fieldsSchema, signerRoles,
    };
    try {
      if (editingId) {
        await hseqTemplatesApi.update(editingId, { ...payload, code: form.code, active: form.active });
      } else {
        await hseqTemplatesApi.create({ ...payload, codeTipo: form.codeTipo });
      }
      setShowForm(false);
      setForm(EMPTY_FORM);
      setEditingId(null);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const remove = async (tpl) => {
    if (!window.confirm(t('hseq.templates.confirmDelete', { name: tpl.name }))) return;
    setError('');
    try {
      await hseqTemplatesApi.remove(tpl.id);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const toggleEquivalence = () => {
    if (!showEquivalence) hseqTemplatesApi.codeEquivalence().then(setEquivalence);
    setShowEquivalence((s) => !s);
  };

  return (
    <Card title={t('hseq.templates.title')} actions={
      <div className="flex gap-2 flex-wrap">
        <Button variant="secondary" onClick={toggleEquivalence}>
          {showEquivalence ? t('common.cancel') : t('hseq.templates.viewEquivalence')}
        </Button>
        <Button onClick={() => (showForm ? setShowForm(false) : startCreate())}>
          {showForm ? t('common.cancel') : t('hseq.templates.newTemplate')}
        </Button>
      </div>
    }>
      <p className="text-sm text-gray-500 mb-3">{t('hseq.templates.help')}</p>

      {showEquivalence && (
        <div className="mb-4 border-b pb-4">
          <Table columns={[t('hseq.templates.table.legacyCode'), t('hseq.templates.table.code'), t('hseq.templates.table.name')]}>
            {equivalence.map((t2) => (
              <tr key={t2.id} className="border-b border-gray-100">
                <td className="py-1 pr-3 text-gray-500">{t2.legacyCode}</td>
                <td className="py-1 pr-3 font-mono">{t2.code}</td>
                <td className="py-1 pr-3">{t2.name}</td>
              </tr>
            ))}
            {equivalence.length === 0 && <tr><td colSpan={3} className="py-2 text-center text-gray-400">{t('hseq.templates.noEquivalence')}</td></tr>}
          </Table>
        </div>
      )}

      {showForm && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Input label={t('hseq.templates.name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="lg:col-span-2" />
          <Select label={t('hseq.templates.scope')} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
            <option value="empresa">{t('hseq.templates.scopes.empresa')}</option>
            <option value="contrato">{t('hseq.templates.scopes.contrato')}</option>
            <option value="ambos">{t('hseq.templates.scopes.ambos')}</option>
          </Select>
          <Select label={t('hseq.templates.targetType')} value={form.targetType} onChange={(e) => setForm({ ...form, targetType: e.target.value })}>
            <option value="trabajador">{t('hseq.templates.targetTypes.trabajador')}</option>
            <option value="grupal">{t('hseq.templates.targetTypes.grupal')}</option>
            <option value="documento">{t('hseq.templates.targetTypes.documento')}</option>
          </Select>
          {!editingId ? (
            <Select label={t('hseq.templates.codeTipo')} value={form.codeTipo} onChange={(e) => setForm({ ...form, codeTipo: e.target.value })}>
              <option value="ft">FT — {t('hseq.templates.codeTipos.ft')}</option>
              <option value="doc">DOC — {t('hseq.templates.codeTipos.doc')}</option>
              <option value="pr">PR — {t('hseq.templates.codeTipos.pr')}</option>
            </Select>
          ) : (
            <Input label={t('hseq.templates.code')} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          )}
          <Input label={t('hseq.templates.legacyCode')} value={form.legacyCode} onChange={(e) => setForm({ ...form, legacyCode: e.target.value })} placeholder="FT-SST-030" />
          <Input label={t('hseq.templates.periodicityDays')} type="number" min="0" value={form.periodicityDays} onChange={(e) => setForm({ ...form, periodicityDays: e.target.value })} />
          <Input label={t('hseq.templates.description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="lg:col-span-2" />

          <label className="flex flex-col gap-1 text-sm text-gray-600 col-span-full lg:col-span-2">
            <span>{t('hseq.templates.fieldsSchema')}</span>
            <textarea
              className="border border-gray-300 rounded px-2 py-1.5 text-xs font-mono text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400 w-full"
              rows={10}
              value={form.fieldsSchemaJson}
              onChange={(e) => setForm({ ...form, fieldsSchemaJson: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-600 col-span-full lg:col-span-2">
            <span>{t('hseq.templates.signerRoles')}</span>
            <textarea
              className="border border-gray-300 rounded px-2 py-1.5 text-xs font-mono text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400 w-full"
              rows={10}
              value={form.signerRolesJson}
              onChange={(e) => setForm({ ...form, signerRolesJson: e.target.value })}
            />
          </label>

          {editingId && (
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input type="checkbox" checked={!!form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
              {t('hseq.templates.active')}
            </label>
          )}

          <Button type="submit" className="col-span-full" loading={submitting}>{t('common.save')}</Button>
          <div className="col-span-full"><ErrorText>{error}</ErrorText></div>
        </form>
      )}
      {!showForm && <ErrorText>{error}</ErrorText>}

      <Table columns={[
        t('hseq.templates.table.code'), t('hseq.templates.table.legacyCode'), t('hseq.templates.table.name'),
        t('hseq.templates.table.scope'), t('hseq.templates.table.targetType'), t('hseq.templates.table.version'),
        t('hseq.templates.table.status'), '',
      ]}>
        {templates.map((tpl) => (
          <tr key={tpl.id} className="border-b border-gray-100">
            <td className="py-1 pr-3 font-mono">{tpl.code}</td>
            <td className="py-1 pr-3 text-xs text-gray-500">{tpl.legacyCode || '-'}</td>
            <td className="py-1 pr-3">{tpl.name}</td>
            <td className="py-1 pr-3">{t(`hseq.templates.scopes.${tpl.scope}`)}</td>
            <td className="py-1 pr-3">{t(`hseq.templates.targetTypes.${tpl.targetType}`)}</td>
            <td className="py-1 pr-3">{tpl.version}</td>
            <td className="py-1 pr-3"><Badge color={tpl.active ? 'green' : 'gray'}>{t(tpl.active ? 'admin.leaveTypes.active' : 'admin.leaveTypes.inactive')}</Badge></td>
            <td className="py-1 pr-3 text-right whitespace-nowrap">
              <button type="button" className="text-blue-600 hover:underline text-xs" onClick={() => startEdit(tpl)}>{t('common.edit')}</button>
              <button type="button" className="text-red-600 hover:underline text-xs ml-2" onClick={() => remove(tpl)}>{t('common.delete')}</button>
            </td>
          </tr>
        ))}
        {templates.length === 0 && <tr><td colSpan={8} className="py-3 text-center text-gray-400">{t('hseq.templates.empty')}</td></tr>}
      </Table>
    </Card>
  );
}
