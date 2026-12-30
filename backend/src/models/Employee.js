const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Employee = sequelize.define('Employee', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    // Aislamiento multi-tenant (ver applyTenantScoping.js): asignado automáticamente por los
    // hooks de Sequelize a partir del usuario autenticado, nunca a mano en un controlador.
    companyId: { type: DataTypes.UUID, allowNull: true },
    // Opcional: null = personal ADMINISTRATIVO (sin proyecto, aparece solo en Personal del menú
    // principal); con valor = personal DE PROYECTO (aparece ahí y, filtrado, dentro del proyecto).
    // Es el mismo registro/tabla en los dos casos — no hay una "vinculación" separada que guardar,
    // se deriva siempre de este campo (ver employeeController.js). allowNull:true a propósito:
    // sync({alter:true}) no podría agregar una columna NOT NULL a una tabla con filas existentes
    // (ver postSyncFixups.js, que igual no necesita backfillear nada acá: todo trabajador ya
    // existente ya tenía un projectId real, así que queda "de proyecto" sin tocarlo).
    projectId: { type: DataTypes.UUID, allowNull: true },
    name: { type: DataTypes.STRING, allowNull: false },
    position: { type: DataTypes.STRING, allowNull: false },
    entryDate: { type: DataTypes.DATEONLY, allowNull: false },
    exitDate: { type: DataTypes.DATEONLY, allowNull: true },
    dedicationHours: { type: DataTypes.DECIMAL(6, 2), allowNull: true, validate: { min: 0 } },
    salaryValue: { type: DataTypes.DECIMAL(18, 2), allowNull: false, validate: { min: 0 } },
    contractFilePath: { type: DataTypes.STRING },
    // Necesario para poder enviarle el link de firma digital de sus contratos/otrosíes (ver
    // contractSignatureService.js) — no existía ningún campo de correo en la ficha del trabajador
    // hasta ahora. Nullable: no se exige al crear/editar, solo se necesita al momento de enviar un
    // documento a firmar.
    email: { type: DataTypes.STRING, allowNull: true },
    status: { type: DataTypes.ENUM('activo', 'retirado'), defaultValue: 'activo' },

    // --- Generación de minutas de contrato (ver contractTemplates.js) ---
    // Todo nullable a propósito: trabajadores creados antes de este cambio quedan con estos
    // campos vacíos y su ficha sigue funcionando igual; solo se exigen (a nivel de controlador,
    // ver contractController.js#assertRequiredFields) al momento de generar un contrato.
    documentType: { type: DataTypes.ENUM('CC', 'CE', 'PASAPORTE', 'PEP'), allowNull: true },
    documentNumber: { type: DataTypes.STRING, allowNull: true },
    address: { type: DataTypes.STRING, allowNull: true },
    city: { type: DataTypes.STRING, allowNull: true },
    phone: { type: DataTypes.STRING, allowNull: true },
    // Determina qué minuta se genera y qué campos son obligatorios (ver CONTRACT_TYPES en
    // contractTemplates.js) — subcontratista_natural/subcontratista_juridica son dos valores
    // distintos en vez de un booleano "esPersonaJuridica" separado, para que el selector del
    // frontend pregunte "natural o jurídica" y ese único campo ya determine todo lo demás.
    contractType: {
      type: DataTypes.ENUM(
        'obra_labor', 'termino_fijo', 'termino_indefinido', 'aprendizaje',
        'prestacion_servicios', 'subcontratista_natural', 'subcontratista_juridica'
      ),
      allowNull: true,
    },
    contractObject: { type: DataTypes.TEXT, allowNull: true },
    // Fecha de terminación DEL CONTRATO (distinta de exitDate, que es cuándo el trabajador
    // realmente se retiró de la empresa — un contrato a término fijo puede vencer y renovarse
    // varias veces sin que exitDate se toque). No aplica a obra_labor/termino_indefinido, donde
    // la terminación no depende de una fecha fija.
    contractEndDate: { type: DataTypes.DATEONLY, allowNull: true },
    epsName: { type: DataTypes.STRING, allowNull: true },
    pensionFundName: { type: DataTypes.STRING, allowNull: true },
    arlName: { type: DataTypes.STRING, allowNull: true },
    cedulaFilePath: { type: DataTypes.STRING, allowNull: true },
    // Solo aplica cuando contractType = 'subcontratista_juridica'.
    subcontractorLegalName: { type: DataTypes.STRING, allowNull: true },
    subcontractorNit: { type: DataTypes.STRING, allowNull: true },
    subcontractorLegalRep: { type: DataTypes.STRING, allowNull: true },
    // Fila "Nacionalidad" de la tabla de datos clave al inicio de cada contrato (ver
    // contractTemplates.js#buildInfoTable). Precargada al crear el trabajador, no se vuelve a
    // pedir al generar el contrato. Trabajadores creados antes de este campo se backfillean en
    // postSyncFixups.js.
    nationality: { type: DataTypes.STRING, allowNull: true, defaultValue: 'Colombiana' },

    // Lista de personal de ingreso (HSEQ, ver la especificación) — nullable a propósito, mismo
    // criterio que el resto de campos de esta ficha: no se exige al crear, solo cuando haga falta
    // (al generar ese formato).
    emergencyContactPhone: { type: DataTypes.STRING, allowNull: true },
    emergencyContactRelationship: { type: DataTypes.STRING, allowNull: true },

    // --- Expediente 360° (Fase 1 del módulo de gestión humana) --- todo nullable/aditivo, mismo
    // criterio que el resto de la ficha: un trabajador ya existente queda con estos campos vacíos y
    // su ficha sigue funcionando igual hasta que alguien los diligencie.
    emergencyContactName: { type: DataTypes.STRING, allowNull: true },
    // Catálogo nuevo (ver Position.js); position (STRING) arriba se conserva TAL CUAL como texto
    // libre histórico — ningún dato existente se pierde ni se reinterpreta. positionId es la
    // vinculación nueva, opcional: un trabajador puede tener su cargo seleccionado del catálogo, su
    // texto libre, o ambos (el texto libre manda en los documentos ya generados, el catálogo solo
    // alimenta la herencia de requisitos hacia adelante).
    positionId: { type: DataTypes.UUID, allowNull: true },
    birthDate: { type: DataTypes.DATEONLY, allowNull: true },
    gender: { type: DataTypes.STRING, allowNull: true },
    maritalStatus: { type: DataTypes.STRING, allowNull: true },
    educationLevel: { type: DataTypes.STRING, allowNull: true },
    // Lista libre de beneficiarios: [{ name, relationship, documentNumber }] — no amerita tabla
    // aparte (no se consulta ni se filtra por beneficiario, solo se muestra/imprime).
    beneficiaries: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    bankName: { type: DataTypes.STRING, allowNull: true },
    bankAccountType: { type: DataTypes.ENUM('ahorros', 'corriente'), allowNull: true },
    bankAccountNumber: { type: DataTypes.STRING, allowNull: true },
    clothingSize: { type: DataTypes.STRING, allowNull: true },
    shoeSize: { type: DataTypes.STRING, allowNull: true },
    education: { type: DataTypes.TEXT, allowNull: true }, // formación (texto libre: títulos/instituciones)
    experience: { type: DataTypes.TEXT, allowNull: true }, // experiencia (texto libre)
    photoFilePath: { type: DataTypes.STRING, allowNull: true },
    // Autorización de tratamiento de datos personales (Ley 1581 de 2012) — separada de la firma de
    // contrato: un trabajador puede autorizar el tratamiento de datos sin que eso dependa de tener
    // ya un contrato generado/firmado.
    dataProcessingAuthorized: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    dataProcessingAuthorizedAt: { type: DataTypes.DATE, allowNull: true },
  });
  // "único por número de cédula dentro de cada empresa; bloquea duplicados" (ver la
  // especificación) — el índice parcial real (WHERE "documentNumber" IS NOT NULL) se crea a mano
  // en postSyncFixups.js#applyEmployeeDocumentNumberUniqueIndex, NO declarado acá en `indexes`:
  // sequelize.sync({alter:true}) intenta crear cualquier índice declarado en el modelo como parte
  // de UN SOLO sync() para TODAS las tablas, y si una empresa ya tenía dos trabajadores con la
  // misma cédula repetida ANTES de este cambio (visto en producción: "could not create unique
  // index... is duplicated"), ese error tumbaba el sync() completo — y con él, el arranque de toda
  // la aplicación, no solo esta validación. Creado aparte y con su propio try/catch, un dato sucio
  // en una empresa ya no bloquea el arranque de las demás.

  Employee.associate = (models) => {
    // belongsTo Project (vía projectId) se mantiene como la asignación PRINCIPAL/actual del
    // trabajador (ver EmployeeAssignment.js para el historial completo multi-contrato) — los
    // generadores de contrato/nómina que ya leían este campo siguen funcionando igual sin cambios;
    // nunca se vuelve a usar como la única fuente de verdad de "a qué proyectos está asignado".
    Employee.belongsTo(models.Project, { foreignKey: 'projectId' });
    Employee.belongsTo(models.Position, { foreignKey: 'positionId', as: 'positionCatalog' });
    Employee.hasMany(models.EmployeeCertification, { foreignKey: 'employeeId', as: 'certifications' });
    Employee.hasMany(models.SocialSecurityDocument, { foreignKey: 'employeeId', as: 'socialSecurityDocuments' });
    Employee.hasMany(models.PaymentReceipt, { foreignKey: 'employeeId', as: 'paymentReceipts' });
    Employee.hasOne(models.Severance, { foreignKey: 'employeeId', as: 'severance' });
    Employee.hasMany(models.EmployeeContractDocument, { foreignKey: 'employeeId', as: 'contractDocuments' });
    Employee.hasMany(models.EmployeeLeave, { foreignKey: 'employeeId', as: 'leaves' });
    Employee.hasMany(models.EmployeeDeduction, { foreignKey: 'employeeId', as: 'deductions' });
    Employee.hasMany(models.EmployeeAssignment, { foreignKey: 'employeeId', as: 'assignments' });
  };

  return Employee;
};
