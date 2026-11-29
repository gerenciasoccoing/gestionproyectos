const { DataTypes } = require('sequelize');

// Una fila por firmante ESPERADO de un HseqRecord (ver HseqTemplate.signerRoles) — la misma forma
// sirve para "por trabajador" (una sola fila) y "grupal" (varias), a diferencia del resto de la
// app, donde la firma vive inline en el propio documento (ver EmployeeContractDocument.js,
// MaterialMovementSignature.js) porque nunca tuvo que soportar más de un firmante por registro.
//
// signerType distingue CÓMO firma (ver la especificación: "Los firmantes que son usuarios de la
// plataforma firman dentro de ella; los trabajadores y los firmantes externos firman por link") —
// la mecánica del link con código de verificación es de la fase (c), todavía no implementada; por
// ahora este modelo solo registra QUIÉN debe firmar y si ya lo hizo.
module.exports = (sequelize) => {
  const HseqRecordSigner = sequelize.define('HseqRecordSigner', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    companyId: { type: DataTypes.UUID, allowNull: true },
    recordId: { type: DataTypes.UUID, allowNull: false },
    // Clave de rol tal como aparece en HseqTemplate.signerRoles (ej. "emisor", "coordinador_alturas")
    // — permite mostrar "falta firmar: Coordinador de Alturas" sin ambigüedad cuando hay varios
    // firmantes del mismo tipo pero distinto rol (ej. supervisor Y coordinador en el mismo permiso).
    role: { type: DataTypes.STRING, allowNull: false },
    signerType: { type: DataTypes.ENUM('plataforma', 'trabajador', 'externo'), allowNull: false },
    // Exactamente uno de los dos según signerType ('trabajador' -> employeeId; 'plataforma' ->
    // userId; 'externo' -> ninguno, solo se identifica por `name` al momento de firmar).
    employeeId: { type: DataTypes.UUID, allowNull: true },
    userId: { type: DataTypes.UUID, allowNull: true },
    // Nombre para mostrar — copiado al crear el registro (del trabajador/usuario asignado) o
    // diligenciado al firmar (externo); así la lista de firmantes es legible sin JOIN.
    name: { type: DataTypes.STRING, allowNull: true },
    status: { type: DataTypes.ENUM('pendiente', 'firmado'), allowNull: false, defaultValue: 'pendiente' },
    signedAt: { type: DataTypes.DATE, allowNull: true },
    signatureImagePath: { type: DataTypes.STRING, allowNull: true },
  });

  HseqRecordSigner.associate = (models) => {
    HseqRecordSigner.belongsTo(models.HseqRecord, { foreignKey: 'recordId' });
    HseqRecordSigner.belongsTo(models.Employee, { foreignKey: 'employeeId' });
    HseqRecordSigner.belongsTo(models.User, { foreignKey: 'userId' });
  };

  return HseqRecordSigner;
};
