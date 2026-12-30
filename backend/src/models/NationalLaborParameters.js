const { DataTypes } = require('sequelize');

// Parámetros legales colombianos ÚNICOS A NIVEL NACIONAL — a diferencia de LaborParameters (por
// empresa, ver ese archivo), esta tabla NO lleva companyId: es catálogo global, igual que
// Permission, mantenido una sola vez desde el superadministrador de plataforma
// (platformAdminController.js/platformAdminRoutes.js, autenticado con authenticatePlatformAdmin,
// NO con el login normal de empresa) y leído por TODAS las empresas. Debe listarse en
// TENANT_SCOPING_EXCLUDED (defineModels.js) — no tiene columna companyId, así que ni los hooks de
// la Capa 1 (applyTenantScoping) ni la política RLS de la Capa 2 le aplican (mismo motivo que
// Permission: ver ese comentario en defineModels.js).
//
// Resolución (ver laborCalculations.js#getEffectiveLaborParameters): si la empresa actual tiene su
// propia fila de LaborParameters vigente a la fecha pedida, esa fila manda (es una "anulación"
// explícita de empresa — ya existía antes de esta tabla, y las empresas que ya tenían la suya
// propia la conservan tal cual, sin perder nada). Si la empresa NO tiene ninguna fila vigente a esa
// fecha (el caso de toda empresa nueva desde ahora, ver companyProvisioningService.js), se usa esta
// tabla nacional. Mismos nombres de campo que LaborParameters a propósito (no se duplica la
// explicación de cada uno acá, ver ese archivo) — el motor de cálculo acepta cualquiera de los dos
// objetos indistintamente.
module.exports = (sequelize) => {
  const NationalLaborParameters = sequelize.define('NationalLaborParameters', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    effectiveDate: { type: DataTypes.DATEONLY, allowNull: false },
    // Informativo únicamente (hasta cuándo rigió esta versión) — la resolución real sigue usando
    // "la más reciente cuya effectiveDate no sea posterior a la fecha pedida", igual que
    // LaborParameters; este campo es para que el superadmin vea de un vistazo el rango de vigencia
    // de cada fila sin tener que calcularlo a partir de la siguiente.
    effectiveUntil: { type: DataTypes.DATEONLY, allowNull: true },
    // Obligatorio a propósito (a diferencia de LaborParameters.notes, que es libre): el encargo
    // exige que cada parámetro legal tenga su fuente citada (decreto/ley/resolución), no solo un
    // valor. Ej.: "Decretos 1985 y 1986 de 2026".
    legalSource: { type: DataTypes.TEXT, allowNull: false },

    smlv: { type: DataTypes.DECIMAL(18, 2), allowNull: false, validate: { min: 0 } },
    auxTransporte: { type: DataTypes.DECIMAL(18, 2), allowNull: false, defaultValue: 0, validate: { min: 0 } },
    cesantiasDivisor: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 360 },
    interesesCesantiasPercent: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 12 },
    primaDivisor: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 360 },
    vacacionesDivisor: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 720 },
    topeAuxTransporteSalarios: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 2 },

    horasMensuales: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 210 },
    horaExtraDiurnaPercent: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 25 },
    horaExtraNocturnaPercent: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 75 },
    recargoNocturnoPercent: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 35 },
    // Ley 2466/2025: 90% hasta el 30 de junio de 2027, 100% desde el 1 de julio de 2027 — se
    // resuelve con DOS filas (effectiveDate 2027-01-01 y 2027-07-01), no con un condicional en el
    // código (ver seedNationalLaborParameters.js).
    recargoDominicalPercent: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 90 },
    recargoNocturnoDominicalPercent: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 125 },
    horaExtraDiurnaDominicalPercent: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 115 },
    horaExtraNocturnaDominicalPercent: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 165 },
    horarioNocturnoInicio: { type: DataTypes.STRING(5), allowNull: false, defaultValue: '19:00' },
    horarioNocturnoFin: { type: DataTypes.STRING(5), allowNull: false, defaultValue: '06:00' },
    topeHorasExtraDiarias: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 2 },
    topeHorasExtraSemanales: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 12 },

    saludPercent: { type: DataTypes.DECIMAL(6, 3), allowNull: false, defaultValue: 4 },
    pensionPercent: { type: DataTypes.DECIMAL(6, 3), allowNull: false, defaultValue: 4 },
    solidarityFundBrackets: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [
        { minSmlv: 4, maxSmlv: 16, percent: 1 },
        { minSmlv: 16, maxSmlv: 17, percent: 1.2 },
        { minSmlv: 17, maxSmlv: 18, percent: 1.4 },
        { minSmlv: 18, maxSmlv: 19, percent: 1.6 },
        { minSmlv: 19, maxSmlv: 20, percent: 1.8 },
        { minSmlv: 20, maxSmlv: null, percent: 2 },
      ],
    },
    incapacidadGeneralTramos: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [
        { desde: 1, hasta: 2, percent: 66.67, pagador: 'empleador' },
        { desde: 3, hasta: 90, percent: 66.67, pagador: 'eps' },
        { desde: 91, hasta: 180, percent: 50, pagador: 'eps' },
      ],
    },
    licenciaNoRemuneradaMantieneSeguridadSocial: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    indemnizacionRules: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: { baseDays: 30, extraDaysPerYear: 20, thresholdYears: 1 },
    },

    // --- Reforma pensional (Ley 2381 de 2024) ---
    // Por validar con asesor laboral: la fecha de entrada en vigencia del nuevo régimen de ahorro
    // (pilar contributivo Colpensiones/ACCAI) se ha movido antes; se deja como parámetro para no
    // volver a tocar código si cambia de nuevo. Mientras la fecha efectiva de un cálculo sea
    // anterior a este corte, el motor de liquidación/nómina (Fase 3) debe seguir usando las reglas
    // de Ley 100/Ley 797 ya implementadas en solidarityFundBrackets; desde el corte en adelante,
    // aplica el tope a Colpensiones + excedente a la ACCAI aquí parametrizado.
    pensionReformCutoverDate: { type: DataTypes.DATEONLY, allowNull: true, defaultValue: '2027-04-01' },
    // Hasta cuántos SMLV van a Colpensiones bajo el nuevo régimen; el excedente del salario va a la
    // ACCAI (Ahorro Complementario de Capitalización Individual). Por validar con asesor laboral.
    pensionReformAccaiThresholdSmlv: { type: DataTypes.DECIMAL(6, 2), allowNull: true, defaultValue: 2.3 },

    notes: { type: DataTypes.TEXT },
  });

  return NationalLaborParameters;
};
