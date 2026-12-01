const { DataTypes } = require('sequelize');

// Una fila por firmante ESPERADO de un HseqRecord (ver HseqTemplate.signerRoles) — la misma forma
// sirve para "por trabajador" (una sola fila) y "grupal" (varias), a diferencia del resto de la
// app, donde la firma vive inline en el propio documento (ver EmployeeContractDocument.js,
// MaterialMovementSignature.js) porque nunca tuvo que soportar más de un firmante por registro.
//
// signerType distingue CÓMO firma (ver la especificación: "Los firmantes que son usuarios de la
// plataforma firman dentro de ella; los trabajadores y los firmantes externos firman por link") —
// la mecánica de enlace con código de verificación (fase (c), ver hseqSignatureService.js) solo
// aplica a signerType 'trabajador'/'externo': signatureToken*/verificationCode* quedan siempre
// null para un firmante 'plataforma' (ese firma directo, autenticado, sin enlace).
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
    signerIp: { type: DataTypes.STRING, allowNull: true },
    signerUserAgent: { type: DataTypes.STRING, allowNull: true },

    // --- Firma por enlace con código de verificación (fase (c), ver hseqSignatureService.js) ---
    // Correo al que se manda el enlace y el código: para 'trabajador' se copia de Employee.email al
    // solicitar el enlace (y se exige que exista, mismo criterio que contractSignatureService.js);
    // para 'externo' lo captura quien solicita el enlace, ya que no hay ninguna ficha de la que
    // tomarlo. Se guarda acá (no solo se usa al vuelo) para poder reenviar el enlace sin volver a
    // pedirlo.
    email: { type: DataTypes.STRING, allowNull: true },
    // Nunca se guarda el token en claro, solo su hash — mismo criterio que
    // EmployeeContractDocument/VoucherSignature.
    signatureTokenHash: { type: DataTypes.STRING, allowNull: true },
    signatureTokenExpiresAt: { type: DataTypes.DATE, allowNull: true },
    // El código de 6 dígitos tampoco se guarda en claro. Es un paso ADICIONAL al token del enlace
    // (que ya de por sí es largo y de un solo uso, ver voucherSignatureService.js): quien abre el
    // enlace también necesita, en ese momento, acceso a la bandeja de ese correo — el enlace solo
    // ya no alcanza para firmar.
    verificationCodeHash: { type: DataTypes.STRING, allowNull: true },
    verificationCodeExpiresAt: { type: DataTypes.DATE, allowNull: true },
    verificationCodeAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    verificationCodeLastSentAt: { type: DataTypes.DATE, allowNull: true },
    // Una vez correcto, se guarda cuándo — mientras el enlace no venza, no hace falta volver a
    // pedir el código para firmar (ver hseqSignatureService.js#signExternal).
    verificationCodeVerifiedAt: { type: DataTypes.DATE, allowNull: true },
  });

  HseqRecordSigner.associate = (models) => {
    HseqRecordSigner.belongsTo(models.HseqRecord, { foreignKey: 'recordId' });
    HseqRecordSigner.belongsTo(models.Employee, { foreignKey: 'employeeId' });
    HseqRecordSigner.belongsTo(models.User, { foreignKey: 'userId' });
  };

  return HseqRecordSigner;
};
