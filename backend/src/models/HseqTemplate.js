const { DataTypes } = require('sequelize');
const { CODE_TIPOS, SCOPES, TARGET_TYPES } = require('../config/hseqFieldTypes');

// Constructor de plantillas HSEQ configurable por empresa (ver la especificación, sección 2.1) —
// una sola implementación usada desde el menú principal (nivel empresa), cada proyecto (nivel
// contrato) y la pestaña HSEQ de la ficha del trabajador: lo que cambia es el `scope` de cada
// REGISTRO (ver HseqRecord.js), nunca la plantilla en sí, que ya declara qué ámbitos permite.
//
// fieldsSchema es la definición configurable de los campos (ver hseqFieldTypes.js#FIELD_TYPES):
// array de objetos  { key, label, type, required, options?, systemSource?, columns? (para
// tabla_repetible/matriz_trabajador_elemento) }. Se guarda como JSONB (mismo patrón ya usado en
// LaborParameters.js/Company.js) en vez de una tabla de campos normalizada: el motor necesita poder
// crecer con tipos/propiedades nuevos sin migrar el esquema cada vez, y ningún código de negocio
// necesita hacer JOIN/filtro sobre un campo individual — siempre se lee la plantilla completa.
//
// signerRoles: array de { role, label, platformUser } (ver la especificación: "trabajador
// ejecutor, emisor, supervisor, coordinador de alturas, autorizador eléctrico, inspector, y
// Elaboró/Revisó/Aprobó"). platformUser=true => firma dentro de la plataforma (usuario ya
// autenticado); false => firma por link (trabajador o externo, ver HseqRecordSigner.js/fase c).
//
// versionHistory: log append-only [{ version, changedAt, changedBy, summary }] — "control de
// versiones con historial de cambios" sin necesitar una tabla aparte; los HseqRecord ya firmados
// guardan su propio snapshot (templateVersion + fieldsSchemaSnapshot), así que esta plantilla puede
// seguir editándose sin afectar lo ya firmado (ver HseqRecord.js).
module.exports = (sequelize) => {
  const HseqTemplate = sequelize.define('HseqTemplate', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    companyId: { type: DataTypes.UUID, allowNull: true },
    // [PREFIJO]-[TIPO]-[consecutivo] ya resuelto (ver hseqCodingService.js#assignNewCode) —
    // PREFIJO viene de Company.hseqCodePrefix al momento de crearse, TIPO de `codeTipo` abajo.
    code: { type: DataTypes.STRING(20), allowNull: false },
    codeTipo: { type: DataTypes.ENUM(...CODE_TIPOS), allowNull: false },
    // Código del archivo original (ej. "FT-SST-030"), solo de referencia — ver la especificación:
    // "Los códigos que aparecen en este prompt... solo sirven para identificar el archivo
    // original. No los uses como código final." Null para plantillas nuevas sin equivalente previo
    // (ver sección 2.4 de la especificación, "Formatos adicionales propuestos").
    legacyCode: { type: DataTypes.STRING(20), allowNull: true },
    name: { type: DataTypes.STRING, allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    scope: { type: DataTypes.ENUM(...SCOPES), allowNull: false },
    targetType: { type: DataTypes.ENUM(...TARGET_TYPES), allowNull: false },
    fieldsSchema: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    signerRoles: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    // Texto fijo (legal/instructivo) que trae el formato original y no se diligencia — ej. la cita
    // de la Resolución 4272 de 2021 en el permiso de alturas, o el párrafo de constancia/compromiso
    // de la inducción (ver la especificación: "Reproduce fielmente... sus textos legales"). Se
    // imprime arriba del formulario (instructionsText) o al final (footerText); ninguno es un
    // `field` más porque no se diligencia por registro, es el mismo texto siempre.
    instructionsText: { type: DataTypes.TEXT, allowNull: true },
    footerText: { type: DataTypes.TEXT, allowNull: true },
    // Vigencia/periodicidad en días para las alertas de vencimiento (fase d) — null = sin
    // vigencia/no vence (ej. un documento informativo sin periodicidad propia).
    periodicityDays: { type: DataTypes.INTEGER, allowNull: true },
    version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    versionHistory: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    // Una plantilla inactiva deja de ofrecerse para crear registros nuevos, pero los ya creados con
    // ella conservan su historial intacto (mismo criterio que LeaveType.active/WithholdingType.active).
    active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, {
    indexes: [
      { unique: true, fields: ['companyId', 'code'] },
    ],
  });

  HseqTemplate.associate = (models) => {
    HseqTemplate.hasMany(models.HseqRecord, { foreignKey: 'templateId' });
  };

  return HseqTemplate;
};
