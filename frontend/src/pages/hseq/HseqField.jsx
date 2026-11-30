import { Input, Select, formatDate } from '../../components/ui';

// Un solo renderizador de campo HSEQ, dirigido 100% por field.type (ver seedHseqBaseTemplates.js y
// pdfService.js#renderHseqField, con quien este componente mantiene el mismo contrato de datos —
// lo que esto guarda en `value` es exactamente lo que ese PDF lee de record.data[field.key]).
// editable=false lo usa la vista de un registro ya creado; editable=true el formulario de
// creación/edición (mismo componente, sin duplicar la lógica de cada tipo en dos sitios).
const SI_NO_NA_OPTIONS = [
  { value: 'si', label: 'Sí' },
  { value: 'no', label: 'No' },
  { value: 'na', label: 'N.A.' },
];

function RatingButtons({ options, value, onChange, editable, size = 'sm' }) {
  if (!editable) {
    return <span className="font-semibold">{value || '-'}</span>;
  }
  const pad = size === 'xs' ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-1 text-xs';
  return (
    <div className="flex gap-1 flex-wrap">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          className={`${pad} rounded border font-medium ${value === opt ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

function FixedRowsField({ field, value, onChange, editable }) {
  const answers = value || {};
  const setAnswer = (key, rating) => onChange({ ...answers, [key]: rating });
  const ratingOptions = field.ratingOptions || ['Sí', 'No'];
  let lastGroup = null;
  return (
    <div className="border border-gray-200 rounded overflow-hidden">
      {field.fixedRows.map((row) => {
        const showGroup = row.group && row.group !== lastGroup;
        lastGroup = row.group;
        return (
          <div key={row.key}>
            {showGroup && <div className="bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-600">{row.group}</div>}
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-t border-gray-100 text-sm">
              <span className="flex-1">{row.numero ? `${row.numero}. ` : ''}{row.item}</span>
              <RatingButtons options={ratingOptions} value={answers[row.key]} onChange={(v) => setAnswer(row.key, v)} editable={editable} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RepeatableTableField({ field, value, onChange, editable }) {
  const columns = field.columns.map((c) => (typeof c === 'string' ? { key: c, label: c } : c));
  const rows = Array.isArray(value) ? value : [];
  const setRows = (next) => onChange(next);
  const updateCell = (i, key, text) => setRows(rows.map((r, idx) => (idx === i ? { ...r, [key]: text } : r)));
  const addRow = () => setRows([...rows, Object.fromEntries(columns.map((c) => [c.key, '']))]);
  const removeRow = (i) => setRows(rows.filter((_, idx) => idx !== i));
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border border-gray-200">
          <thead>
            <tr className="bg-gray-50">
              {columns.map((c) => <th key={c.key} className="border border-gray-200 px-2 py-1 text-left font-medium text-gray-600">{c.label}</th>)}
              {editable && <th className="border border-gray-200 w-8"></th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={columns.length + 1} className="px-2 py-2 text-center text-gray-400 text-xs">-</td></tr>
            )}
            {rows.map((row, i) => (
              <tr key={i}>
                {columns.map((c) => (
                  <td key={c.key} className="border border-gray-200 px-1 py-1 align-top">
                    {editable ? (
                      <textarea
                        className="w-full border-0 focus:outline-none focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5 text-sm resize-none"
                        rows={2}
                        value={row[c.key] || ''}
                        onChange={(e) => updateCell(i, c.key, e.target.value)}
                      />
                    ) : (row[c.key] || '-')}
                  </td>
                ))}
                {editable && (
                  <td className="border border-gray-200 text-center">
                    <button type="button" className="text-red-500 hover:underline text-xs" onClick={() => removeRow(i)}>×</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable && (
        <button type="button" className="text-xs text-blue-600 hover:underline mt-1" onClick={addRow}>+ Agregar fila</button>
      )}
    </div>
  );
}

function WorkerElementMatrixField({ field, value, onChange, editable }) {
  const columns = field.columns.map((c) => (typeof c === 'string' ? { key: c, label: c } : c));
  const subColumns = field.subColumns || [''];
  const ratingOptions = field.ratingOptions || ['B', 'R'];
  const workers = Array.isArray(value) ? value : [];

  const updateWorker = (i, patch) => onChange(workers.map((w, idx) => (idx === i ? { ...w, ...patch } : w)));
  const setRating = (i, elKey, sub, rating) => {
    const w = workers[i];
    updateWorker(i, { ratings: { ...(w.ratings || {}), [elKey]: { ...(w.ratings?.[elKey] || {}), [sub]: rating } } });
  };

  if (workers.length === 0) {
    return <p className="text-sm text-gray-400">Sin trabajadores asignados a este contrato.</p>;
  }

  return (
    <div className="space-y-3">
      {workers.map((w, i) => (
        <div key={i} className="border border-gray-200 rounded p-2">
          <div className="text-sm font-medium mb-1">{w.nombre} <span className="text-gray-400 text-xs">{w.cedula} · {w.cargo}</span></div>
          <div className="overflow-x-auto">
            <table className="text-xs border border-gray-200">
              <thead>
                <tr className="bg-gray-50">
                  <th className="border border-gray-200 px-1 py-0.5"></th>
                  {columns.map((c) => <th key={c.key} className="border border-gray-200 px-1 py-0.5">{c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {subColumns.map((sub) => (
                  <tr key={sub || '_'}>
                    <td className="border border-gray-200 px-1 py-0.5 font-medium">{sub}</td>
                    {columns.map((c) => (
                      <td key={c.key} className="border border-gray-200 px-1 py-0.5">
                        <RatingButtons options={ratingOptions} value={w.ratings?.[c.key]?.[sub]} onChange={(v) => setRating(i, c.key, sub, v)} editable={editable} size="xs" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {field.hasObservaciones && (
            editable ? (
              <input
                className="w-full border border-gray-300 rounded px-2 py-1 text-xs mt-1"
                placeholder="Observaciones"
                value={w.observaciones || ''}
                onChange={(e) => updateWorker(i, { observaciones: e.target.value })}
              />
            ) : w.observaciones ? <p className="text-xs text-gray-500 mt-1">{w.observaciones}</p> : null
          )}
        </div>
      ))}
    </div>
  );
}

function SeleccionField({ field, value, onChange, editable }) {
  const selected = Array.isArray(value) ? value : (value ? [value] : []);
  if (!editable) {
    return <span>{selected.length ? selected.join(', ') : '-'}</span>;
  }
  const toggle = (opt) => {
    onChange(selected.includes(opt) ? selected.filter((o) => o !== opt) : [...selected, opt]);
  };
  return (
    <div className="flex flex-wrap gap-2">
      {field.options.map((opt) => (
        <label key={opt} className="flex items-center gap-1 text-sm bg-gray-50 border border-gray-200 rounded px-2 py-1">
          <input type="checkbox" checked={selected.includes(opt)} onChange={() => toggle(opt)} />
          {opt}
        </label>
      ))}
    </div>
  );
}

// Para pasarle el label directamente a Input/Select (que ya envuelven el control en su propio
// <label>, ver ui.jsx) — nunca como un <label> propio aparte, que quedaría sin asociar al control
// real y además rompe cualquier test/accesibilidad que busque el input por su texto de label.
function fieldLabelText(field) {
  return field.required ? `${field.label} *` : field.label;
}

// Envuelve un campo de vista (solo lectura) o un widget compuesto (tabla/matriz/selección) que
// arma su propio layout interno sin pasar por Input/Select — ver fieldLabelText arriba para los
// campos simples editables, que SÍ necesitan ir dentro del <label> real del control.
function SimpleFieldRow({ field, children }) {
  return (
    <div className="mb-3">
      <label className="block text-sm text-gray-600 mb-1">{field.label}{field.required && <span className="text-red-500"> *</span>}</label>
      {children}
    </div>
  );
}

export default function HseqField({ field, value, onChange, editable = false }) {
  if (field.type === 'tabla_repetible' && field.fixedRows) {
    return <SimpleFieldRow field={field}><FixedRowsField field={field} value={value} onChange={onChange} editable={editable} /></SimpleFieldRow>;
  }
  if (field.type === 'tabla_repetible') {
    return <SimpleFieldRow field={field}><RepeatableTableField field={field} value={value} onChange={onChange} editable={editable} /></SimpleFieldRow>;
  }
  if (field.type === 'matriz_trabajador_elemento') {
    return <SimpleFieldRow field={field}><WorkerElementMatrixField field={field} value={value} onChange={onChange} editable={editable} /></SimpleFieldRow>;
  }
  if (field.type === 'seleccion') {
    return <SimpleFieldRow field={field}><SeleccionField field={field} value={value} onChange={onChange} editable={editable} /></SimpleFieldRow>;
  }
  if (field.type === 'si_no_na') {
    if (!editable) {
      return <SimpleFieldRow field={field}><span>{SI_NO_NA_OPTIONS.find((o) => o.value === value)?.label || '-'}</span></SimpleFieldRow>;
    }
    return (
      <div className="mb-3">
        <Select label={fieldLabelText(field)} value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">-</option>
          {SI_NO_NA_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </div>
    );
  }
  if (field.type === 'archivo') {
    // Diferido: ver la especificación — los campos 'archivo' quedan fuera de este primer alcance
    // de la pantalla de registros (solo lo tiene Autoevaluación, y es opcional).
    return null;
  }
  // texto / numero / fecha / hora
  if (!editable) {
    return <SimpleFieldRow field={field}><span>{field.type === 'fecha' ? formatDate(value) : (value ?? '-')}</span></SimpleFieldRow>;
  }
  const inputType = { numero: 'number', fecha: 'date', hora: 'time' }[field.type] || 'text';
  return (
    <div className="mb-3">
      <Input label={fieldLabelText(field)} type={inputType} value={value ?? ''} onChange={(e) => onChange(e.target.value)} required={field.required} />
    </div>
  );
}
