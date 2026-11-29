const { DataTypes } = require('sequelize');
const { SCOPES } = require('../config/hseqFieldTypes');

// Un registro HSEQ real (un ATS diligenciado, un permiso de alturas, una autoevaluación de
// contrato, etc.) — la misma tabla para TODOS los formatos, sea cual sea su plantilla: el "qué
// campos tiene" lo define fieldsSchemaSnapshot, nunca una columna nueva por formato (ver la
// especificación: "cero duplicación"). Usada igual desde el menú principal (scope='empresa'),
// cada proyecto (scope='contrato') y la pestaña HSEQ de la ficha del trabajador (que simplemente
// filtra por employeeId sin importar el scope).
//
// templateVersion/fieldsSchemaSnapshot se copian de la plantilla AL CREARSE el registro (no se
// vuelven a leer de HseqTemplate después) — así, si alguien edita la plantilla más adelante
// (agrega/quita un campo, cambia una opción), los registros ya creados siguen siendo legibles e
// imprimibles exactamente como se diligenciaron, igual criterio que
// EmployeeContractDocument.objectAtIssue/valueAtIssue con la ficha del trabajador.
module.exports = (sequelize) => {
  const HseqRecord = sequelize.define('HseqRecord', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    companyId: { type: DataTypes.UUID, allowNull: true },
    templateId: { type: DataTypes.UUID, allowNull: false },
    templateVersion: { type: DataTypes.INTEGER, allowNull: false },
    fieldsSchemaSnapshot: { type: DataTypes.JSONB, allowNull: false },
    // Código de la plantilla AL MOMENTO de crearse este registro (ver HseqTemplate.code) — el
    // Administrador puede editar el código de una plantilla después (ver la especificación); esto
    // es lo que de verdad identifica el documento en su propio historial/PDF, sin recalcularse.
    code: { type: DataTypes.STRING(20), allowNull: false },
    scope: { type: DataTypes.ENUM(...SCOPES.filter((s) => s !== 'ambos')), allowNull: false },
    // Obligatorio cuando scope='contrato' (una plantilla de ámbito "ambos" puede generar registros
    // de cualquiera de los dos); null cuando scope='empresa' — validado en el controlador, no acá
    // (un ENUM/CHECK de Postgres no puede expresar "null según el valor de otra columna" sin un
    // CONSTRAINT aparte, y el resto de esta app resuelve esta misma regla a nivel de controlador,
    // ver employeeController.js#projectId).
    projectId: { type: DataTypes.UUID, allowNull: true },
    // El trabajador "sujeto" del registro cuando la plantilla es targetType='trabajador' (ver
    // HseqTemplate.js) — null para 'grupal' (los sujetos son los HseqRecordSigner) y 'documento'
    // (no tiene un trabajador sujeto, ej. una política de la empresa).
    employeeId: { type: DataTypes.UUID, allowNull: true },
    // Valores diligenciados, por field.key (ver fieldsSchemaSnapshot) — igual criterio JSONB que
    // HseqTemplate.fieldsSchema: la forma exacta de `data` depende 100% de la plantilla, ninguna
    // columna de negocio necesita leer un campo individual fuera del renderizador de PDF.
    data: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
    // 'borrador': falta diligenciar o falta alguna firma requerida. 'completado': todos los
    // firmantes requeridos ya firmaron (o la plantilla no exige firma, ver HseqTemplate.signerRoles
    // vacío) — ver hseqRecordService.js#recomputeStatus, recalculado cada vez que cambia un
    // HseqRecordSigner, nunca puesto a mano desde el controlador.
    status: { type: DataTypes.ENUM('borrador', 'completado'), allowNull: false, defaultValue: 'borrador' },
    pdfFilePath: { type: DataTypes.STRING, allowNull: true },
    createdBy: { type: DataTypes.UUID, allowNull: true },
  });

  HseqRecord.associate = (models) => {
    HseqRecord.belongsTo(models.HseqTemplate, { foreignKey: 'templateId' });
    HseqRecord.belongsTo(models.Project, { foreignKey: 'projectId' });
    HseqRecord.belongsTo(models.Employee, { foreignKey: 'employeeId' });
    HseqRecord.hasMany(models.HseqRecordSigner, { foreignKey: 'recordId', as: 'signers' });
  };

  return HseqRecord;
};
