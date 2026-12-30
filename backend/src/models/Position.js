const { DataTypes } = require('sequelize');

// Catálogo de cargos de la empresa (antes no existía: Employee.position y
// EmployeeAssignment.position eran texto libre, que se conserva sin tocar — ver Employee.js). Al
// asignar un positionId a un trabajador/asignación se heredan estos requisitos hacia su checklist
// de documentos (ver employeeController.js#computeDocumentChecklist, Fase 1e). Listas en JSONB en
// vez de tablas relacionadas aparte (mismo criterio que HseqTemplate.fieldsSchema/
// LaborParameters.solidarityFundBrackets): son listas cortas de texto que cambian junto con el
// cargo, no entidades con vida propia.
module.exports = (sequelize) => {
  const Position = sequelize.define('Position', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    companyId: { type: DataTypes.UUID, allowNull: true },
    name: { type: DataTypes.STRING, allowNull: false },
    functions: { type: DataTypes.TEXT, allowNull: true },
    profile: { type: DataTypes.TEXT, allowNull: true },
    // Clase de riesgo ARL (Decreto 1607 de 2002): I (mínimo) a V (máximo).
    arlRiskClass: { type: DataTypes.ENUM('I', 'II', 'III', 'IV', 'V'), allowNull: true },
    salaryRangeMin: { type: DataTypes.DECIMAL(18, 2), allowNull: true, validate: { min: 0 } },
    salaryRangeMax: { type: DataTypes.DECIMAL(18, 2), allowNull: true, validate: { min: 0 } },
    // Cada elemento: { name: 'Examen de ingreso' } — strings simples, sin catálogo propio (ver
    // comentario de arriba). requiredDocuments cubre lo no armonizado en otra tabla ya existente
    // (cédula/EPS/pensión/ARL siempre se exigen, no hace falta listarlos acá).
    requiredExams: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    requiredCourses: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    requiredEpp: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    requiredDocuments: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    organizationalParentId: { type: DataTypes.UUID, allowNull: true }, // organigrama (Fase 1e)
    active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  });

  Position.associate = (models) => {
    Position.belongsTo(Position, { foreignKey: 'organizationalParentId', as: 'parent' });
    Position.hasMany(Position, { foreignKey: 'organizationalParentId', as: 'children' });
    Position.hasMany(models.Employee, { foreignKey: 'positionId', as: 'employees' });
  };

  return Position;
};
