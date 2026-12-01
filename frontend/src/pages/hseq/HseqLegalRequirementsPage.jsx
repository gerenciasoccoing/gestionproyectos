import { useEffect, useState } from 'react';
import { hseqLegalRequirementsApi, hseqTemplatesApi } from '../../api';
import { Card, Button, Input, Select, TextArea, Table, Badge, ErrorText, extractError, formatDate } from '../../components/ui';
import useSubmitGuard from '../../hooks/useSubmitGuard';

const EMPTY_FORM = {
  category: '', regulation: '', article: '', description: '', applicability: 'aplica',
  complianceStatus: 'no_cumple', evidenceTemplateId: '', evidenceNotes: '', responsible: '', lastReviewedAt: '',
};

const COMPLIANCE_LABELS = { cumple: 'Cumple', no_cumple: 'No cumple', parcial: 'Parcial' };
const COMPLIANCE_COLORS = { cumple: 'green', no_cumple: 'red', parcial: 'yellow' };

// Matriz de requisitos legales del SG-SST (fase d, ver hseqLegalRequirementController.js) — una
// sola vista a nivel de empresa (mismo criterio que HseqTemplatesPage.jsx): qué normas aplican, si
// se cumplen, y qué formato HSEQ sirve de evidencia.
export default function HseqLegalRequirementsPage() {
  const [items, setItems] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');

  const load = () => hseqLegalRequirementsApi.list().then(setItems);
  useEffect(() => {
    load();
    hseqTemplatesApi.list().then(setTemplates);
  }, []);

  const startCreate = () => { setEditingId(null); setForm(EMPTY_FORM); setError(''); setShowForm(true); };
  const startEdit = (item) => {
    setEditingId(item.id);
    setForm({
      category: item.category, regulation: item.regulation, article: item.article || '', description: item.description,
      applicability: item.applicability, complianceStatus: item.complianceStatus,
      evidenceTemplateId: item.evidenceTemplateId || '', evidenceNotes: item.evidenceNotes || '',
      responsible: item.responsible || '', lastReviewedAt: item.lastReviewedAt || '',
    });
    setError('');
    setShowForm(true);
  };

  const [submit, submitting] = useSubmitGuard(async (e) => {
    e.preventDefault();
    setError('');
    const payload = {
      ...form,
      article: form.article || null,
      evidenceTemplateId: form.evidenceTemplateId || null,
      evidenceNotes: form.evidenceNotes || null,
      responsible: form.responsible || null,
      lastReviewedAt: form.lastReviewedAt || null,
    };
    try {
      if (editingId) await hseqLegalRequirementsApi.update(editingId, payload);
      else await hseqLegalRequirementsApi.create(payload);
      setShowForm(false);
      setForm(EMPTY_FORM);
      setEditingId(null);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  });

  const remove = async (item) => {
    if (!window.confirm(`¿Eliminar el requisito "${item.regulation}"?`)) return;
    setError('');
    try {
      await hseqLegalRequirementsApi.remove(item.id);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  return (
    <Card title="Matriz de requisitos legales" actions={
      <Button onClick={() => (showForm ? setShowForm(false) : startCreate())}>{showForm ? 'Cancelar' : '+ Nuevo requisito'}</Button>
    }>
      <p className="text-sm text-gray-500 mb-3">
        Normas aplicables al SG-SST, su estado de cumplimiento y, cuando aplica, qué formato HSEQ sirve de evidencia.
      </p>

      {showForm && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Input label="Categoría" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} required />
          <Input label="Norma" value={form.regulation} onChange={(e) => setForm({ ...form, regulation: e.target.value })} required />
          <Input label="Artículo / sección" value={form.article} onChange={(e) => setForm({ ...form, article: e.target.value })} />
          <Select label="Aplicabilidad" value={form.applicability} onChange={(e) => setForm({ ...form, applicability: e.target.value })}>
            <option value="aplica">Aplica</option>
            <option value="no_aplica">No aplica</option>
          </Select>
          <Select label="Cumplimiento" value={form.complianceStatus} onChange={(e) => setForm({ ...form, complianceStatus: e.target.value })}>
            <option value="cumple">Cumple</option>
            <option value="parcial">Parcial</option>
            <option value="no_cumple">No cumple</option>
          </Select>
          <Select label="Evidencia (formato HSEQ)" value={form.evidenceTemplateId} onChange={(e) => setForm({ ...form, evidenceTemplateId: e.target.value })}>
            <option value="">Sin formato asociado</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}
          </Select>
          <Input label="Responsable" value={form.responsible} onChange={(e) => setForm({ ...form, responsible: e.target.value })} />
          <Input label="Última revisión" type="date" value={form.lastReviewedAt || ''} onChange={(e) => setForm({ ...form, lastReviewedAt: e.target.value })} />

          <TextArea label="Descripción del requisito" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required className="col-span-full lg:col-span-2" rows={2} />
          <TextArea label="Notas de evidencia (si no hay formato asociado)" value={form.evidenceNotes} onChange={(e) => setForm({ ...form, evidenceNotes: e.target.value })} className="col-span-full lg:col-span-2" rows={2} />

          <Button type="submit" className="col-span-full" loading={submitting}>Guardar</Button>
          <div className="col-span-full"><ErrorText>{error}</ErrorText></div>
        </form>
      )}
      {!showForm && <ErrorText>{error}</ErrorText>}

      <Table columns={['Categoría', 'Norma', 'Descripción', 'Aplica', 'Cumplimiento', 'Evidencia', 'Revisión', '']}>
        {items.map((item) => (
          <tr key={item.id} className="border-b border-gray-100 align-top">
            <td className="py-1 pr-3 text-xs">{item.category}</td>
            <td className="py-1 pr-3 text-xs">{item.regulation}{item.article ? ` — ${item.article}` : ''}</td>
            <td className="py-1 pr-3 text-xs max-w-xs">{item.description}</td>
            <td className="py-1 pr-3 text-xs">{item.applicability === 'aplica' ? 'Sí' : 'No'}</td>
            <td className="py-1 pr-3"><Badge color={COMPLIANCE_COLORS[item.complianceStatus]}>{COMPLIANCE_LABELS[item.complianceStatus]}</Badge></td>
            <td className="py-1 pr-3 text-xs">{item.evidenceTemplate ? `${item.evidenceTemplate.code} — ${item.evidenceTemplate.name}` : (item.evidenceNotes || '-')}</td>
            <td className="py-1 pr-3 text-xs text-gray-500">{item.lastReviewedAt ? formatDate(item.lastReviewedAt) : '-'}</td>
            <td className="py-1 pr-3 text-right whitespace-nowrap">
              <button type="button" className="text-blue-600 hover:underline text-xs" onClick={() => startEdit(item)}>Editar</button>
              <button type="button" className="text-red-600 hover:underline text-xs ml-2" onClick={() => remove(item)}>Eliminar</button>
            </td>
          </tr>
        ))}
        {items.length === 0 && <tr><td colSpan={8} className="py-3 text-center text-gray-400">Sin requisitos registrados.</td></tr>}
      </Table>
    </Card>
  );
}
