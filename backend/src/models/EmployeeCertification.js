const { DataTypes } = require('sequelize');

// Licencias/cursos del trabajador con vencimiento (alturas, CONTE, conducción, etc.) — lista de
// 0..N por trabajador, por eso tabla aparte y no un campo más de Employee (ver auditoría de Fase 0,
// expediente 360°). Alimenta tanto el expediente del trabajador como el Tablero de Personal
// (documentos/cursos por vencer) y, al asignar un Position con requiredCourses, el checklist de
// ingreso compara contra esta tabla.
module.exports = (sequelize) => {
  const EmployeeCertification = sequelize.define('EmployeeCertification', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    companyId: { type: DataTypes.UUID, allowNull: true },
    employeeId: { type: DataTypes.UUID, allowNull: false },
    name: { type: DataTypes.STRING, allowNull: false }, // ej. "Trabajo en alturas", "CONTE", "Licencia C2"
    issueDate: { type: DataTypes.DATEONLY, allowNull: true },
    expiryDate: { type: DataTypes.DATEONLY, allowNull: true },
    filePath: { type: DataTypes.STRING, allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
  });

  EmployeeCertification.associate = (models) => {
    EmployeeCertification.belongsTo(models.Employee, { foreignKey: 'employeeId' });
  };

  return EmployeeCertification;
};
