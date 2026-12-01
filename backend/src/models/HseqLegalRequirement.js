const { DataTypes } = require('sequelize');

// Matriz de requisitos legales del SG-SST (fase d, ver la especificación) — un registro por
// norma/artículo aplicable, con su estado de cumplimiento y, opcionalmente, qué formato HSEQ sirve
// de evidencia (ej. "Resolución 4272 de 2021, Art. 15" -> Permiso de trabajo en alturas). A nivel
// de empresa únicamente (sin projectId): es un registro de cumplimiento normativo de la empresa
// como un todo, no algo que varíe por contrato — mismo criterio que HseqTemplate.
module.exports = (sequelize) => {
  const HseqLegalRequirement = sequelize.define('HseqLegalRequirement', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    companyId: { type: DataTypes.UUID, allowNull: true },
    category: { type: DataTypes.STRING, allowNull: false },
    regulation: { type: DataTypes.STRING, allowNull: false },
    article: { type: DataTypes.STRING, allowNull: true },
    description: { type: DataTypes.TEXT, allowNull: false },
    applicability: { type: DataTypes.ENUM('aplica', 'no_aplica'), allowNull: false, defaultValue: 'aplica' },
    complianceStatus: { type: DataTypes.ENUM('cumple', 'no_cumple', 'parcial'), allowNull: false, defaultValue: 'no_cumple' },
    // Referencia al formato HSEQ que sirve de evidencia de cumplimiento (ej. el permiso de
    // alturas evidencia la Resolución 4272/2021) — opcional: no todo requisito tiene un formato
    // propio de este motor (algunos se evidencian con documentos externos, ver evidenceNotes).
    evidenceTemplateId: { type: DataTypes.UUID, allowNull: true },
    evidenceNotes: { type: DataTypes.TEXT, allowNull: true },
    responsible: { type: DataTypes.STRING, allowNull: true },
    lastReviewedAt: { type: DataTypes.DATEONLY, allowNull: true },
  });

  HseqLegalRequirement.associate = (models) => {
    HseqLegalRequirement.belongsTo(models.HseqTemplate, { foreignKey: 'evidenceTemplateId', as: 'evidenceTemplate' });
  };

  return HseqLegalRequirement;
};
