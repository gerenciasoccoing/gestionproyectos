const { applyTenantScoping } = require('../utils/applyTenantScoping');

const modelDefiners = [
  require('./Company'),
  require('./PlatformAdmin'),
  require('./SupportAccessLog'),
  require('./CompanyRegistrationRequest'),
  require('./PasswordResetToken'),
  require('./User'),
  require('./Role'),
  require('./Permission'),
  require('./RolePermission'),
  require('./UserRole'),
  require('./ProjectUser'),
  require('./Consortium'),
  require('./Project'),
  require('./Contract'),
  require('./Policy'),
  require('./Minute'),
  require('./Milestone'),
  require('./PriceItem'),
  require('./PriceHistory'),
  require('./APU'),
  require('./APUComponent'),
  require('./Quotation'),
  require('./Budget'),
  require('./BudgetItem'),
  require('./BudgetScheduleItem'),
  require('./ProgressEntry'),
  require('./ProgressPhoto'),
  require('./MarketStudy'),
  require('./PurchaseOrder'),
  require('./PurchaseOrderItem'),
  require('./PurchaseReceipt'),
  require('./PurchaseOrderPayment'),
  require('./MarketStudyQuotation'),
  require('./MarketStudyQuotationItem'),
  require('./Employee'),
  require('./EmployeeAssignment'),
  require('./EmployeeContractDocument'),
  require('./SocialSecurityDocument'),
  require('./SocialSecurityProvider'),
  require('./PaymentReceipt'),
  require('./LaborParameters'),
  require('./Severance'),
  require('./Expense'),
  require('./ExpenseItem'),
  require('./ExpenseTax'),
  require('./ExpenseBudget'),
  require('./Risk'),
  require('./ProjectDeliveryDocument'),
  require('./ThirdParty'),
  require('./PriceListImport'),
  require('./APUPriceHistory'),
  require('./InventoryItem'),
  require('./InventoryCheckout'),
  require('./InventoryCheckoutItem'),
  require('./InventoryCheckin'),
  require('./InventoryConfirmation'),
  require('./CashBox'),
  require('./CashBoxMovement'),
  require('./WithholdingType'),
  require('./CashBoxMovementWithholding'),
  require('./AdminExpenseCategory'),
  require('./PublicHoliday'),
  require('./LeaveType'),
  require('./EmployeeLeave'),
  require('./EmployeeDeduction'),
  require('./VoucherCounter'),
  require('./VoucherSignature'),
  require('./Warehouse'),
  require('./MaterialCategory'),
  require('./Material'),
  require('./MaterialLot'),
  require('./MaterialTransfer'),
  require('./MaterialTransferLine'),
  require('./MaterialMovementSignature'),
  require('./MaterialIssue'),
  require('./MaterialIssueLine'),
  require('./MaterialReturn'),
  require('./MaterialReturnLine'),
  require('./MaterialMovementAudit'),
  require('./HseqTemplate'),
  require('./HseqRecord'),
  require('./HseqRecordSigner'),
  require('./HseqLegalRequirement'),
  require('./NationalLaborParameters'),
  require('./Position'),
  require('./EmployeeCertification'),
  require('./AuditLog'),
];

// Company (la tabla de empresas en sí), Permission (catálogo global fijo de permisos, no datos de
// una empresa), PlatformAdmin (cuentas de operador, no pertenecen a ninguna empresa) y
// SupportAccessLog (auditoría de plataforma, se escribe desde fuera de cualquier contexto de
// empresa) quedan explícitamente afuera del aislamiento multi-tenant — ni los hooks de la Capa 1
// (applyTenantScoping) ni las políticas RLS de la Capa 2 (ver postSyncFixups.js) se les aplican.
const TENANT_SCOPING_EXCLUDED = [
  'Company', 'Permission', 'PlatformAdmin', 'SupportAccessLog',
  'CompanyRegistrationRequest', 'PasswordResetToken',
  // Parámetros legales nacionales (ver NationalLaborParameters.js): catálogo global mantenido
  // desde el superadministrador de plataforma, no datos de una empresa — mismo criterio que
  // Permission.
  'NationalLaborParameters',
];

// Fábrica reutilizable: models/index.js la llama con la conexión restringida (atiende peticiones
// HTTP, con Row-Level Security activa) y models/adminModels.js con la conexión dueña (sync/DDL/
// migraciones, exenta de RLS). Mismas definiciones de modelo en los dos casos — nunca hay que
// mantener dos copias del esquema.
function defineModels(sequelize) {
  const models = {};
  modelDefiners.forEach((define) => {
    const model = define(sequelize);
    models[model.name] = model;
  });

  Object.values(models).forEach((model) => {
    if (model.associate) model.associate(models);
  });

  Object.entries(models).forEach(([name, model]) => {
    if (!TENANT_SCOPING_EXCLUDED.includes(name)) applyTenantScoping(model);
  });

  // Auditoría de campos sensibles (ver auditLogService.js) — acá y no en Employee.js, porque
  // necesita el registro AuditLog ya definido (circularidad: Employee.js se define antes que
  // AuditLog.js en modelDefiners) y porque centraliza en un solo lugar qué modelos/campos quedan
  // vigilados, en vez de que cada archivo de modelo lo decida por su cuenta.
  if (models.Employee) {
    const { registerAuditHooks } = require('../services/auditLogService');
    registerAuditHooks(models.Employee, [
      'salaryValue', 'status', 'exitDate', 'contractType',
      'epsName', 'pensionFundName', 'arlName',
      'bankName', 'bankAccountNumber', 'documentNumber',
      'position', 'positionId',
    ]);
  }

  return models;
}

module.exports = { defineModels, TENANT_SCOPING_EXCLUDED };
