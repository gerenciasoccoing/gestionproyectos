// Siembra los parámetros legales NACIONALES iniciales (ver models/NationalLaborParameters.js) —
// NO son datos de una empresa, por eso este script usa la conexión de administración directamente
// (igual que seedHseqBaseTemplates.js), sin runWithCompany. Idempotente: si ya existe una fila con
// la misma effectiveDate, no la duplica ni la pisa (para volver a cambiar un valor ya sembrado se
// usa el futuro endpoint de superadmin, no este script).
//
// Ejecutar una sola vez por entorno: `node src/scripts/seedNationalLaborParameters.js`.
//
// Valores confirmados por el usuario (Colombia, vigentes desde el 1 de enero de 2027):
// - SMLV $1.927.746 y auxilio de transporte $294.254 (Decretos 1985 y 1986 de 2026).
// - Recargo dominical/festivo: 90% hasta el 30 de junio de 2027, 100% desde el 1 de julio de 2027
//   (Ley 2466 de 2025) — de ahí las DOS filas con effectiveDate distinta.
// El resto de porcentajes/topes (horas extra, salud/pensión, fondo de solidaridad, tramos de
// incapacidad) se mantienen en los mismos valores vigentes a 2026 ya usados en el resto de la
// plataforma (ver LaborParameters.js) — no cambiaron con estos decretos; si tu asesor laboral
// confirma un cambio en alguno, se ajusta la fila correspondiente desde el panel de
// superadministrador (Fase 1), no editando este script.
require('dotenv').config();
const { sequelize, NationalLaborParameters } = require('../models/adminModels');

const ROWS = [
  {
    effectiveDate: '2027-01-01',
    effectiveUntil: '2027-06-30',
    legalSource: 'Decretos 1985 y 1986 de 2026 (SMLV y auxilio de transporte); Ley 2466 de 2025 (recargo dominical/festivo 90% hasta el 30 de junio de 2027)',
    smlv: 1927746,
    auxTransporte: 294254,
    recargoDominicalPercent: 90,
    notes: 'Parámetros nacionales iniciales 2027, primer semestre.',
  },
  {
    effectiveDate: '2027-07-01',
    effectiveUntil: null,
    legalSource: 'Ley 2466 de 2025 — recargo dominical/festivo sube a 100% desde el 1 de julio de 2027',
    smlv: 1927746,
    auxTransporte: 294254,
    recargoDominicalPercent: 100,
    notes: 'Mismos valores del primer semestre de 2027, salvo el recargo dominical/festivo que sube a 100%.',
  },
];

async function run() {
  for (const row of ROWS) {
    const [, created] = await NationalLaborParameters.findOrCreate({
      where: { effectiveDate: row.effectiveDate },
      defaults: row,
    });
    console.log(created
      ? `Creado NationalLaborParameters vigente desde ${row.effectiveDate}.`
      : `Ya existía NationalLaborParameters vigente desde ${row.effectiveDate}, no se modificó.`);
  }
}

run()
  .then(() => sequelize.close())
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
