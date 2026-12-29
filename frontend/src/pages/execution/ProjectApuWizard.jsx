import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { budgetApi } from '../../api';
import { Button, Input, Badge, ErrorText, extractError, money } from '../../components/ui';

const CATEGORIES = [
  { key: 'materials', labelKey: 'materials' },
  { key: 'labor', labelKey: 'labor' },
  { key: 'equipment', labelKey: 'equipment' },
  { key: 'transport', labelKey: 'transport' },
];

function resourceListTotal(list) {
  return (list || []).reduce((s, r) => s + Number(r.quantity || 0) * Number(r.unitValue || 0), 0);
}

// Mismo cálculo que backend/src/services/apuLaborResourceService.js#resolveLaborRow — aquí es SOLO
// para que la vista previa reaccione al instante mientras el usuario edita; el backend vuelve a
// calcular todo con sus propios datos al confirmar (nunca se confía en lo que mande el navegador).
function recomputeLaborRow(r) {
  const quantity = Number(r.quantity);
  const yieldVal = Number(r.yield);
  const dailyValue = Number(r.dailyValue);
  const benefitsPercent = r.benefitsPercent === '' || r.benefitsPercent == null ? null : Number(r.benefitsPercent);
  const flags = [];
  if (!(quantity > 0)) flags.push('missing_quantity');
  if (!(dailyValue > 0)) flags.push('missing_daily_value');
  if (r.yield === '' || r.yield == null) flags.push('missing_yield');
  else if (!(yieldVal > 0)) flags.push('zero_or_invalid_yield');
  if (benefitsPercent == null || Number.isNaN(benefitsPercent)) flags.push('missing_benefits');
  else if (benefitsPercent < 0) flags.push('negative_benefits');

  const canCompute = quantity > 0 && dailyValue > 0 && yieldVal > 0 && benefitsPercent != null && !Number.isNaN(benefitsPercent) && benefitsPercent >= 0;
  let calculatedTotal = null;
  let matchesFile = r.matchesFile ?? null;
  if (canCompute) {
    calculatedTotal = (quantity * (dailyValue * (1 + benefitsPercent / 100))) / yieldVal;
    if (r.fileTotal != null) {
      matchesFile = Math.abs(calculatedTotal - Number(r.fileTotal)) <= 1;
      if (!matchesFile) flags.push('total_mismatch');
    }
  }
  return { ...r, quantity, yield: yieldVal, dailyValue, benefitsPercent, calculatedTotal, matchesFile, needsReview: flags.length > 0, flags };
}

function laborRowTotal(r) {
  return r.calculatedTotal != null ? r.calculatedTotal : resourceListTotal([r]);
}

// Modo "con APU" de Presupuesto del Proyecto: (1) escanea la lista de ítems con IA (mismo
// extractor que el modo sin APU), el usuario la revisa; (2) confirmada la lista, por cada ítem se
// escanea con IA su análisis unitario (del mismo archivo o de uno adicional para ese ítem), en
// las 4 categorías estándar (materiales/mano de obra/equipos/transporte), también editable; (3)
// un solo "Confirmar todo" crea el presupuesto completo (ítems + sus APU privados de este
// proyecto) en una sola operación — nunca toca la Base de Precios global (ver
// projectApuService.js en el backend).
export default function ProjectApuWizard({ projectId, ensureBudget, onDone, onCancel }) {
  const { t } = useTranslation();
  const [mainFile, setMainFile] = useState(null);
  const [scanningItems, setScanningItems] = useState(false);
  const [itemsError, setItemsError] = useState('');
  const [items, setItems] = useState(null);
  const [itemsConfirmed, setItemsConfirmed] = useState(false);
  const [apus, setApus] = useState({});
  const [apuFiles, setApuFiles] = useState({});
  const [scanningApuIdx, setScanningApuIdx] = useState(null);
  const [apuErrors, setApuErrors] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');

  const scanItems = async () => {
    if (!mainFile) return;
    setScanningItems(true);
    setItemsError('');
    try {
      const fd = new FormData();
      fd.append('file', mainFile);
      const result = await budgetApi.scanItems(projectId, fd);
      setItems(result.items.map((it) => ({
        description: it.description || '',
        unit: it.unit || '',
        quantity: it.quantity != null ? String(it.quantity) : '',
      })));
    } catch (err) {
      setItemsError(extractError(err));
    } finally {
      setScanningItems(false);
    }
  };

  const updateItemField = (idx, field, value) => setItems((list) => list.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  const removeItemRow = (idx) => {
    setItems((list) => list.filter((_, i) => i !== idx));
    setApus((prev) => {
      const next = {};
      Object.entries(prev).forEach(([k, v]) => { if (Number(k) !== idx) next[Number(k) < idx ? k : Number(k) - 1] = v; });
      return next;
    });
  };

  const scanApuFor = async (idx) => {
    const it = items[idx];
    const file = apuFiles[idx] || mainFile;
    if (!file || !it.description) return;
    setScanningApuIdx(idx);
    setApuErrors((e) => ({ ...e, [idx]: '' }));
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('itemDescription', it.description);
      const result = await budgetApi.scanItemApu(projectId, fd);
      setApus((prev) => ({ ...prev, [idx]: { ...result, labor: (result.labor || []).map(recomputeLaborRow) } }));
    } catch (err) {
      setApuErrors((e) => ({ ...e, [idx]: extractError(err) }));
    } finally {
      setScanningApuIdx(null);
    }
  };

  const updateResourceField = (idx, category, rIdx, field, value) => {
    setApus((prev) => {
      const apu = prev[idx];
      if (!apu) return prev;
      const list = apu[category].map((r, i) => {
        if (i !== rIdx) return r;
        const updated = { ...r, [field]: value };
        return category === 'labor' ? recomputeLaborRow(updated) : updated;
      });
      return { ...prev, [idx]: { ...apu, [category]: list } };
    });
  };
  const removeResourceRow = (idx, category, rIdx) => {
    setApus((prev) => {
      const apu = prev[idx];
      if (!apu) return prev;
      return { ...prev, [idx]: { ...apu, [category]: apu[category].filter((_, i) => i !== rIdx) } };
    });
  };
  const addResourceRow = (idx, category) => {
    setApus((prev) => {
      const apu = prev[idx] || { materials: [], labor: [], equipment: [], transport: [] };
      const blank = category === 'labor'
        ? { name: '', unit: '', quantity: '', yield: '', dailyValue: '', benefitsPercent: '', fileTotal: null, needsReview: true, flags: ['missing_quantity', 'missing_daily_value', 'missing_yield', 'missing_benefits'] }
        : { name: '', unit: '', quantity: '', unitValue: '' };
      return { ...prev, [idx]: { ...apu, [category]: [...apu[category], blank] } };
    });
  };

  const allItemsHaveApu = items && items.length > 0 && items.every((_, idx) => {
    const apu = apus[idx];
    return apu && CATEGORIES.some((c) => (apu[c.key] || []).length > 0);
  });
  const anyLaborNeedsReview = items && items.some((_, idx) => (apus[idx]?.labor || []).some((r) => r.needsReview));

  const confirmAll = async () => {
    setConfirmError('');
    setConfirming(true);
    try {
      const budget = await ensureBudget();
      const entries = items.map((it, idx) => {
        const apu = apus[idx] || { materials: [], labor: [], equipment: [], transport: [] };
        const labor = (apu.labor || []).map((r) => ({
          name: r.name, unit: r.unit, quantity: r.quantity, yield: r.yield, dailyValue: r.dailyValue, benefitsPercent: r.benefitsPercent,
        }));
        return {
          item: { unit: it.unit, quantity: it.quantity },
          apu: { name: it.description, unit: it.unit, materials: apu.materials, labor, equipment: apu.equipment, transport: apu.transport },
        };
      });
      await budgetApi.addItemsWithApu(projectId, budget.id, entries);
      onDone();
    } catch (err) {
      setConfirmError(extractError(err));
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="mb-4 border rounded p-3 bg-gray-50">
      <p className="text-sm text-gray-600 mb-3">{t('execution.budget.items.apuWizard.help')}</p>

      {!items && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end mb-2">
          <Input
            label={t('execution.budget.items.apuWizard.mainFile')}
            type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls"
            onChange={(e) => { setMainFile(e.target.files[0]); setItemsError(''); }}
          />
          <Button type="button" disabled={!mainFile || scanningItems} onClick={scanItems}>
            {scanningItems ? t('execution.budget.items.aiScanning') : t('execution.budget.items.apuWizard.scanItems')}
          </Button>
        </div>
      )}
      <ErrorText>{itemsError}</ErrorText>

      {items && !itemsConfirmed && (
        <div className="mt-3">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="py-1 pr-2">{t('execution.budget.items.table.description')}</th>
                  <th className="py-1 pr-2">{t('execution.budget.items.unit')}</th>
                  <th className="py-1 pr-2">{t('execution.budget.items.budgetedQty')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx} className="border-b border-gray-100">
                    <td className="py-1 pr-2">
                      <textarea className="border border-gray-300 rounded px-2 py-1 w-64" rows={2} value={it.description} onChange={(e) => updateItemField(idx, 'description', e.target.value)} />
                    </td>
                    <td className="py-1 pr-2">
                      <input className="border border-gray-300 rounded px-2 py-1 w-16" value={it.unit} onChange={(e) => updateItemField(idx, 'unit', e.target.value)} />
                    </td>
                    <td className="py-1 pr-2">
                      <input className="border border-gray-300 rounded px-2 py-1 w-24 text-right" type="number" min="0" step="0.01" value={it.quantity} onChange={(e) => updateItemField(idx, 'quantity', e.target.value)} />
                    </td>
                    <td className="py-1 pl-2">
                      <button type="button" className="text-red-600 hover:underline text-xs" onClick={() => removeItemRow(idx)}>{t('common.delete')}</button>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && <tr><td colSpan={4} className="py-3 text-center text-gray-400">{t('execution.budget.items.aiPreviewEmpty')}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2 mt-3">
            <Button variant="secondary" onClick={onCancel}>{t('common.cancel')}</Button>
            <Button disabled={items.length === 0} onClick={() => setItemsConfirmed(true)}>
              {t('execution.budget.items.apuWizard.continueToApu')}
            </Button>
          </div>
        </div>
      )}

      {items && itemsConfirmed && (
        <div className="mt-3 space-y-4">
          {items.map((it, idx) => (
            <div key={idx} className="border rounded bg-white p-3">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                <p className="font-medium text-sm">{it.description} <span className="text-gray-400">({Number(it.quantity)} {it.unit})</span></p>
                {apus[idx] ? (
                  <Badge color="green">{t('execution.budget.items.apuWizard.apuLoaded')}</Badge>
                ) : (
                  <Badge color="yellow">{t('execution.budget.items.apuWizard.apuPending')}</Badge>
                )}
              </div>

              <div className="flex flex-wrap items-end gap-2 mb-3">
                <Input
                  label={t('execution.budget.items.apuWizard.itemFile')}
                  type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls"
                  onChange={(e) => setApuFiles((f) => ({ ...f, [idx]: e.target.files[0] }))}
                />
                <p className="text-xs text-gray-400 max-w-xs">{t('execution.budget.items.apuWizard.itemFileNote')}</p>
                <Button type="button" disabled={scanningApuIdx === idx || (!apuFiles[idx] && !mainFile)} onClick={() => scanApuFor(idx)}>
                  {scanningApuIdx === idx ? t('execution.budget.items.aiScanning') : t('execution.budget.items.apuWizard.scanApu')}
                </Button>
              </div>
              <ErrorText>{apuErrors[idx]}</ErrorText>

              {apus[idx] && (
                <div className="space-y-3">
                  {CATEGORIES.map((cat) => (
                    <div key={cat.key}>
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-xs font-semibold text-gray-600">{t(`execution.budget.items.apuWizard.categories.${cat.key}`)}</p>
                        <button type="button" className="text-blue-600 hover:underline text-xs" onClick={() => addResourceRow(idx, cat.key)}>
                          {t('execution.budget.items.apuWizard.addResource')}
                        </button>
                      </div>
                      {apus[idx][cat.key].length === 0 ? (
                        <p className="text-xs text-gray-400">{t('execution.budget.items.apuWizard.noResources')}</p>
                      ) : cat.key === 'labor' ? (
                        <LaborTable
                          rows={apus[idx].labor}
                          onChange={(rIdx, field, value) => updateResourceField(idx, 'labor', rIdx, field, value)}
                          onRemove={(rIdx) => removeResourceRow(idx, 'labor', rIdx)}
                          t={t}
                        />
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-left text-gray-400 border-b">
                                <th className="py-1 pr-2">{t('execution.budget.items.apuWizard.resourceName')}</th>
                                <th className="py-1 pr-2">{t('execution.budget.items.unit')}</th>
                                <th className="py-1 pr-2">{t('execution.budget.items.apuWizard.quantity')}</th>
                                <th className="py-1 pr-2">{t('execution.budget.items.unitValue')}</th>
                                <th className="py-1 pr-2 text-right">{t('execution.budget.items.table.total')}</th>
                                <th></th>
                              </tr>
                            </thead>
                            <tbody>
                              {apus[idx][cat.key].map((r, rIdx) => (
                                <tr key={rIdx} className="border-b border-gray-50">
                                  <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-40" value={r.name} onChange={(e) => updateResourceField(idx, cat.key, rIdx, 'name', e.target.value)} /></td>
                                  <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-14" value={r.unit || ''} onChange={(e) => updateResourceField(idx, cat.key, rIdx, 'unit', e.target.value)} /></td>
                                  <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-20 text-right" type="number" min="0" step="0.0001" value={r.quantity} onChange={(e) => updateResourceField(idx, cat.key, rIdx, 'quantity', e.target.value)} /></td>
                                  <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-24 text-right" type="number" min="0" step="0.01" value={r.unitValue} onChange={(e) => updateResourceField(idx, cat.key, rIdx, 'unitValue', e.target.value)} /></td>
                                  <td className="py-1 pr-2 text-right whitespace-nowrap">{money(Number(r.quantity || 0) * Number(r.unitValue || 0))}</td>
                                  <td className="py-1 pl-2"><button type="button" className="text-red-600 hover:underline" onClick={() => removeResourceRow(idx, cat.key, rIdx)}>{t('common.delete')}</button></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                  <p className="text-sm font-medium text-right">
                    {t('execution.budget.items.apuWizard.apuSubtotal', {
                      amount: money(
                        resourceListTotal(apus[idx].materials) + resourceListTotal(apus[idx].equipment) + resourceListTotal(apus[idx].transport)
                        + apus[idx].labor.reduce((s, r) => s + laborRowTotal(r), 0)
                      ),
                    })}
                  </p>
                  {apus[idx].verification && <ApuVerification verification={apus[idx].verification} t={t} />}
                </div>
              )}
            </div>
          ))}

          <div className="flex items-center gap-3 flex-wrap">
            <Button variant="secondary" onClick={onCancel} disabled={confirming}>{t('common.cancel')}</Button>
            <Button disabled={!allItemsHaveApu || anyLaborNeedsReview || confirming} onClick={confirmAll}>
              {confirming ? t('execution.budget.items.apuWizard.confirming') : t('execution.budget.items.apuWizard.confirmAll')}
            </Button>
            {!allItemsHaveApu && <p className="text-xs text-yellow-700">{t('execution.budget.items.apuWizard.needAllApu')}</p>}
            {allItemsHaveApu && anyLaborNeedsReview && <p className="text-xs text-red-700">{t('execution.budget.items.apuWizard.needLaborReview')}</p>}
          </div>
          <ErrorText>{confirmError}</ErrorText>
        </div>
      )}
    </div>
  );
}

// Tabla de mano de obra con las 7 columnas del archivo (ítem, unidad, cantidad, rendimiento, valor
// día, prestaciones, valor total) + el total calculado por el backend al leer el archivo — las
// filas con algún dato faltante o con un total que no coincide con el del archivo se resaltan en
// rojo y listan el motivo, para que el usuario las revise antes de poder confirmar (nunca se guarda
// un supuesto en silencio).
function LaborTable({ rows, onChange, onRemove, t }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-gray-400 border-b">
            <th className="py-1 pr-2">{t('execution.budget.items.apuWizard.laborTable.name')}</th>
            <th className="py-1 pr-2">{t('execution.budget.items.apuWizard.laborTable.unit')}</th>
            <th className="py-1 pr-2">{t('execution.budget.items.apuWizard.laborTable.quantity')}</th>
            <th className="py-1 pr-2">{t('execution.budget.items.apuWizard.laborTable.yield')}</th>
            <th className="py-1 pr-2">{t('execution.budget.items.apuWizard.laborTable.dailyValue')}</th>
            <th className="py-1 pr-2">{t('execution.budget.items.apuWizard.laborTable.benefits')} %</th>
            <th className="py-1 pr-2 text-right">{t('execution.budget.items.apuWizard.laborTable.fileTotal')}</th>
            <th className="py-1 pr-2 text-right">{t('execution.budget.items.apuWizard.laborTable.calculatedTotal')}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, rIdx) => (
            <tr key={rIdx} className={r.needsReview ? 'border-b border-red-100 bg-red-50' : 'border-b border-gray-50'}>
              <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-36" value={r.name} onChange={(e) => onChange(rIdx, 'name', e.target.value)} /></td>
              <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-12" value={r.unit || ''} onChange={(e) => onChange(rIdx, 'unit', e.target.value)} /></td>
              <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-16 text-right" type="number" min="0" step="0.0001" value={r.quantity ?? ''} onChange={(e) => onChange(rIdx, 'quantity', e.target.value)} /></td>
              <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-16 text-right" type="number" min="0" step="0.0001" value={r.yield ?? ''} onChange={(e) => onChange(rIdx, 'yield', e.target.value)} /></td>
              <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-24 text-right" type="number" min="0" step="0.01" value={r.dailyValue ?? ''} onChange={(e) => onChange(rIdx, 'dailyValue', e.target.value)} /></td>
              <td className="py-1 pr-2"><input className="border border-gray-300 rounded px-1 py-0.5 w-16 text-right" type="number" step="0.01" value={r.benefitsPercent ?? ''} onChange={(e) => onChange(rIdx, 'benefitsPercent', e.target.value)} /></td>
              <td className="py-1 pr-2 text-right whitespace-nowrap">{r.fileTotal != null ? money(r.fileTotal) : '-'}</td>
              <td className={`py-1 pr-2 text-right whitespace-nowrap ${r.matchesFile === false ? 'text-red-700 font-semibold' : ''}`}>
                {r.calculatedTotal != null ? money(r.calculatedTotal) : '-'}
              </td>
              <td className="py-1 pl-2"><button type="button" className="text-red-600 hover:underline" onClick={() => onRemove(rIdx)}>{t('common.delete')}</button></td>
            </tr>
          ))}
          {rows.some((r) => r.needsReview || (r.infoFlags || []).length > 0) && (
            <tr>
              <td colSpan={9} className="pt-1 pb-2">
                {rows.map((r, rIdx) => (
                  <div key={rIdx}>
                    {r.needsReview && (
                      <p className="text-red-700 text-[11px]">
                        <span className="font-semibold">{r.name || `#${rIdx + 1}`}:</span>{' '}
                        {(r.flags || []).map((f) => t(`execution.budget.items.apuWizard.laborFlags.${f}`)).join(' ')}
                      </p>
                    )}
                    {(r.infoFlags || []).length > 0 && (
                      <p className="text-amber-700 text-[11px]">
                        <span className="font-semibold">{r.name || `#${rIdx + 1}`}:</span>{' '}
                        {r.infoFlags.map((f) => t(`execution.budget.items.apuWizard.laborInfoFlags.${f}`)).join(' ')}
                      </p>
                    )}
                  </div>
                ))}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// Resumen de verificación a nivel de todo el APU (subtotales de cada sección + valor unitario)
// contra lo que ya traía el archivo — requisito explícito: mostrar ambos valores, nunca elegir uno
// en silencio cuando no coinciden.
function ApuVerification({ verification: v, t }) {
  const rowsDef = [
    { key: 'materials', calc: v.materialsSubtotal, file: v.fileMaterialsSubtotal, matches: v.materialsMatches },
    { key: 'labor', calc: v.laborSubtotal, file: v.fileLaborSubtotal, matches: v.laborMatches, incomplete: v.laborIncomplete },
    { key: 'equipment', calc: v.equipmentSubtotal, file: v.fileEquipmentSubtotal, matches: v.equipmentMatches },
    { key: 'transport', calc: v.transportSubtotal, file: v.fileTransportSubtotal, matches: v.transportMatches },
    { key: 'apuUnitPrice', calc: v.apuUnitPrice, file: v.fileApuUnitPrice, matches: v.apuUnitPriceMatches, incomplete: v.laborIncomplete },
  ];
  const anyMismatch = rowsDef.some((r) => r.matches === false);
  if (!anyMismatch && rowsDef.every((r) => r.file == null)) return null;
  return (
    <div className="border border-gray-200 rounded p-2 bg-gray-50">
      <p className="text-xs font-semibold text-gray-600 mb-1">{t('execution.budget.items.apuWizard.verification.title')}</p>
      <table className="w-full text-xs">
        <tbody>
          {rowsDef.map((r) => (
            <tr key={r.key} className={r.matches === false ? 'bg-red-50' : ''}>
              <td className="py-0.5 pr-2 text-gray-600">{t(`execution.budget.items.apuWizard.verification.${r.key}`)}</td>
              <td className="py-0.5 pr-2 whitespace-nowrap">{t('execution.budget.items.apuWizard.verification.calculated', { amount: r.calc != null ? money(r.calc) : '-' })}</td>
              <td className="py-0.5 pr-2 whitespace-nowrap">
                {r.file != null ? t('execution.budget.items.apuWizard.verification.fileValue', { amount: money(r.file) }) : t('execution.budget.items.apuWizard.verification.noFileValue')}
              </td>
              <td className="py-0.5 pr-2 whitespace-nowrap">
                {r.incomplete ? (
                  <span className="text-amber-700">{t('execution.budget.items.apuWizard.verification.incomplete')}</span>
                ) : r.matches === true ? (
                  <span className="text-green-700">{t('execution.budget.items.apuWizard.verification.match')}</span>
                ) : r.matches === false ? (
                  <span className="text-red-700 font-semibold">{t('execution.budget.items.apuWizard.verification.mismatch')}</span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
