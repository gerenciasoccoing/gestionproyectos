import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { companyApi } from '../../api';
import { Card, Button, Select } from '../../components/ui';

const PAY_FREQUENCIES = ['diario', 'semanal', 'quincenal', 'mensual'];
const ARL_RISK_CLASSES = ['I', 'II', 'III', 'IV', 'V'];

// Asistente inicial de configuración de Personal (Fase 1g): se muestra una sola vez en Personal >
// Inicio mientras Company.personnelSetupCompletedAt sea null (empresas existentes que nunca lo
// vieron, y empresas nuevas recién creadas) — no bloquea el uso del módulo, es un recordatorio que
// se puede posponer (onSkip solo lo oculta en esta sesión del navegador, sin sellar la fecha).
export default function PersonnelSetupWizard({ company, onDone, onSkip }) {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const [payFrequency, setPayFrequency] = useState(company.personnelDefaultPayFrequency || 'mensual');
  const [arlRiskClass, setArlRiskClass] = useState(company.personnelDefaultArlRiskClass || '');
  const [saving, setSaving] = useState(false);

  const finish = async () => {
    setSaving(true);
    try {
      const updated = await companyApi.completePersonnelSetup({
        personnelDefaultPayFrequency: payFrequency,
        personnelDefaultArlRiskClass: arlRiskClass || null,
      });
      onDone(updated);
    } finally {
      setSaving(false);
    }
  };

  const STEPS = [
    t('personnel.setupWizard.step1Title'),
    t('personnel.setupWizard.step2Title'),
    t('personnel.setupWizard.step3Title'),
  ];

  return (
    <Card title={t('personnel.setupWizard.title')} actions={
      <button type="button" className="text-xs text-gray-400 hover:underline" onClick={onSkip}>{t('personnel.setupWizard.skip')}</button>
    }>
      <div className="flex gap-2 mb-4">
        {STEPS.map((label, i) => (
          <div key={i} className={`text-xs px-2 py-1 rounded ${i === step ? 'bg-blue-600 text-white' : i < step ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
            {i + 1}. {label}
          </div>
        ))}
      </div>

      {step === 0 && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">{t('personnel.setupWizard.step1Help')}</p>
          <Select label={t('personnel.setupWizard.payFrequency')} value={payFrequency} onChange={(e) => setPayFrequency(e.target.value)}>
            {PAY_FREQUENCIES.map((f) => <option key={f} value={f}>{t(`personnel.setupWizard.payFrequencyOptions.${f}`)}</option>)}
          </Select>
          <Button onClick={() => setStep(1)}>{t('common.continue')}</Button>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">{t('personnel.setupWizard.step2Help')}</p>
          <Select label={t('personnel.positions.arlRiskClass')} value={arlRiskClass} onChange={(e) => setArlRiskClass(e.target.value)}>
            <option value="">-</option>
            {ARL_RISK_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setStep(0)}>{t('personnel.setupWizard.back')}</Button>
            <Button onClick={() => setStep(2)}>{t('common.continue')}</Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">{t('personnel.setupWizard.step3Help')}</p>
          <Link to="/personnel/positions" className="text-sm text-blue-600 hover:underline">{t('personnel.setupWizard.goToPositions')}</Link>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>{t('personnel.setupWizard.back')}</Button>
            <Button onClick={finish} loading={saving}>{t('personnel.setupWizard.finish')}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
