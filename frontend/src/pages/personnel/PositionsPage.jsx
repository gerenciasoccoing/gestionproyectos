import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { positionsApi } from '../../api';
import { Card, Button, Input, Select, Table, Badge, ErrorText, money, extractError } from '../../components/ui';
import useSubmitGuard from '../../hooks/useSubmitGuard';

const ARL_RISK_CLASSES = ['I', 'II', 'III', 'IV', 'V'];
const emptyForm = {
  name: '', functions: '', profile: '', arlRiskClass: '', salaryRangeMin: '', salaryRangeMax: '',
  requiredExams: '', requiredCourses: '', requiredEpp: '', requiredDocuments: '', organizationalParentId: '',
};
// Las 4 listas de requisitos se editan como texto (una línea = un ítem) — mismo criterio simple que
// el resto de JSONB de texto libre en el proyecto (ver el comentario de Position.js); se parten/
// unen con \n al guardar/cargar.
const toLines = (arr) => (arr || []).join('\n');
const fromLines = (text) => text.split('\n').map((s) => s.trim()).filter(Boolean);

// Catálogo de Cargos + organigrama (Fase 1e, Personal > Configuración > Catálogo de Cargos): cada
// cargo lleva sus requisitos (exámenes/cursos/EPP/documentos) + clase de riesgo ARL + rango
// salarial, heredados automáticamente a cualquier trabajador al que se le asigne este cargo (ver el
// checklist que arma employeeController.js#get, positionRequirementsChecklist). Mismo patrón de
// catálogo sin-eliminar (solo editar/desactivar) que LeaveTypesPage.jsx.
export default function PositionsPage() {
  const { t } = useTranslation();
  const [positions, setPositions] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('list'); // list | orgChart

  const load = () => positionsApi.list().then(setPositions);
  useEffect(() => { load(); }, []);

  const startCreate = () => { setForm(emptyForm); setEditingId(null); setShowForm(true); setError(''); };
  const startEdit = (p) => {
    setForm({
      name: p.name, functions: p.functions || '', profile: p.profile || '', arlRiskClass: p.arlRiskClass || '',
      salaryRangeMin: p.salaryRangeMin ?? '', salaryRangeMax: p.salaryRangeMax ?? '',
      requiredExams: toLines(p.requiredExams), requiredCourses: toLines(p.requiredCourses),
      requiredEpp: toLines(p.requiredEpp), requiredDocuments: toLines(p.requiredDocuments),
      organizationalParentId: p.organizationalParentId || '',
    });
    setEditingId(p.id);
    setShowForm(true);
    setError('');
  };

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    const payload = {
      ...form,
      organizationalParentId: form.organizationalParentId || null,
      requiredExams: fromLines(form.requiredExams),
      requiredCourses: fromLines(form.requiredCourses),
      requiredEpp: fromLines(form.requiredEpp),
      requiredDocuments: fromLines(form.requiredDocuments),
    };
    try {
      if (editingId) await positionsApi.update(editingId, payload);
      else await positionsApi.create(payload);
      setShowForm(false);
      setEditingId(null);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const toggleStatus = async (p) => {
    await positionsApi.setStatus(p.id, !p.active);
    load();
  };

  // Organigrama: árbol simple por organizationalParentId, renderizado como lista anidada con
  // sangría — sin librería de diagramación (ver "evitar excesos decorativos", diseño sobrio).
  const tree = useMemo(() => {
    const byParent = new Map();
    positions.forEach((p) => {
      const key = p.organizationalParentId || 'root';
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(p);
    });
    return byParent;
  }, [positions]);

  const renderBranch = (parentKey, depth) => (
    <ul className={depth > 0 ? 'ml-6 border-l border-gray-200 pl-4' : ''}>
      {(tree.get(parentKey) || []).map((p) => (
        <li key={p.id} className="py-1.5">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium text-gray-900">{p.name}</span>
            {p.arlRiskClass && <Badge color="gray">ARL {p.arlRiskClass}</Badge>}
            {!p.active && <Badge color="gray">{t('personnel.positions.inactive')}</Badge>}
          </div>
          {renderBranch(p.id, depth + 1)}
        </li>
      ))}
    </ul>
  );

  return (
    <Card title={t('personnel.positions.title')} actions={
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => setView(view === 'list' ? 'orgChart' : 'list')}>
          {view === 'list' ? t('personnel.positions.viewOrgChart') : t('personnel.positions.viewList')}
        </Button>
        <Button onClick={() => (showForm ? setShowForm(false) : startCreate())}>
          {showForm ? t('common.cancel') : t('personnel.positions.newPosition')}
        </Button>
      </div>
    }>
      <p className="text-sm text-gray-500 mb-3">{t('personnel.positions.help')}</p>

      {showForm && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4 pb-4 border-b">
          <Input label={t('personnel.positions.name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Select label={t('personnel.positions.parent')} value={form.organizationalParentId} onChange={(e) => setForm({ ...form, organizationalParentId: e.target.value })}>
            <option value="">{t('personnel.positions.noParent')}</option>
            {positions.filter((p) => p.id !== editingId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select label={t('personnel.positions.arlRiskClass')} value={form.arlRiskClass} onChange={(e) => setForm({ ...form, arlRiskClass: e.target.value })}>
            <option value="">-</option>
            {ARL_RISK_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Input label={t('personnel.positions.salaryRangeMin')} type="number" min="0" step="0.01" value={form.salaryRangeMin} onChange={(e) => setForm({ ...form, salaryRangeMin: e.target.value })} />
          <Input label={t('personnel.positions.salaryRangeMax')} type="number" min="0" step="0.01" value={form.salaryRangeMax} onChange={(e) => setForm({ ...form, salaryRangeMax: e.target.value })} />

          <label className="block text-sm lg:col-span-3">
            <span className="text-gray-700">{t('personnel.positions.functions')}</span>
            <textarea className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm" rows={2} value={form.functions} onChange={(e) => setForm({ ...form, functions: e.target.value })} />
          </label>
          <label className="block text-sm lg:col-span-3">
            <span className="text-gray-700">{t('personnel.positions.profile')}</span>
            <textarea className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm" rows={2} value={form.profile} onChange={(e) => setForm({ ...form, profile: e.target.value })} />
          </label>

          <label className="block text-sm">
            <span className="text-gray-700">{t('personnel.positions.requiredExams')}</span>
            <textarea className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm" rows={3} placeholder={t('personnel.positions.oneLinePerItem')} value={form.requiredExams} onChange={(e) => setForm({ ...form, requiredExams: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="text-gray-700">{t('personnel.positions.requiredCourses')}</span>
            <textarea className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm" rows={3} placeholder={t('personnel.positions.oneLinePerItem')} value={form.requiredCourses} onChange={(e) => setForm({ ...form, requiredCourses: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="text-gray-700">{t('personnel.positions.requiredEpp')}</span>
            <textarea className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm" rows={3} placeholder={t('personnel.positions.oneLinePerItem')} value={form.requiredEpp} onChange={(e) => setForm({ ...form, requiredEpp: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="text-gray-700">{t('personnel.positions.requiredDocuments')}</span>
            <textarea className="mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm" rows={3} placeholder={t('personnel.positions.oneLinePerItem')} value={form.requiredDocuments} onChange={(e) => setForm({ ...form, requiredDocuments: e.target.value })} />
          </label>

          <Button type="submit" className="lg:col-span-3" loading={submitting}>{t('common.save')}</Button>
          <div className="lg:col-span-3"><ErrorText>{error}</ErrorText></div>
        </form>
      )}

      {view === 'orgChart' ? (
        positions.length ? renderBranch('root', 0) : <p className="text-sm text-gray-500">{t('personnel.positions.empty')}</p>
      ) : (
        <Table columns={[t('personnel.positions.name'), t('personnel.positions.parent'), t('personnel.positions.arlRiskClass'), t('personnel.positions.salaryRange'), t('personnel.positions.status'), '']}>
          {positions.map((p) => (
            <tr key={p.id} className="border-b border-gray-100">
              <td className="py-1 pr-3">{p.name}</td>
              <td className="py-1 pr-3">{p.parent?.name || '-'}</td>
              <td className="py-1 pr-3">{p.arlRiskClass || '-'}</td>
              <td className="py-1 pr-3">{p.salaryRangeMin || p.salaryRangeMax ? `${money(p.salaryRangeMin || 0)} – ${money(p.salaryRangeMax || 0)}` : '-'}</td>
              <td className="py-1 pr-3"><Badge color={p.active ? 'green' : 'gray'}>{t(p.active ? 'personnel.positions.active' : 'personnel.positions.inactive')}</Badge></td>
              <td className="py-1 pr-3 text-right whitespace-nowrap">
                <button type="button" className="text-blue-600 hover:underline text-xs" onClick={() => startEdit(p)}>{t('common.edit')}</button>
                <button type="button" className="text-red-600 hover:underline text-xs ml-2" onClick={() => toggleStatus(p)}>
                  {p.active ? t('personnel.positions.deactivate') : t('personnel.positions.activate')}
                </button>
              </td>
            </tr>
          ))}
          {positions.length === 0 && <tr><td colSpan={6} className="py-3 text-center text-gray-400">{t('personnel.positions.empty')}</td></tr>}
        </Table>
      )}
    </Card>
  );
}
