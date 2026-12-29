const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
// Conexión de administración: este archivo hace DDL (ALTER TABLE, políticas RLS, creación del rol
// restringido) y backfills que cruzan empresas — todo eso exige el rol dueño de las tablas, no el
// restringido que usa la app en tiempo real (ver models/adminModels.js).
const { QueryTypes } = require('sequelize');
const {
  sequelize, Company, CashBox, CashBoxMovement, Project,
  Contract, Employee, Expense, ExpenseItem, ExpenseTax, InventoryItem, Minute, PaymentReceipt, Policy,
  ProgressPhoto, PurchaseReceipt, Severance, SocialSecurityDocument,
  SocialSecurityProvider, ThirdParty, WithholdingType, AdminExpenseCategory, PublicHoliday, LeaveType,
  Warehouse, Permission, Role, Material, MaterialCategory,
} = require('../models/adminModels');
const { TENANT_SCOPING_EXCLUDED } = require('../models/defineModels');
const { runInTransactionContext } = require('../utils/tenantContext');
const { UPLOAD_ROOT } = require('../middleware/upload');
const { DEFAULT_SOCIAL_SECURITY_PROVIDERS } = require('../config/socialSecurityProviders');
const { DEFAULT_WITHHOLDING_TYPES } = require('../config/withholdingTypes');
const { DEFAULT_ADMIN_EXPENSE_CATEGORIES } = require('../config/adminExpenseCategories');
const { DEFAULT_LEAVE_TYPES } = require('../config/leaveTypes');
const { computeColombianHolidays } = require('../config/colombianHolidays');

// Mismo criterio que applyTenantScoping.js: algunos modelos excluidos del aislamiento (ej.
// SupportAccessLog) igual tienen una columna companyId como dato simple (a qué empresa se accedió),
// sin que la FILA esté scopeada a esa empresa — no deben backfillearse como si lo estuvieran ni
// llevar política RLS, o cualquier operador vería solo su propio "companyId" de referencia en vez
// del historial completo de todas las empresas.
function isTenantScopedModel(model) {
  return Boolean(model.rawAttributes.companyId) && !TENANT_SCOPING_EXCLUDED.includes(model.name);
}

// sequelize.sync({ alter: true }) añade columnas nuevas de forma segura, pero no siempre
// relaja restricciones NOT NULL en columnas existentes (limitación conocida en Postgres).
// APUComponent.priceItemId pasó de obligatorio a opcional (los ítems de transporte pueden
// no referenciar un insumo de la base de precios), así que se ajusta aquí explícitamente.
// DROP NOT NULL sobre una columna que ya es nullable no falla (es un no-op), por lo que
// esto es seguro de ejecutar en cada arranque.
// PurchaseOrder.projectId pasó de obligatorio a opcional (una orden puede crearse desde la ficha
// de un proveedor sin proyecto asignado todavía) y se agregó orderNumber (consecutivo para el
// PDF). sync({alter:true}) añade la columna nueva pero no relaja el NOT NULL existente, así que
// se ajusta aquí; y las órdenes que ya existían quedan sin orderNumber tras el alter, así que se
// numeran una sola vez (solo toca filas con orderNumber NULL, por lo que es un no-op en arranques
// posteriores, una vez que toda fila nueva ya se crea con su número asignado por la aplicación).

// Backfillea companyId en TODAS las tablas de negocio hacia la primera empresa existente (en una
// instalación ya migrada, esa es SOCCOING S.A.S.) y luego bloquea la columna con NOT NULL. Recorre
// sequelize.models en vez de una lista de tablas a mano, así que cubre automáticamente cualquier
// modelo nuevo que se agregue más adelante sin tener que acordarse de tocar este archivo.
// En una instalación recién creada (sin ninguna empresa todavía, ej. antes de correr seed.js por
// primera vez) no hay nada que backfillear: todas las tablas están vacías, así que SET NOT NULL
// es seguro igual (no hay filas que puedan violarlo).
async function backfillTenantColumns() {
  const company = await Company.findOne({ order: [['createdAt', 'ASC']] });

  for (const model of Object.values(sequelize.models)) {
    if (!isTenantScopedModel(model)) continue;
    const table = model.getTableName();
    if (company) {
      await sequelize.query(
        `UPDATE "${table}" SET "companyId" = :companyId WHERE "companyId" IS NULL`,
        { replacements: { companyId: company.id } }
      );
    }
    await sequelize.query(`ALTER TABLE "${table}" ALTER COLUMN "companyId" SET NOT NULL`);
  }

  return company;
}

// sync({alter:true}) tiene un problema conocido con `unique: true` puesto directo en una columna
// (a diferencia de un `indexes: [...]` con nombre explícito, que si se detecta bien entre
// reinicios): en cada arranque, si no reconoce la restricción existente como "la misma", agrega
// OTRA restricción UNIQUE nueva en vez de dejar la que ya había — llevaba así, acumulando, desde
// mucho antes de esta migración (67 duplicadas en Roles.name, 68 en Users.email, etc., una por
// cada reinicio del servidor a lo largo de la vida del proyecto). No afecta la integridad de los
// datos (la primera restricción ya garantizaba la unicidad, las demás eran puro peso extra en
// cada INSERT/UPDATE), pero vale la pena dejarlo limpio ya que se está tocando esta misma zona del
// esquema. Idempotente: agrupa por tabla+columnas, y si hay más de una restricción para el mismo
// grupo, deja la primera y borra el resto.
// La unicidad de Roles.name e InventoryItems.code cambió de significado con esta migración: antes
// era global (una sola restricción por columna), ahora es por empresa (companyId + name/code, ver
// Role.js/InventoryItem.js). Las restricciones viejas de una sola columna no se pueden dejar
// NINGUNA — a diferencia de las duplicadas de abajo, donde sí conviene dejar una — porque
// impedirían que dos empresas usen el mismo nombre de rol o código de equipo.
async function dropStaleGlobalUniqueConstraints() {
  const stale = await sequelize.query(`
    SELECT conrelid::regclass::text AS table_name, conname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.contype = 'u' AND cardinality(c.conkey) = 1
      AND ((c.conrelid::regclass::text = '"Roles"' AND a.attname = 'name')
        OR (c.conrelid::regclass::text = '"InventoryItems"' AND a.attname = 'code'))
  `, { type: sequelize.QueryTypes.SELECT });

  for (const { table_name: tableName, conname } of stale) {
    await sequelize.query(`ALTER TABLE ${tableName} DROP CONSTRAINT "${conname}"`);
  }
}

async function dropDuplicateUniqueConstraints() {
  await dropStaleGlobalUniqueConstraints();

  const duplicates = await sequelize.query(`
    SELECT conrelid::regclass::text AS table_name, array_agg(conname::text ORDER BY conname) AS names
    FROM pg_constraint
    WHERE contype = 'u' AND connamespace = 'public'::regnamespace
    GROUP BY conrelid, conkey
    HAVING count(*) > 1
  `, { type: sequelize.QueryTypes.SELECT });

  for (const { table_name: tableName, names } of duplicates) {
    for (const name of names.slice(1)) {
      // eslint-disable-next-line no-await-in-loop
      await sequelize.query(`ALTER TABLE ${tableName} DROP CONSTRAINT "${name}"`);
    }
  }
}

// Namespacing de archivos por empresa (gap señalado en el diseño multi-tenant, endurecido acá):
// hasta ahora todo se guardaba en uploads/{subfolder}/... sin distinguir empresa, así que en
// teoría (adivinando el nombre exacto de un archivo, 64 bits al azar) un usuario de otra empresa
// podía llegar a un archivo ajeno vía /api/files/. middleware/upload.js ya guarda los archivos
// NUEVOS bajo uploads/{companyId}/{subfolder}/... — esto migra los que ya existían de instalaciones
// previas a esa migración, moviéndolos a la carpeta de la primera empresa (que es a quien
// pertenecen: no existía ninguna otra empresa todavía cuando se subieron) y reescribiendo la ruta
// relativa guardada en cada tabla que la referencia. Idempotente: el rename de carpeta es un no-op
// si el destino ya existe (ya migrado), y el UPDATE de cada columna solo toca valores que todavía
// no empiezan con "{companyId}/".
const LEGACY_UPLOAD_SUBFOLDERS = [
  'contracts', 'employee-contracts', 'social-security', 'payment-receipts', 'paz-y-salvo',
  'progress-photos', 'third-parties', 'inventory', 'company', 'policies', 'minutes', 'expenses',
];

const UPLOAD_PATH_COLUMNS = [
  [Contract, 'filePath'],
  [Employee, 'contractFilePath'],
  [Expense, 'supportFilePath'],
  [Expense, 'paymentReceiptFilePath'],
  [InventoryItem, 'photoPath'],
  [Minute, 'filePath'],
  [PaymentReceipt, 'filePath'],
  [Policy, 'filePath'],
  [ProgressPhoto, 'filePath'],
  [Severance, 'pazYSalvoFilePath'],
  [SocialSecurityDocument, 'filePath'],
  [ThirdParty, 'rutFilePath'],
  [ThirdParty, 'bankCertificationFilePath'],
  [Company, 'logoPath'],
];

async function migrateUploadsToCompanyFolders(companyId) {
  if (!companyId) return;

  const companyDir = path.join(UPLOAD_ROOT, companyId);
  for (const subfolder of LEGACY_UPLOAD_SUBFOLDERS) {
    const oldDir = path.join(UPLOAD_ROOT, subfolder);
    const newDir = path.join(companyDir, subfolder);
    if (fs.existsSync(oldDir) && !fs.existsSync(newDir)) {
      fs.mkdirSync(companyDir, { recursive: true });
      fs.renameSync(oldDir, newDir);
    }
  }

  for (const [model, column] of UPLOAD_PATH_COLUMNS) {
    const table = model.getTableName();
    await sequelize.query(
      `UPDATE "${table}" SET "${column}" = :prefix || "${column}"
       WHERE "${column}" IS NOT NULL AND "${column}" NOT LIKE :prefixLike`,
      { replacements: { prefix: `${companyId}/`, prefixLike: `${companyId}/%` } }
    );
  }
}

// Capa 2 del aislamiento multi-tenant (Row-Level Security): un respaldo a nivel de PostgreSQL,
// independiente del código de la aplicación (Capa 1, ver applyTenantScoping.js) — protege incluso
// si algún día un desarrollador agrega una consulta nueva y se olvida el filtro. Solo tiene efecto
// real para un rol de base de datos que NO sea dueño de las tablas (por defecto, PostgreSQL exime
// al dueño de sus propias políticas RLS, a propósito acá — así los scripts de migración/backfill
// de esta misma conexión de administración, que necesitan ver/tocar filas de cualquier empresa,
// siguen funcionando sin choques). Por eso el rol restringido de ensureAppDbRole() es la pieza que
// hace que esto sea protección real y no solo teoría.
const APP_DB_USER = process.env.APP_DB_USER || 'gestionproyectos_app';

async function ensureAppDbRole() {
  const password = process.env.APP_DB_PASSWORD;
  if (!password) {
    throw new Error('Falta APP_DB_PASSWORD: es la contraseña del rol restringido de base de datos que usa la app en tiempo real (Capa 2, RLS).');
  }

  const [[{ exists }]] = await sequelize.query(
    'SELECT EXISTS (SELECT FROM pg_roles WHERE rolname = :user) AS exists',
    { replacements: { user: APP_DB_USER } }
  );
  if (exists) {
    await sequelize.query(`ALTER ROLE "${APP_DB_USER}" WITH LOGIN PASSWORD :password`, { replacements: { password } });
  } else {
    await sequelize.query(`CREATE ROLE "${APP_DB_USER}" WITH LOGIN PASSWORD :password`, { replacements: { password } });
    console.log(`[postSyncFixups] Rol de base de datos "${APP_DB_USER}" creado (Capa 2, RLS).`);
  }

  const dbName = sequelize.getDatabaseName();
  await sequelize.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${APP_DB_USER}"`);
  await sequelize.query(`GRANT USAGE ON SCHEMA public TO "${APP_DB_USER}"`);
  await sequelize.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${APP_DB_USER}"`);
  // Red de seguridad de fondo: si por cualquier motivo (un cliente que aborta la petición a medio
  // camino, un bug futuro) una transacción se queda abierta sin que nadie mande más consultas ni la
  // cierre, Postgres la revierte solo pasado este tiempo, en vez de dejarla ocupando una conexión
  // del pool para siempre (visto en producción: middleware/auth.js#authenticate — ver el comentario
  // ahí — puede dejar una transacción "idle in transaction" colgada si el cliente corta la petición
  // en el momento exacto en que una consulta sigue en vuelo). 30s es de sobra para cualquier
  // operación real de la app (hasta la más pesada, exportar el catálogo completo de APU, responde
  // en menos de 1s), así que nunca debería interrumpir trabajo legítimo.
  await sequelize.query(`ALTER ROLE "${APP_DB_USER}" SET idle_in_transaction_session_timeout = '30s'`);
  // Para que las tablas que se creen en un sync() futuro (un modelo nuevo, en un despliegue
  // posterior) queden con estos mismos permisos sin tener que acordarse de correr este GRANT de
  // nuevo — aplica a lo que cree ESTA MISMA conexión (dueña), que es quien siempre corre sync().
  await sequelize.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "${APP_DB_USER}"`);
}

// Política de aislamiento por tabla: USING controla qué filas se pueden ver/actualizar/borrar,
// WITH CHECK controla qué filas se pueden insertar/dejar tras un update — sin WITH CHECK, un
// UPDATE podría "mover" una fila a otra empresa aunque no pudiera verla después. NULLIF(...,'')
// sobre current_setting(..., true) (el true = no lanzar error si no está seteado) hace que, si el
// GUC no está seteado (cualquier código que no haya pasado por el contexto de empresa), la
// comparación sea contra NULL y por lo tanto nunca sea verdadera — sin GUC, cero filas visibles;
// nunca "todas las filas" por accidente. Sin FORCE ROW LEVEL SECURITY a propósito (ver comentario
// de más arriba): el rol dueño de las tablas (esta misma conexión) queda exento.
async function applyRowLevelSecurity() {
  for (const model of Object.values(sequelize.models)) {
    if (!isTenantScopedModel(model)) continue;
    const table = model.getTableName();
    await sequelize.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    await sequelize.query(`DROP POLICY IF EXISTS tenant_isolation ON "${table}"`);
    await sequelize.query(`
      CREATE POLICY tenant_isolation ON "${table}"
        USING ("companyId" = NULLIF(current_setting('app.current_company_id', true), '')::uuid)
        WITH CHECK ("companyId" = NULLIF(current_setting('app.current_company_id', true), '')::uuid)
    `);
  }
}

async function applyPostSyncFixups() {
  await dropDuplicateUniqueConstraints();

  await sequelize.query('ALTER TABLE "APUComponents" ALTER COLUMN "priceItemId" DROP NOT NULL;');
  await sequelize.query('ALTER TABLE "PurchaseOrders" ALTER COLUMN "projectId" DROP NOT NULL;');
  await sequelize.query(`
    UPDATE "PurchaseOrders" po
    SET "orderNumber" = sub.rn
    FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt" ASC) AS rn
      FROM "PurchaseOrders"
      WHERE "orderNumber" IS NULL
    ) sub
    WHERE po.id = sub.id;
  `);

  // Expense.projectId pasó de obligatorio a opcional (un gasto puede registrarse desde la vista
  // general sin proyecto) y se agregaron cashBoxId (obligatoria en la práctica) y supplierId
  // (opcional). Migración en orden: 1) relaja projectId, 2) asegura una "Caja general" para los
  // gastos que ya existían sin caja, 3) los backfillea, 4) recién ahí exige cashBoxId a nivel de
  // base de datos (antes del backfill fallaría por las filas existentes). El backfill solo toca
  // filas con cashBoxId NULL y el SET NOT NULL es un no-op si ya estaba así, por lo que es seguro
  // ejecutar esto en cada arranque.
  await sequelize.query('ALTER TABLE "Expenses" ALTER COLUMN "projectId" DROP NOT NULL;');

  // Expense.category pasó de obligatoria a opcional (solo aplica a expenseType='proyecto'; los
  // gastos administrativos usan adminCategoryId en su lugar, ver Expense.js). Mismo problema
  // conocido de sync({alter:true}) con NOT NULL existentes.
  await sequelize.query('ALTER TABLE "Expenses" ALTER COLUMN "category" DROP NOT NULL;');

  // Employee.projectId pasó de obligatoria a opcional (null = personal ADMINISTRATIVO, ver
  // Employee.js) — mismo problema conocido de sync({alter:true}) con NOT NULL existentes. No hace
  // falta backfillear nada: todo trabajador ya existente ya tenía un projectId real, así que queda
  // "de proyecto" sin tocarlo; DROP NOT NULL es lo único que falta para que la fila NUEVA (sin
  // proyecto) pueda insertarse.
  await sequelize.query('ALTER TABLE "Employees" ALTER COLUMN "projectId" DROP NOT NULL;');

  // Migración multi-tenant: companyId en cada tabla de negocio, backfilleado hacia la primera
  // empresa existente (ver backfillTenantColumns). Debe correr ANTES de crear la "Caja general"
  // de abajo, porque CashBox ya está protegida por los hooks de aislamiento y necesita un
  // companyId de contexto para poder crearse.
  const company = await backfillTenantColumns();
  await migrateUploadsToCompanyFolders(company?.id);

  if (company) {
    // No hace falta transacción/GUC acá: esta conexión (administración) no está sujeta a RLS, solo
    // necesita companyId en el contexto de JS para que el hook de la Capa 1 estampe la fila nueva.
    await runInTransactionContext(company.id, null, async () => {
      const [defaultCashBox] = await CashBox.findOrCreate({
        where: { name: 'Caja general' },
        defaults: { initialBalance: 0, status: 'activa' },
      });
      await sequelize.query(
        'UPDATE "Expenses" SET "cashBoxId" = :cashBoxId WHERE "cashBoxId" IS NULL;',
        { replacements: { cashBoxId: defaultCashBox.id } }
      );
    });
  }
  await sequelize.query('ALTER TABLE "Expenses" ALTER COLUMN "cashBoxId" SET NOT NULL;');

  await backfillPurchaseOrderCashBox();
  await cleanupDuplicatePurchaseReceiptExpenses();

  // PurchaseOrderItem.name y ExpenseItem.description pasaron de STRING (VARCHAR 255) a TEXT: las
  // descripciones de dotación/EPP con tallas y medidas superan 255 caracteres y tumbaban el INSERT
  // en producción ("value too long for type character varying(255)"). sync({alter:true}) no
  // cambia el tipo de una columna existente (mismo problema conocido que con NOT NULL, ver arriba),
  // así que se ajusta a mano. ALTER COLUMN ... TYPE TEXT es un no-op seguro si ya es TEXT.
  await sequelize.query('ALTER TABLE "PurchaseOrderItems" ALTER COLUMN "name" TYPE TEXT;');
  await sequelize.query('ALTER TABLE "ExpenseItems" ALTER COLUMN "description" TYPE TEXT;');

  // Mismo bug, mismo arreglo, ahora en Presupuesto del Proyecto > modo con APU: un análisis de
  // precio unitario real trae nombres que son la especificación técnica completa del insumo (ej.
  // "Suministro e instalación de Regulador de Carga... corriente nocturna inversa.", 324
  // caracteres) — APU.name/APUComponent.description/BudgetItem.description/PriceItem.name eran
  // STRING (VARCHAR 255) y tumbaban la carga con "value too long for type character varying(255)".
  // BudgetItem.notes se ajusta junto por el mismo motivo (aclaración libre del usuario).
  await sequelize.query('ALTER TABLE "APUs" ALTER COLUMN "name" TYPE TEXT;');
  await sequelize.query('ALTER TABLE "APUComponents" ALTER COLUMN "description" TYPE TEXT;');
  await sequelize.query('ALTER TABLE "BudgetItems" ALTER COLUMN "description" TYPE TEXT;');
  await sequelize.query('ALTER TABLE "BudgetItems" ALTER COLUMN "notes" TYPE TEXT;');
  await sequelize.query('ALTER TABLE "PriceItems" ALTER COLUMN "name" TYPE TEXT;');

  // PaymentReceipt.filePath pasó de obligatorio a opcional: ahora un registro también puede venir
  // de calcular la nómina (payrollService.js), que no parte de un archivo subido a mano. Mismo
  // problema conocido: sync({alter:true}) no relaja un NOT NULL existente por sí solo.
  await sequelize.query('ALTER TABLE "PaymentReceipts" ALTER COLUMN "filePath" DROP NOT NULL;');

  await seedSocialSecurityProvidersForExistingCompanies();
  await seedWithholdingTypesForExistingCompanies();
  await seedAdminExpenseCategoriesForExistingCompanies();
  await backfillExpenseType();
  await seedLeaveTypesForExistingCompanies();
  await seedPublicHolidaysForExistingCompanies();
  await backfillCashBoxMovementGrossAmount();
  await seedExpenseVoucherCounterForExistingCompanies();
  await backfillVoucherNumbersForExistingRecords();
  await extendVoucherCounterKindEnum();
  await seedDefaultWarehouseForExistingCompanies();
  await backfillMaterialsInventoryPermissions();
  await dropLegacyMaterialNameUniqueIndex();
  await seedDefaultMaterialCategoryForExistingCompanies();
  await backfillMaterialCatalogDefaults();
  await seedHseqRoleForExistingCompanies();
  await applyEmployeeDocumentNumberUniqueIndex();

  await ensureAppDbRole();
  await applyRowLevelSecurity();
  await applyPerformanceIndexes();
}

// Índices faltantes, causa raíz de la lentitud reportada en varios módulos (Cotizaciones,
// Ejecución de Proyecto, Órdenes de Compra): CADA consulta a una tabla de negocio pasa por la
// política RLS de aislamiento multi-tenant (ver applyRowLevelSecurity arriba), que filtra por
// "companyId" — sin un índice en esa columna, Postgres hace un seq scan de TODA la tabla (de
// TODAS las empresas juntas) en cada consulta, sin importar cuán específico sea el resto del
// WHERE. Esto empeora con el tiempo a medida que crece cualquier tenant, no solo el que hace la
// consulta. CREATE INDEX IF NOT EXISTS es seguro de repetir en cada arranque (no-op si ya existe).
//
// Además de companyId (genérico, todas las tablas con aislamiento), se agregan índices puntuales
// sobre las llaves foráneas que SÍ se consultan directo (WHERE/JOIN) en los flujos más pesados ya
// identificados: el detalle de una Cotización (Quotation -> Budget -> BudgetItem -> APU), el
// Dashboard de Ejecución (que además se refresca solo cada ~8s, ver executionDashboardController.js
// y budgetService.getBudgetItemsWithProgress) y el detalle de una Orden de Compra (ítems +
// recepciones + abonos).
async function applyPerformanceIndexes() {
  for (const model of Object.values(sequelize.models)) {
    if (!isTenantScopedModel(model)) continue;
    const table = model.getTableName();
    const indexName = `idx_${table.toLowerCase()}_companyid`;
    // eslint-disable-next-line no-await-in-loop
    await sequelize.query(`CREATE INDEX IF NOT EXISTS "${indexName}" ON "${table}" ("companyId")`);
  }

  const foreignKeyIndexes = [
    ['Budgets', 'quotationId'],
    ['Budgets', 'projectId'],
    ['BudgetItems', 'budgetId'],
    ['BudgetItems', 'apuId'],
    ['ProgressEntries', 'budgetItemId'],
    ['ProgressPhotos', 'progressEntryId'],
    ['Expenses', 'projectId'],
    ['PurchaseOrders', 'projectId'],
    ['PurchaseOrderItems', 'purchaseOrderId'],
    ['PurchaseReceipts', 'purchaseOrderItemId'],
    ['PurchaseOrderPayments', 'purchaseOrderId'],
  ];
  for (const [table, column] of foreignKeyIndexes) {
    const indexName = `idx_${table.toLowerCase()}_${column.toLowerCase()}`;
    // eslint-disable-next-line no-await-in-loop
    await sequelize.query(`CREATE INDEX IF NOT EXISTS "${indexName}" ON "${table}" ("${column}")`);
  }
}

// SocialSecurityProvider (catálogo de EPS/pensión/ARL) se siembra con sus valores por defecto al
// crear una empresa nueva (companyProvisioningService.js), pero las empresas que ya existían antes
// de esta funcionalidad nunca pasaron por ahí — sin esto se quedarían con el selector vacío. Corre
// en cada arranque; findOrCreate por empresa hace que sea un no-op seguro una vez sembrado.
async function seedSocialSecurityProvidersForExistingCompanies() {
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      for (const [type, names] of Object.entries(DEFAULT_SOCIAL_SECURITY_PROVIDERS)) {
        for (const name of names) {
          // eslint-disable-next-line no-await-in-loop
          await SocialSecurityProvider.findOrCreate({ where: { type, name } });
        }
      }
    });
  }
}

// WithholdingType (catálogo de tipos de retención) se siembra con sus valores por defecto al
// crear una empresa nueva (companyProvisioningService.js), pero las empresas que ya existían antes
// de esta funcionalidad nunca pasaron por ahí — mismo criterio y mismo hueco que
// seedSocialSecurityProvidersForExistingCompanies. findOrCreate por nombre hace que sea un no-op
// seguro una vez sembrado, incluso si el Administrador ya editó el % de algún tipo (no se
// sobreescribe: solo se crea si no existe).
async function seedWithholdingTypesForExistingCompanies() {
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      for (const { name, defaultPercent, recoverable } of DEFAULT_WITHHOLDING_TYPES) {
        // eslint-disable-next-line no-await-in-loop
        await WithholdingType.findOrCreate({ where: { name }, defaults: { defaultPercent, recoverable } });
      }
    });
  }
}

// AdminExpenseCategory (catálogo de categorías de Gasto Administrativo General) se siembra con sus
// valores por defecto al crear una empresa nueva (companyProvisioningService.js), pero las empresas
// que ya existían antes de esta funcionalidad nunca pasaron por ahí — mismo criterio y mismo hueco
// que seedWithholdingTypesForExistingCompanies. Debe correr ANTES de backfillExpenseType (necesita
// que la categoría "Otros" ya exista para poder asignarla a los gastos administrativos preexistentes).
async function seedAdminExpenseCategoriesForExistingCompanies() {
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      for (const name of DEFAULT_ADMIN_EXPENSE_CATEGORIES) {
        // eslint-disable-next-line no-await-in-loop
        await AdminExpenseCategory.findOrCreate({ where: { name } });
      }
    });
  }
}

// LeaveType (catálogo de licencias remuneradas) se siembra con sus valores por defecto al crear una
// empresa nueva, pero las empresas que ya existían antes de esta funcionalidad nunca pasaron por
// ahí — mismo criterio que seedAdminExpenseCategoriesForExistingCompanies.
async function seedLeaveTypesForExistingCompanies() {
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      for (const { name, defaultDurationDays, paidBy } of DEFAULT_LEAVE_TYPES) {
        // eslint-disable-next-line no-await-in-loop
        await LeaveType.findOrCreate({ where: { name }, defaults: { defaultDurationDays, paidBy } });
      }
    });
  }
}

// PublicHoliday (calendario de festivos de Colombia) se siembra para un rango amplio de años (el
// anterior al actual hasta 3 adelante) — mismo criterio: las empresas que ya existían nunca
// pasaron por companyProvisioningService.js. findOrCreate por fecha hace que sea un no-op seguro
// una vez sembrado (y permite que un festivo ya editado a mano por el administrador no se
// sobrescriba). Se re-ejecuta en cada arranque para ir cubriendo años futuros a medida que pasan
// (ej. en 2028 este rango ya alcanza hasta 2031 sin que nadie tenga que acordarse de sembrarlo).
async function seedPublicHolidaysForExistingCompanies() {
  const companies = await Company.findAll();
  const currentYear = new Date().getUTCFullYear();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      for (let year = currentYear - 1; year <= currentYear + 3; year += 1) {
        // eslint-disable-next-line no-await-in-loop
        for (const { date, name } of computeColombianHolidays(year)) {
          // eslint-disable-next-line no-await-in-loop
          await PublicHoliday.findOrCreate({ where: { date }, defaults: { name } });
        }
      }
    });
  }
}

// Expense.expenseType pasó a existir junto con category (ahora opcional, solo aplica a gastos
// 'proyecto') y adminCategoryId. Backfill determinístico y sin ambigüedad: un gasto con projectId ya
// asignado siempre fue (y sigue siendo) un gasto de proyecto; uno sin projectId solo pudo haberse
// creado desde la vista general de Gastos ANTES de que existiera el tipo administrativo, así que
// pasa a 'administrativo' en la categoría "Otros" (el usuario lo reclasifica después si corresponde,
// tal como pide la especificación). A diferencia del backfill histórico de cashBoxId más arriba
// (escrito cuando solo existía una empresa), este recorre empresa por empresa porque adminCategoryId
// depende de la categoría "Otros" DE CADA EMPRESA. Las UPDATE solo tocan filas con expenseType NULL
// y el SET NOT NULL final es un no-op si ya estaba así, por lo que es idempotente y seguro en cada
// arranque.
async function backfillExpenseType() {
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      const [otros] = await AdminExpenseCategory.findOrCreate({ where: { name: 'Otros' } });
      await sequelize.query(
        `UPDATE "Expenses" SET "expenseType" = 'proyecto'
         WHERE "expenseType" IS NULL AND "companyId" = :companyId AND "projectId" IS NOT NULL`,
        { replacements: { companyId: company.id } }
      );
      await sequelize.query(
        `UPDATE "Expenses" SET "expenseType" = 'administrativo', "adminCategoryId" = :otrosId
         WHERE "expenseType" IS NULL AND "companyId" = :companyId AND "projectId" IS NULL`,
        { replacements: { companyId: company.id, otrosId: otros.id } }
      );
    });
  }
  await sequelize.query('ALTER TABLE "Expenses" ALTER COLUMN "expenseType" SET NOT NULL;');
}

// CashBoxMovement.grossAmount es nueva (ver "Pagos al proyecto"): para los ingresos que ya
// existían, el valor bruto reconocido es, por definición, el mismo monto que ya afectaba el saldo
// de la caja (nunca tuvieron retenciones, así que bruto = neto = amount). Se deja allowNull:true a
// propósito en el modelo (no hace falta relajar/forzar NOT NULL como en otras migraciones de este
// archivo): basta con que quede poblado en la práctica. Solo toca filas con grossAmount NULL, así
// que es idempotente y seguro de correr en cada arranque.
async function backfillCashBoxMovementGrossAmount() {
  await sequelize.query('UPDATE "CashBoxMovements" SET "grossAmount" = "amount" WHERE "grossAmount" IS NULL;');
}

// Siembra el consecutivo atómico de comprobantes de egreso (ver VoucherCounter.js y
// numberingService.js#nextVoucherNumber) con el expenseNumber más alto YA EXISTENTE por empresa,
// para que el primer comprobante generado con el contador nuevo continúe la numeración en vez de
// volver a empezar en 1 y colisionar con gastos ya existentes. GREATEST(...) hace que sea seguro
// repetir en cada arranque: nunca retrocede el contador aunque ya haya avanzado más allá del
// máximo histórico (lo normal después del primer arranque con este cambio). El consecutivo de
// ingresos no necesita este backfill: CashBoxMovement.incomeNumber es un campo nuevo, no existía
// ningún número que preservar.
async function seedExpenseVoucherCounterForExistingCompanies() {
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      const maxExisting = await Expense.max('expenseNumber');
      if (!maxExisting) return;
      await sequelize.query(
        `INSERT INTO "VoucherCounters" ("id", "companyId", "kind", "value", "createdAt", "updatedAt")
         VALUES (:id, :companyId, 'egreso', :value, now(), now())
         ON CONFLICT ("companyId", "kind") DO UPDATE SET "value" = GREATEST("VoucherCounters"."value", :value)`,
        { replacements: { id: uuidv4(), companyId: company.id, value: maxExisting } }
      );
    });
  }
}

// Asigna expenseNumber/incomeNumber (+ contractPrefix) a los gastos e ingresos que quedaron sin
// número por haberse creado antes de que esos campos existieran (ver el comentario "no existía
// antes de este campo" en Expense.js/CashBoxMovement.js) — ahora también deben poder generar su
// comprobante. Recorre cada empresa en orden de creación (createdAt ASC) para que el consecutivo
// conserve sentido cronológico, usando el mismo contador atómico de VoucherCounters pero con SQL
// crudo sobre la conexión de administración (mismo criterio que
// seedExpenseVoucherCounterForExistingCompanies: no hace falta pasar por la ruta RLS de
// numberingService.js porque esto corre fuera de cualquier petición HTTP). hooks:false porque cruza
// todas las empresas a la vez (sin companyId de contexto); paranoid:false para numerar también los
// que ya estuvieran anulados antes de tener número, y para que lean cualquiera ya existente. Solo
// toca filas con el número NULL, así que es idempotente y seguro de repetir en cada arranque.
async function nextVoucherNumberRaw(companyId, kind) {
  const [row] = await sequelize.query(
    `INSERT INTO "VoucherCounters" ("id", "companyId", "kind", "value", "createdAt", "updatedAt")
     VALUES (:id, :companyId, :kind, 1, now(), now())
     ON CONFLICT ("companyId", "kind") DO UPDATE SET "value" = "VoucherCounters"."value" + 1, "updatedAt" = now()
     RETURNING "value"`,
    { replacements: { id: uuidv4(), companyId, kind }, type: QueryTypes.SELECT }
  );
  return row.value;
}

async function backfillVoucherNumbersForExistingRecords() {
  const pendingExpenses = await Expense.findAll({
    where: { expenseNumber: null }, order: [['createdAt', 'ASC']], hooks: false, paranoid: false,
  });
  const expensesByCompany = new Map();
  for (const expense of pendingExpenses) {
    const list = expensesByCompany.get(expense.companyId) || [];
    list.push(expense);
    expensesByCompany.set(expense.companyId, list);
  }
  for (const [companyId, expenses] of expensesByCompany) {
    for (const expense of expenses) {
      // eslint-disable-next-line no-await-in-loop
      const expenseNumber = await nextVoucherNumberRaw(companyId, 'egreso');
      let contractPrefix = null;
      if (expense.expenseType === 'administrativo') {
        contractPrefix = 'ADM';
      } else if (expense.projectId) {
        // eslint-disable-next-line no-await-in-loop
        const project = await Project.findByPk(expense.projectId, { hooks: false });
        contractPrefix = project?.contractNumber ? project.contractNumber.slice(0, 3) : null;
      }
      // eslint-disable-next-line no-await-in-loop
      await Expense.update({ expenseNumber, contractPrefix }, { where: { id: expense.id }, hooks: false, paranoid: false });
    }
  }

  const pendingMovements = await CashBoxMovement.findAll({
    where: { incomeNumber: null }, order: [['createdAt', 'ASC']], hooks: false, paranoid: false,
  });
  const movementsByCompany = new Map();
  for (const movement of pendingMovements) {
    const list = movementsByCompany.get(movement.companyId) || [];
    list.push(movement);
    movementsByCompany.set(movement.companyId, list);
  }
  for (const [companyId, movements] of movementsByCompany) {
    for (const movement of movements) {
      // eslint-disable-next-line no-await-in-loop
      const incomeNumber = await nextVoucherNumberRaw(companyId, 'ingreso');
      let contractPrefix = null;
      if (movement.projectId) {
        // eslint-disable-next-line no-await-in-loop
        const project = await Project.findByPk(movement.projectId, { hooks: false });
        contractPrefix = project?.contractNumber ? project.contractNumber.slice(0, 3) : null;
      }
      // eslint-disable-next-line no-await-in-loop
      await CashBoxMovement.update({ incomeNumber, contractPrefix }, { where: { id: movement.id }, hooks: false, paranoid: false });
    }
  }
}

// VoucherCounter.kind (ver VoucherCounter.js) ya existía en producción con solo 'egreso'/'ingreso'
// (comprobantes de Gastos/Cajas) — sequelize.sync({alter:true}) no agrega valores nuevos a un ENUM
// de Postgres ya creado, así que se agregan a mano acá para los nuevos consecutivos del Inventario
// de Materiales (traslados/salidas/devoluciones). ADD VALUE IF NOT EXISTS es idempotente (Postgres
// 9.6+), así que es seguro repetir esto en cada arranque, incluido el primer arranque de una
// instalación nueva (donde el tipo ya se crea completo desde el modelo, y este ALTER no hace nada).
// El índice único viejo de Material (companyId, name) quedó obsoleto con el Catálogo de Materiales
// por categorías: ahora dos materiales pueden compartir nombre si su UNIDAD es distinta (ver
// Material.js: la deduplicación real es (companyId, normalizedName, normalizedUnit)) — pero
// sync({alter:true}) agrega el índice nuevo sin eliminar el viejo, así que sigue bloqueando
// justo el caso que la especificación pide permitir ("si el nombre es igual pero la unidad es
// distinta, se crea como material diferente"). DROP ... IF EXISTS es idempotente.
async function dropLegacyMaterialNameUniqueIndex() {
  await sequelize.query('DROP INDEX IF EXISTS "materials_company_id_name";');
}

async function extendVoucherCounterKindEnum() {
  await sequelize.query(`
    ALTER TYPE "enum_VoucherCounters_kind" ADD VALUE IF NOT EXISTS 'traslado';
    ALTER TYPE "enum_VoucherCounters_kind" ADD VALUE IF NOT EXISTS 'salida_material';
    ALTER TYPE "enum_VoucherCounters_kind" ADD VALUE IF NOT EXISTS 'devolucion_material';
    ALTER TYPE "enum_VoucherCounters_kind" ADD VALUE IF NOT EXISTS 'material_code';
    ALTER TYPE "enum_VoucherCounters_kind" ADD VALUE IF NOT EXISTS 'hseq_tpl_ft';
    ALTER TYPE "enum_VoucherCounters_kind" ADD VALUE IF NOT EXISTS 'hseq_tpl_doc';
    ALTER TYPE "enum_VoucherCounters_kind" ADD VALUE IF NOT EXISTS 'hseq_tpl_pr';
  `);
}

// Categoría "Materiales" (Catálogo de Materiales por categorías): se crea al aprovisionar una
// empresa nueva (ver companyProvisioningService.js), pero las empresas que ya existían antes de
// este módulo nunca pasaron por ahí — mismo criterio que seedDefaultWarehouseForExistingCompanies.
// findOrCreate por (companyId, isDefault:true) la hace idempotente.
async function seedDefaultMaterialCategoryForExistingCompanies() {
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      await MaterialCategory.findOrCreate({ where: { isDefault: true }, defaults: { name: 'Materiales', active: true } });
    });
  }
}

// Asigna el siguiente código consecutivo de un material (MAT-0001), sobre la conexión de
// ADMINISTRACIÓN (este archivo entero corre ahí, fuera de RLS) — mismo contador atómico
// ("VoucherCounters", kind 'material_code') que numberingService.js#nextMaterialCode usa desde la
// conexión restringida en tiempo real, pero sin pasar por esa, para no depender del GUC de RLS que
// este backfill (como el resto de postSyncFixups.js) nunca setea.
async function nextMaterialCodeAdmin(companyId) {
  const [row] = await sequelize.query(
    `INSERT INTO "VoucherCounters" ("id", "companyId", "kind", "value", "createdAt", "updatedAt")
     VALUES (:id, :companyId, 'material_code', 1, now(), now())
     ON CONFLICT ("companyId", "kind") DO UPDATE SET "value" = "VoucherCounters"."value" + 1, "updatedAt" = now()
     RETURNING "value"`,
    { replacements: { id: uuidv4(), companyId }, type: QueryTypes.SELECT }
  );
  return `MAT-${String(row.value).padStart(4, '0')}`;
}

// Backfill de los materiales que ya existían ANTES de agregarse code/normalizedName/normalizedUnit/
// categoryId (Catálogo de Materiales por categorías): a cualquier material sin categoría se le
// asigna la categoría "Materiales" por defecto de su empresa, y a cualquiera sin código se le asigna
// el siguiente consecutivo. normalizedName/normalizedUnit los recalcula solo el hook beforeValidate
// del modelo (ver Material.js) con solo tocar `save()`, así que no hace falta repetir esa lógica acá.
// Solo toca filas que de verdad les falta el dato, así que es seguro repetir esto en cada arranque.
async function backfillMaterialCatalogDefaults() {
  const { normalizeMaterialText } = require('./textNormalize');
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      const [defaultCategory] = await MaterialCategory.findOrCreate({ where: { isDefault: true }, defaults: { name: 'Materiales', active: true } });
      const materials = await Material.findAll({ where: {} });
      for (const material of materials) {
        let dirty = false;
        if (!material.categoryId) { material.categoryId = defaultCategory.id; dirty = true; }
        if (!material.code) {
          // eslint-disable-next-line no-await-in-loop
          material.code = await nextMaterialCodeAdmin(company.id);
          dirty = true;
        }
        // Autocurativo ante un cambio futuro de la fórmula de normalización (ver
        // utils/textNormalize.js): no solo rellena los NULL de materiales viejos, también
        // recalcula cualquier valor que haya quedado desactualizado por una versión anterior del
        // algoritmo, para que la deduplicación/búsqueda nunca quede comparando contra un valor
        // obsoleto.
        const expectedNormalizedName = normalizeMaterialText(material.name);
        const expectedNormalizedUnit = normalizeMaterialText(material.unit || '');
        if (material.normalizedName !== expectedNormalizedName) { material.normalizedName = expectedNormalizedName; dirty = true; }
        if (material.normalizedUnit !== expectedNormalizedUnit) { material.normalizedUnit = expectedNormalizedUnit; dirty = true; }
        if (dirty) {
          try {
            // eslint-disable-next-line no-await-in-loop
            await material.save();
          } catch (err) {
            // Si recalcular la normalización hiciera que dos materiales viejos (de antes de esta
            // fórmula) colisionaran en la misma clave, se deja ese caso puntual para revisión
            // manual (fusionar duplicados desde el catálogo) en vez de tumbar el arranque entero.
            if (err.name !== 'SequelizeUniqueConstraintError') throw err;
          }
        }
      }
    });
  }
}

// Bodega Principal del Inventario de Materiales: se crea al aprovisionar una empresa nueva (ver
// companyProvisioningService.js), pero las empresas que ya existían antes de este módulo nunca
// pasaron por ahí — mismo criterio que seedAdminExpenseCategoriesForExistingCompanies. findOrCreate
// por isDefault:true, así que es idempotente y seguro de repetir en cada arranque.
async function seedDefaultWarehouseForExistingCompanies() {
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      await Warehouse.findOrCreate({ where: { isDefault: true }, defaults: { name: 'Bodega Principal', active: true } });
    });
  }
}

// Los módulos de permiso del Inventario de Materiales ('inventario_materiales', 'bodegas',
// 'traslados_material', 'salidas_material', 'devoluciones_material') son nuevos en config/
// permissions.js — una empresa nueva los recibe automáticamente vía companyProvisioningService.js
// (que siembra TODOS los módulos de MODULES para TODOS los roles por defecto), pero una empresa ya
// existente no: sus filas de Role ya existían antes de que estos módulos aparecieran en MODULES, así
// que nunca se les asignó nada. A diferencia de otros módulos agregados antes en este proyecto (ver
// backend/src/scripts/backfillEntregaFinalPermissions.js, un script manual de una sola vez), este
// backfill corre en CADA arranque — más seguro para no depender de que alguien recuerde ejecutar un
// script aparte después del deploy. role.addPermissions(...) no duplica si la permission ya estaba
// asociada (la tabla intermedia tiene PK compuesta), así que repetirlo en cada arranque es inofensivo.
// Si una empresa renombró/eliminó alguno de estos roles por defecto, ese rol puntual se omite (mismo
// criterio que el script manual) — nunca se le pisa nada a un rol personalizado existente, solo se
// AGREGAN permisos nuevos.
async function backfillMaterialsInventoryPermissions() {
  const NEW_MODULES = ['inventario_materiales', 'bodegas', 'traslados_material', 'salidas_material', 'devoluciones_material'];
  const ALL_ACTIONS = ['view', 'create', 'edit', 'delete'];
  const ROLE_ACTIONS = {
    admin: { inventario_materiales: ALL_ACTIONS, bodegas: ALL_ACTIONS, traslados_material: ALL_ACTIONS, salidas_material: ALL_ACTIONS, devoluciones_material: ALL_ACTIONS },
    gerente_proyecto: { inventario_materiales: ALL_ACTIONS, bodegas: ALL_ACTIONS, traslados_material: ALL_ACTIONS, salidas_material: ALL_ACTIONS, devoluciones_material: ALL_ACTIONS },
    residente_obra: {
      inventario_materiales: ['view'], bodegas: ['view'],
      traslados_material: ['view', 'create', 'edit'], salidas_material: ['view', 'create'], devoluciones_material: ['view', 'create'],
    },
    financiero: { inventario_materiales: ['view'], bodegas: ['view'] },
  };

  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      const permByKey = {};
      for (const moduleName of NEW_MODULES) {
        for (const action of ALL_ACTIONS) {
          // eslint-disable-next-line no-await-in-loop
          const [perm] = await Permission.findOrCreate({ where: { module: moduleName, action } });
          permByKey[`${moduleName}:${action}`] = perm;
        }
      }
      for (const [roleName, moduleActions] of Object.entries(ROLE_ACTIONS)) {
        // eslint-disable-next-line no-await-in-loop
        const role = await Role.findOne({ where: { name: roleName, companyId: company.id } });
        if (!role) continue;
        const perms = Object.entries(moduleActions).flatMap(([moduleName, actions]) => actions.map((a) => permByKey[`${moduleName}:${a}`]));
        // eslint-disable-next-line no-await-in-loop
        await role.addPermissions(perms);
      }
    });
  }
}

// Módulo HSEQ: empresas creadas ANTES de este cambio no tienen ni el permiso 'hseq' ni el rol
// 'hseq' en sí (a diferencia de backfillMaterialsInventoryPermissions, que solo agrega permisos a
// roles que YA EXISTÍAN — 'hseq' es un rol nuevo, hay que crearlo). admin/gerente_proyecto reciben
// el permiso 'hseq:*' igual que cualquier módulo nuevo (ver DEFAULT_ROLE_PERMISSIONS en
// config/permissions.js); residente_obra/financiero/comercial NO lo reciben por defecto (mismo
// criterio conservador ya usado para 'gastos_admin' y 'entrega_final').
// "Único por número de cédula dentro de cada empresa; bloquea duplicados" (ver la especificación
// de Personal/HSEQ) — ver Employee.js para por qué este índice ya NO se declara en `indexes` del
// modelo: un sync({alter:true}) que falla crear UN índice tumba el sync() COMPLETO (todas las
// tablas), así que una empresa con cédulas duplicadas de antes de este cambio bloqueaba el
// arranque de TODA la aplicación (visto en producción: "could not create unique index... is
// duplicated"). Acá, en cambio, un fallo solo deja sin esta validación puntual (se reintenta en
// cada arranque hasta que alguien corrija el dato) sin afectar nada más — y antes de intentarlo se
// imprime exactamente qué filas están chocando, para que sea fácil de corregir a mano.
async function applyEmployeeDocumentNumberUniqueIndex() {
  const duplicates = await sequelize.query(
    `SELECT "companyId", "documentNumber", array_agg(id) AS ids, array_agg(name) AS names
     FROM "Employees" WHERE "documentNumber" IS NOT NULL
     GROUP BY "companyId", "documentNumber" HAVING count(*) > 1`,
    { type: QueryTypes.SELECT },
  );
  if (duplicates.length) {
    console.error(`[postSyncFixups] ${duplicates.length} cédula(s) duplicada(s) entre trabajadores de la misma empresa — la validación de unicidad NO se activó hasta corregirlas:`);
    duplicates.forEach((d) => {
      console.error(`  companyId=${d.companyId} documentNumber=${d.documentNumber} -> ids=[${d.ids.join(', ')}] nombres=[${d.names.join(', ')}]`);
    });
    return;
  }
  try {
    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "employees_company_id_document_number"
      ON "Employees" ("companyId", "documentNumber") WHERE "documentNumber" IS NOT NULL;
    `);
  } catch (err) {
    console.error(`[postSyncFixups] No se pudo crear el índice único de cédula de Employees: ${err.message}`);
  }
}

async function seedHseqRoleForExistingCompanies() {
  const { ACTIONS, DEFAULT_ROLE_PERMISSIONS } = require('../config/permissions');
  const companies = await Company.findAll();
  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runInTransactionContext(company.id, null, async () => {
      const hseqPermByAction = {};
      for (const action of ACTIONS) {
        // eslint-disable-next-line no-await-in-loop
        const [perm] = await Permission.findOrCreate({ where: { module: 'hseq', action } });
        hseqPermByAction[action] = perm;
      }

      for (const roleName of ['admin', 'gerente_proyecto']) {
        // eslint-disable-next-line no-await-in-loop
        const role = await Role.findOne({ where: { name: roleName, companyId: company.id } });
        if (!role) continue;
        // eslint-disable-next-line no-await-in-loop
        await role.addPermissions(ACTIONS.map((a) => hseqPermByAction[a]));
      }

      // eslint-disable-next-line no-await-in-loop
      const [hseqRole, created] = await Role.findOrCreate({ where: { name: 'hseq', companyId: company.id } });
      if (created) console.log(`[${company.companyName}] Rol 'hseq' creado.`);
      const perms = [];
      for (const key of DEFAULT_ROLE_PERMISSIONS.hseq) {
        const [moduleName, action] = key.split(':');
        // eslint-disable-next-line no-await-in-loop
        const [perm] = await Permission.findOrCreate({ where: { module: moduleName, action } });
        perms.push(perm);
      }
      // eslint-disable-next-line no-await-in-loop
      await hseqRole.addPermissions(perms);
    });
  }
}

// Migración de "caja por ítem" a "caja por orden" (corrección del bug de diseño reportado: antes
// se elegía una caja distinta en cada recepción/traslado a gastos de una misma orden). Para cada
// orden que todavía no tiene cashBoxId: mira TODOS los gastos que ya generó en su historia (el de
// "Pasar a gastos" vía expenseId, y los de cada recepción parcial vía PurchaseReceipt.expenseId) y,
// si todos usaron la MISMA caja, se la asigna automáticamente. Si mezcló más de una caja entre sus
// ítems (o nunca generó ningún gasto todavía), queda en null: no se inventa una caja para una
// orden ambigua o nueva, alguien debe asignarla a mano (ver purchaseOrderController.updateOrder)
// antes de poder registrar más recepciones o trasladarla a gastos. Solo toca filas con cashBoxId
// NULL, así que es idempotente y seguro de correr en cada arranque.
async function backfillPurchaseOrderCashBox() {
  await sequelize.query(`
    WITH order_cashboxes AS (
      SELECT po.id AS order_id, e."cashBoxId" AS cash_box_id
      FROM "PurchaseOrders" po
      JOIN "Expenses" e ON e.id = po."expenseId"
      WHERE po."expenseId" IS NOT NULL
      UNION
      SELECT poi."purchaseOrderId" AS order_id, e."cashBoxId" AS cash_box_id
      FROM "PurchaseOrderItems" poi
      JOIN "PurchaseReceipts" pr ON pr."purchaseOrderItemId" = poi.id
      JOIN "Expenses" e ON e.id = pr."expenseId"
    ),
    distinct_counts AS (
      SELECT order_id, COUNT(DISTINCT cash_box_id) AS n, MIN(cash_box_id::text)::uuid AS only_cash_box_id
      FROM order_cashboxes
      GROUP BY order_id
    )
    UPDATE "PurchaseOrders" po
    SET "cashBoxId" = dc.only_cash_box_id
    FROM distinct_counts dc
    WHERE po.id = dc.order_id AND dc.n = 1 AND po."cashBoxId" IS NULL;
  `);
}

// Corrige el bug de gastos duplicados por Orden de Compra: antes, cada recepción registrada (ver
// purchaseOrderController.addReceipt, ya corregido) generaba automáticamente su propio Expense
// (source:'purchase_receipt') — un gasto que, por diseño, nunca debió existir: recibir material
// solo debe actualizar cantidades, el único camino real a Gastos es "Pasar a Gastos" explícito.
//
// A partir de esta versión, la limpieza es TOTAL (decisión explícita del negocio, no solo el caso
// de duplicado comprobable contra un "Pasar a Gastos" que hacía la versión anterior de esta
// función): borra TODO Expense con source='purchase_receipt', sin excepción, en todas las
// empresas. Consecuencia real a tener presente: si una orden nunca se trasladó con "Pasar a
// Gastos", su único registro en Gastos desaparece con esta limpieza — hay que convertirla o
// cargar el gasto a mano si esa plata sí se pagó. No se pierde el dato: queda respaldado.
//
// Antes de borrar, respalda cada gasto afectado (con sus ítems e impuestos) en un JSON por empresa
// dentro de uploads/<companyId>/backups/ (volumen persistente de Docker, sobrevive a un redeploy).
// Recorre TODAS las empresas de una sola vez (conexión de administración, exenta de RLS). Corre en
// cada arranque, sin intervención manual; una vez limpio, la consulta no vuelve a encontrar nada
// (addReceipt ya no crea gastos, así que no puede volver a generarse este mismo caso), por lo que
// es seguro y barato de repetir siempre.
async function cleanupDuplicatePurchaseReceiptExpenses() {
  // hooks:false: esta función cruza TODAS las empresas a la vez (como el resto de este archivo),
  // así que salta a propósito el aislamiento multi-tenant de Capa 1 (ver applyTenantScoping.js —
  // exige un companyId de contexto que acá no existe ni debe existir). Capa 2 (RLS) ya está fuera
  // de juego porque esta conexión es la de administración.
  const receiptExpenses = await Expense.findAll({
    where: { source: 'purchase_receipt' },
    include: [{ model: ExpenseItem, as: 'items' }, { model: ExpenseTax, as: 'taxes' }],
    hooks: false,
  });
  if (!receiptExpenses.length) return;

  const byCompany = new Map();
  for (const exp of receiptExpenses) {
    const list = byCompany.get(exp.companyId) || [];
    list.push(exp);
    byCompany.set(exp.companyId, list);
  }

  for (const [companyId, expenses] of byCompany) {
    // eslint-disable-next-line no-await-in-loop
    const company = await Company.findByPk(companyId);
    const backupDir = path.join(UPLOAD_ROOT, companyId, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const backupPath = path.join(backupDir, `expense-duplicates-purchase-receipt-${Date.now()}.json`);
    fs.writeFileSync(backupPath, JSON.stringify({
      companyId,
      companyName: company?.companyName || null,
      generatedAt: new Date().toISOString(),
      reason: 'Gastos generados incorrectamente por recepción automática de ítems de Orden de Compra (source=purchase_receipt) — recibir material nunca debe generar un gasto; el único camino real es "Pasar a Gastos" explícito sobre la orden.',
      expenses: expenses.map((e) => e.toJSON()),
    }, null, 2));

    const total = expenses.reduce((s, e) => s + Number(e.amount), 0);
    console.log(`[postSyncFixups] [${company?.companyName || companyId}] Respaldados y eliminados ${expenses.length} gasto(s) de recepción de Orden de Compra por $${total.toFixed(2)} — respaldo en uploads/${companyId}/backups/${path.basename(backupPath)}`);
  }

  const allIds = receiptExpenses.map((e) => e.id);
  await PurchaseReceipt.update({ expenseId: null }, { where: { expenseId: allIds }, hooks: false });
  await Expense.destroy({ where: { id: allIds }, hooks: false }); // cascada: ExpenseItem/ExpenseTax (onDelete: CASCADE)
}

module.exports = { applyPostSyncFixups };
