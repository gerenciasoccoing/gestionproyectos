const { DataTypes } = require('sequelize');

// Auditoría genérica de cambios (quién cambió qué, valor anterior y nuevo) — no existía ningún
// mecanismo reutilizable (MaterialMovementAudit es específico de un solo evento de inventario, ver
// auditoría de Fase 0). Alimentada por auditLogService.js#registerAuditHooks vía afterUpdate, no a
// mano en cada controlador — así ningún cambio se escapa de quedar registrado por olvido.
module.exports = (sequelize) => {
  const AuditLog = sequelize.define('AuditLog', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    companyId: { type: DataTypes.UUID, allowNull: true },
    modelName: { type: DataTypes.STRING, allowNull: false },
    recordId: { type: DataTypes.UUID, allowNull: false },
    field: { type: DataTypes.STRING, allowNull: false },
    oldValue: { type: DataTypes.TEXT, allowNull: true },
    newValue: { type: DataTypes.TEXT, allowNull: true },
    userId: { type: DataTypes.UUID, allowNull: true },
  }, {
    updatedAt: false, // es un registro de hechos pasados: no tiene sentido que se "actualice"
  });

  AuditLog.associate = (models) => {
    AuditLog.belongsTo(models.User, { foreignKey: 'userId' });
  };

  return AuditLog;
};
