import client, { postAndDownload, getAndDownload, platformAdminClient, hseqPdfUrl } from './client';

export const authApi = {
  login: (email, password) => client.post('/auth/login', { email, password }).then((r) => r.data),
  forgotPassword: (email) => client.post('/auth/forgot-password', { email }).then((r) => r.data),
  resetPassword: (token, password) => client.post('/auth/reset-password', { token, password }).then((r) => r.data),
  me: () => client.get('/auth/me').then((r) => r.data),
};

// Registro público de empresa (sin sesión, desde el login) — queda "pendiente" hasta que un
// operador de plataforma la apruebe o rechace (ver platformAdminApi.listRegistrationRequests).
export const companyRegistrationApi = {
  create: (data) => client.post('/register-company', data).then((r) => r.data),
};

// Panel de super-admin (multi-tenant) — sesión propia de operador, ver client.js/platformAdminClient
// y backend/middleware/platformAdminAuth.js. Nada de esto pasa por el token de usuario normal.
export const platformAdminApi = {
  login: (email, password) => platformAdminClient.post('/platform-admin/login', { email, password }).then((r) => r.data),
  listCompanies: () => platformAdminClient.get('/platform-admin/companies').then((r) => r.data),
  createCompany: (data) => platformAdminClient.post('/platform-admin/companies', data).then((r) => r.data),
  setCompanyStatus: (id, active) => platformAdminClient.patch(`/platform-admin/companies/${id}/status`, { active }).then((r) => r.data),
  updateCompanyPlan: (id, data) => platformAdminClient.patch(`/platform-admin/companies/${id}/plan`, data).then((r) => r.data),
  updateCompanyFeatures: (id, enabledFeatures) => platformAdminClient.patch(`/platform-admin/companies/${id}/features`, { enabledFeatures }).then((r) => r.data),
  impersonateCompany: (id, reason) => platformAdminClient.post(`/platform-admin/companies/${id}/impersonate`, { reason }).then((r) => r.data),
  listSupportAccessLog: () => platformAdminClient.get('/platform-admin/support-access-log').then((r) => r.data),
  listRegistrationRequests: (status) => platformAdminClient.get('/platform-admin/registration-requests', { params: status ? { status } : {} }).then((r) => r.data),
  approveRegistrationRequest: (id) => platformAdminClient.post(`/platform-admin/registration-requests/${id}/approve`).then((r) => r.data),
  rejectRegistrationRequest: (id, reason) => platformAdminClient.post(`/platform-admin/registration-requests/${id}/reject`, { reason }).then((r) => r.data),
};

export const usersApi = {
  list: () => client.get('/users').then((r) => r.data),
  create: (data) => client.post('/users', data).then((r) => r.data),
  update: (id, data) => client.put(`/users/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/users/${id}`),
  assignProjects: (id, projectIds) => client.put(`/users/${id}/projects`, { projectIds }).then((r) => r.data),
};

export const rolesApi = {
  list: () => client.get('/roles').then((r) => r.data),
  catalog: () => client.get('/roles/permissions-catalog').then((r) => r.data),
  create: (data) => client.post('/roles', data).then((r) => r.data),
  update: (id, data) => client.put(`/roles/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/roles/${id}`),
};

export const laborParamsApi = {
  list: () => client.get('/labor-parameters').then((r) => r.data),
  create: (data) => client.post('/labor-parameters', data).then((r) => r.data),
  // Parámetros vigentes hoy (SMLV, auxilio de transporte, etc.) — usados para prellenar el
  // salario base y mostrar el auxilio de transporte al crear/editar un trabajador.
  current: () => client.get('/labor-parameters/current').then((r) => r.data),
};

// Plantillas HSEQ (ver hseqTemplateController.js) — configuración a nivel de empresa, no
// project-nested: crear/editar/eliminar exige Administrador (validado en el backend).
export const hseqTemplatesApi = {
  list: (params) => client.get('/hseq/templates', { params }).then((r) => r.data),
  get: (id) => client.get(`/hseq/templates/${id}`).then((r) => r.data),
  create: (data) => client.post('/hseq/templates', data).then((r) => r.data),
  update: (id, data) => client.put(`/hseq/templates/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/hseq/templates/${id}`),
  codeEquivalence: () => client.get('/hseq/templates/code-equivalence').then((r) => r.data),
};

// Matriz de requisitos legales del SG-SST (fase d, ver hseqLegalRequirementController.js) — a
// nivel de empresa, igual que hseqTemplatesApi.
export const hseqLegalRequirementsApi = {
  list: (params) => client.get('/hseq/legal-requirements', { params }).then((r) => r.data),
  get: (id) => client.get(`/hseq/legal-requirements/${id}`).then((r) => r.data),
  create: (data) => client.post('/hseq/legal-requirements', data).then((r) => r.data),
  update: (id, data) => client.put(`/hseq/legal-requirements/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/hseq/legal-requirements/${id}`),
};

// Reporte consolidado HSEQ (fase d, ver hseqReportController.js) — a nivel de empresa.
export const hseqReportsApi = {
  summary: () => client.get('/hseq/reports/summary').then((r) => r.data),
};

export const personnelDashboardApi = {
  get: () => client.get('/personnel-dashboard').then((r) => r.data),
};

// Registros HSEQ reales (ver hseqRecordController.js: un solo controlador para las tres vistas —
// menú principal, proyecto y ficha del trabajador). hseqRecordsApi es la ruta anidada en proyecto;
// generalHseqRecordsApi la global (menú principal, y ficha del trabajador vía ?employeeId=).
export const hseqRecordsApi = {
  list: (pid, params) => client.get(`/projects/${pid}/hseq/records`, { params }).then((r) => r.data),
  alerts: (pid) => client.get(`/projects/${pid}/hseq/records/alerts`).then((r) => r.data),
  get: (pid, id) => client.get(`/projects/${pid}/hseq/records/${id}`).then((r) => r.data),
  create: (pid, data) => client.post(`/projects/${pid}/hseq/records`, data).then((r) => r.data),
  update: (pid, id, data) => client.put(`/projects/${pid}/hseq/records/${id}`, data).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/hseq/records/${id}`),
  sign: (pid, id, signerId, data) => client.post(`/projects/${pid}/hseq/records/${id}/signers/${signerId}/sign`, data).then((r) => r.data),
  requestSignature: (pid, id, signerId, email) => client.post(`/projects/${pid}/hseq/records/${id}/signers/${signerId}/request-signature`, { email }).then((r) => r.data),
  personnelRosterPdfUrl: (pid) => hseqPdfUrl(`/projects/${pid}/hseq/records/personnel-roster/pdf`),
  pdfUrl: (pid, id) => hseqPdfUrl(`/projects/${pid}/hseq/records/${id}/pdf`),
};

export const generalHseqRecordsApi = {
  list: (params) => client.get('/hseq/records', { params }).then((r) => r.data),
  alerts: () => client.get('/hseq/records/alerts').then((r) => r.data),
  get: (id) => client.get(`/hseq/records/${id}`).then((r) => r.data),
  create: (data) => client.post('/hseq/records', data).then((r) => r.data),
  update: (id, data) => client.put(`/hseq/records/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/hseq/records/${id}`),
  sign: (id, signerId, data) => client.post(`/hseq/records/${id}/signers/${signerId}/sign`, data).then((r) => r.data),
  requestSignature: (id, signerId, email) => client.post(`/hseq/records/${id}/signers/${signerId}/request-signature`, { email }).then((r) => r.data),
  pdfUrl: (id) => hseqPdfUrl(`/hseq/records/${id}/pdf`),
  signableUsers: () => client.get('/hseq/records/signable-users').then((r) => r.data),
};

// Firma por enlace de un registro HSEQ (ver hseqSignatureService.js: enlace + código de
// verificación) — página pública /sign-hseq/:token, sin sesión. Mismo criterio que
// voucherSignatureApi/contractSignatureApi: el token largo de la URL es la autenticación; acá
// además hay un paso de código (sendCode/verifyCode) antes de poder firmar.
export const hseqSignatureApi = {
  get: (token) => client.get(`/hseq-signature/${token}`).then((r) => r.data),
  documentUrl: (token) => `${(import.meta.env.VITE_API_URL || 'http://localhost:4000/api')}/hseq-signature/${token}/document`,
  sendCode: (token) => client.post(`/hseq-signature/${token}/send-code`).then((r) => r.data),
  verifyCode: (token, code) => client.post(`/hseq-signature/${token}/verify-code`, { code }).then((r) => r.data),
  sign: (token, data) => client.post(`/hseq-signature/${token}/sign`, data).then((r) => r.data),
};

// Catálogo de EPS/fondos de pensión/ARL (ver socialSecurityProviderController.js): precargado con
// las entidades colombianas más comunes, con opción de crear una nueva si no está en la lista.
export const socialSecurityProvidersApi = {
  list: (type) => client.get('/social-security-providers', { params: { type } }).then((r) => r.data),
  create: (type, name) => client.post('/social-security-providers', { type, name }).then((r) => r.data),
};

// Consorcios / Uniones Temporales: entidades contratantes alternas a la empresa principal,
// asignables a un proyecto (ver Project.consortiumId) para que sus documentos usen este membrete.
export const consortiumsApi = {
  list: () => client.get('/consortiums').then((r) => r.data),
  get: (id) => client.get(`/consortiums/${id}`).then((r) => r.data),
  create: (formData) => client.post('/consortiums', formData).then((r) => r.data),
  update: (id, formData) => client.put(`/consortiums/${id}`, formData).then((r) => r.data),
  remove: (id) => client.delete(`/consortiums/${id}`),
};

export const companyApi = {
  get: () => client.get('/company-settings').then((r) => r.data),
  update: (formData) => client.put('/company-settings', formData).then((r) => r.data),
  completePersonnelSetup: (data) => client.post('/company-settings/personnel-setup', data).then((r) => r.data),
};

export const projectsApi = {
  list: () => client.get('/projects').then((r) => r.data),
  get: (id) => client.get(`/projects/${id}`).then((r) => r.data),
  create: (data) => client.post('/projects', data).then((r) => r.data),
  update: (id, data) => client.put(`/projects/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/projects/${id}`),
  assignUsers: (id, userIds) => client.put(`/projects/${id}/users`, { userIds }).then((r) => r.data),
  uploadPresentationPhoto: (id, formData) => client.post(`/projects/${id}/presentation-photo`, formData).then((r) => r.data),
  uploadLocationMap: (id, formData) => client.post(`/projects/${id}/location-map`, formData).then((r) => r.data),
};

export const deliveryDocumentsApi = {
  list: (pid) => client.get(`/projects/${pid}/delivery-documents`).then((r) => r.data),
  create: (pid, formData) => client.post(`/projects/${pid}/delivery-documents`, formData).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/delivery-documents/${id}`),
};

export const contractsApi = {
  list: (pid) => client.get(`/projects/${pid}/contracts`).then((r) => r.data),
  create: (pid, formData) => client.post(`/projects/${pid}/contracts`, formData).then((r) => r.data),
  update: (pid, id, formData) => client.put(`/projects/${pid}/contracts/${id}`, formData).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/contracts/${id}`),
  scan: (pid, formData) => client.post(`/projects/${pid}/contracts/scan`, formData).then((r) => r.data),
};

export const policiesApi = {
  list: (pid) => client.get(`/projects/${pid}/policies`).then((r) => r.data),
  create: (pid, formData) => client.post(`/projects/${pid}/policies`, formData).then((r) => r.data),
  update: (pid, id, formData) => client.put(`/projects/${pid}/policies/${id}`, formData).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/policies/${id}`),
  scan: (pid, formData) => client.post(`/projects/${pid}/policies/scan`, formData).then((r) => r.data),
};

export const minutesApi = {
  list: (pid) => client.get(`/projects/${pid}/minutes`).then((r) => r.data),
  create: (pid, formData) => client.post(`/projects/${pid}/minutes`, formData).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/minutes/${id}`),
};

export const milestonesApi = {
  list: (pid) => client.get(`/projects/${pid}/milestones`).then((r) => r.data),
  create: (pid, data) => client.post(`/projects/${pid}/milestones`, data).then((r) => r.data),
  update: (pid, id, data) => client.put(`/projects/${pid}/milestones/${id}`, data).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/milestones/${id}`),
};

export const budgetApi = {
  get: (pid) => client.get(`/projects/${pid}/budget`).then((r) => r.data),
  createVersion: (pid, type, aiu = {}) => client.post(`/projects/${pid}/budget`, { type, ...aiu }).then((r) => r.data),
  updateAiu: (pid, budgetId, aiu) => client.put(`/projects/${pid}/budget/${budgetId}`, aiu).then((r) => r.data),
  importFile: (pid, formData) => client.post(`/projects/${pid}/budget/import`, formData).then((r) => r.data),
  addItem: (pid, budgetId, data) => client.post(`/projects/${pid}/budget/${budgetId}/items`, data).then((r) => r.data),
  scanItems: (pid, formData) => client.post(`/projects/${pid}/budget/scan-items`, formData).then((r) => r.data),
  addItemsBulk: (pid, budgetId, items) => client.post(`/projects/${pid}/budget/${budgetId}/items/bulk`, { items }).then((r) => r.data),
  scanItemApu: (pid, formData) => client.post(`/projects/${pid}/budget/scan-item-apu`, formData).then((r) => r.data),
  addItemsWithApu: (pid, budgetId, entries) => client.post(`/projects/${pid}/budget/${budgetId}/items/with-apu`, { entries }).then((r) => r.data),
  updateItem: (pid, budgetId, itemId, data) => client.put(`/projects/${pid}/budget/${budgetId}/items/${itemId}`, data).then((r) => r.data),
  getItemApuDetail: (pid, budgetId, itemId) => client.get(`/projects/${pid}/budget/${budgetId}/items/${itemId}/apu-detail`).then((r) => r.data),
  removeItem: (pid, budgetId, itemId) => client.delete(`/projects/${pid}/budget/${budgetId}/items/${itemId}`),
  exportPdf: (pid, data) => postAndDownload(`/projects/${pid}/budget/export-pdf`, data, 'presupuesto.pdf'),
  exportExcel: (pid, data) => postAndDownload(`/projects/${pid}/budget/export-excel`, data, 'presupuesto.xlsx'),
  getResourceConsolidation: (pid) => client.get(`/projects/${pid}/budget/resource-consolidation`).then((r) => r.data),
  resourceConsolidationPdfUrl: (pid) => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
    const token = localStorage.getItem('token');
    return `${base}/projects/${pid}/budget/resource-consolidation/export-pdf?token=${encodeURIComponent(token)}`;
  },
  resourceConsolidationExcelUrl: (pid) => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
    const token = localStorage.getItem('token');
    return `${base}/projects/${pid}/budget/resource-consolidation/export-excel?token=${encodeURIComponent(token)}`;
  },
};

export const scheduleApi = {
  get: (pid) => client.get(`/projects/${pid}/schedule`).then((r) => r.data),
  generate: (pid) => client.post(`/projects/${pid}/schedule/generate`).then((r) => r.data),
  exportPdfUrl: (pid) => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
    const token = localStorage.getItem('token');
    return `${base}/projects/${pid}/schedule/export-pdf?token=${encodeURIComponent(token)}`;
  },
  exportExcelUrl: (pid) => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
    const token = localStorage.getItem('token');
    return `${base}/projects/${pid}/schedule/export-excel?token=${encodeURIComponent(token)}`;
  },
};

export const progressApi = {
  listEntries: (pid, itemId) => client.get(`/projects/${pid}/progress/items/${itemId}/entries`).then((r) => r.data),
  createEntry: (pid, itemId, formData) => client.post(`/projects/${pid}/progress/items/${itemId}/entries`, formData).then((r) => r.data),
  removeEntry: (pid, itemId, entryId) => client.delete(`/projects/${pid}/progress/items/${itemId}/entries/${entryId}`),
};

export const purchaseOrdersApi = {
  list: (pid) => client.get(`/projects/${pid}/purchase-orders`).then((r) => r.data),
  get: (pid, id) => client.get(`/projects/${pid}/purchase-orders/${id}`).then((r) => r.data),
  create: (pid, data) => client.post(`/projects/${pid}/purchase-orders`, data).then((r) => r.data),
  update: (pid, id, data) => client.put(`/projects/${pid}/purchase-orders/${id}`, data).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/purchase-orders/${id}`),
  updateItem: (pid, id, itemId, data) => client.put(`/projects/${pid}/purchase-orders/${id}/items/${itemId}`, data).then((r) => r.data),
  convertToExpense: (pid, id, data) => client.post(`/projects/${pid}/purchase-orders/${id}/convert-to-expense`, data).then((r) => r.data),
  addReceipt: (pid, id, itemId, data) => client.post(`/projects/${pid}/purchase-orders/${id}/items/${itemId}/receipts`, data).then((r) => r.data),
  updateReceipt: (pid, id, itemId, receiptId, data) => client.put(`/projects/${pid}/purchase-orders/${id}/items/${itemId}/receipts/${receiptId}`, data).then((r) => r.data),
  close: (pid, id, closureReason) => client.post(`/projects/${pid}/purchase-orders/${id}/close`, { closureReason }).then((r) => r.data),
  report: (pid, params) => client.get(`/projects/${pid}/purchase-orders/report`, { params }).then((r) => r.data),
  approve: (pid, id) => client.post(`/projects/${pid}/purchase-orders/${id}/approve`).then((r) => r.data),
  reject: (pid, id) => client.post(`/projects/${pid}/purchase-orders/${id}/reject`).then((r) => r.data),
  addPayment: (pid, id, formData) => client.post(`/projects/${pid}/purchase-orders/${id}/payments`, formData).then((r) => r.data),
  // Lee una cotización de proveedor con IA y devuelve un borrador (nunca crea la orden) — ver
  // purchaseOrderController.scanQuotation.
  scanQuotation: (pid, formData) => client.post(`/projects/${pid}/purchase-orders/scan-quotation`, formData).then((r) => r.data),
};

export const executionApi = {
  dashboard: (pid) => client.get(`/projects/${pid}/execution/dashboard`).then((r) => r.data),
};

export const employeesApi = {
  list: (pid, status) => client.get(`/projects/${pid}/employees`, { params: status ? { status } : {} }).then((r) => r.data),
  get: (pid, id) => client.get(`/projects/${pid}/employees/${id}`).then((r) => r.data),
  create: (pid, formData) => client.post(`/projects/${pid}/employees`, formData).then((r) => r.data),
  update: (pid, id, formData) => client.put(`/projects/${pid}/employees/${id}`, formData).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/employees/${id}`),
  addSocialSecurity: (pid, id, formData) => client.post(`/projects/${pid}/employees/${id}/social-security`, formData).then((r) => r.data),
  addPayment: (pid, id, formData) => client.post(`/projects/${pid}/employees/${id}/payments`, formData).then((r) => r.data),
  severancePreview: (pid, id, data) => client.post(`/projects/${pid}/employees/${id}/severance/preview`, data).then((r) => r.data),
  severanceConfirm: (pid, id, data) => client.post(`/projects/${pid}/employees/${id}/severance`, data).then((r) => r.data),
  uploadPazYSalvo: (pid, id, formData) => client.post(`/projects/${pid}/employees/${id}/severance/paz-y-salvo`, formData).then((r) => r.data),
  uploadCedula: (pid, id, formData) => client.post(`/projects/${pid}/employees/${id}/cedula`, formData).then((r) => r.data),
  // Cálculo en vivo (sin persistir) del valor del contrato para un rango de fechas — ver
  // employeeController.js#previewContractValue.
  previewContractValue: (pid, data) => client.post(`/projects/${pid}/employees/preview-contract-value`, data).then((r) => r.data),
};

// Cálculo y registro de pago de nómina por período — ver payrollController.js. preview() no
// persiste nada; confirm() persiste el PaymentReceipt calculado y genera su PDF de soporte (y, para
// personal administrativo, el Gasto administrativo asociado — ver la especificación de Personal en
// el menú principal / Gasto Administrativo General).
export const payrollApi = {
  preview: (pid, id, data) => client.post(`/projects/${pid}/employees/${id}/payroll/preview`, data).then((r) => r.data),
  confirm: (pid, id, data) => client.post(`/projects/${pid}/employees/${id}/payroll/confirm`, data).then((r) => r.data),
};

// Novedades de nómina (incapacidades, vacaciones, licencias) de un trabajador — ver
// employeeLeaveController.js. create() siempre manda FormData (el archivo de soporte es opcional
// pero el campo 'file' puede o no venir).
export const employeeLeavesApi = {
  list: (pid, employeeId) => client.get(`/projects/${pid}/employees/${employeeId}/leaves`).then((r) => r.data),
  create: (pid, employeeId, formData) => client.post(`/projects/${pid}/employees/${employeeId}/leaves`, formData).then((r) => r.data),
  remove: (pid, employeeId, leaveId) => client.delete(`/projects/${pid}/employees/${employeeId}/leaves/${leaveId}`).then((r) => r.data),
  vacationBalance: (pid, employeeId) => client.get(`/projects/${pid}/employees/${employeeId}/vacation-balance`).then((r) => r.data),
};

export const generalEmployeeLeavesApi = {
  list: (employeeId) => client.get(`/employees/${employeeId}/leaves`).then((r) => r.data),
  create: (employeeId, formData) => client.post(`/employees/${employeeId}/leaves`, formData).then((r) => r.data),
  remove: (employeeId, leaveId) => client.delete(`/employees/${employeeId}/leaves/${leaveId}`).then((r) => r.data),
  vacationBalance: (employeeId) => client.get(`/employees/${employeeId}/vacation-balance`).then((r) => r.data),
};

// Otros descuentos de nómina (préstamos/anticipos, libranzas, embargos, otros autorizados) de un
// trabajador — ver employeeDeductionController.js. No tiene update: solo setStatus (activar/
// desactivar) y remove (solo si todavía no se aplicó ninguna cuota).
export const employeeDeductionsApi = {
  list: (pid, employeeId) => client.get(`/projects/${pid}/employees/${employeeId}/deductions`).then((r) => r.data),
  create: (pid, employeeId, formData) => client.post(`/projects/${pid}/employees/${employeeId}/deductions`, formData).then((r) => r.data),
  setStatus: (pid, employeeId, deductionId, active) => client.post(`/projects/${pid}/employees/${employeeId}/deductions/${deductionId}/status`, { active }).then((r) => r.data),
  remove: (pid, employeeId, deductionId) => client.delete(`/projects/${pid}/employees/${employeeId}/deductions/${deductionId}`).then((r) => r.data),
};

export const generalEmployeeDeductionsApi = {
  list: (employeeId) => client.get(`/employees/${employeeId}/deductions`).then((r) => r.data),
  create: (employeeId, formData) => client.post(`/employees/${employeeId}/deductions`, formData).then((r) => r.data),
  setStatus: (employeeId, deductionId, active) => client.post(`/employees/${employeeId}/deductions/${deductionId}/status`, { active }).then((r) => r.data),
  remove: (employeeId, deductionId) => client.delete(`/employees/${employeeId}/deductions/${deductionId}`).then((r) => r.data),
};

// Licencias/cursos del trabajador con vencimiento (alturas, CONTE, conducción, etc.) — ver
// employeeCertificationController.js.
export const employeeCertificationsApi = {
  list: (pid, employeeId) => client.get(`/projects/${pid}/employees/${employeeId}/certifications`).then((r) => r.data),
  create: (pid, employeeId, formData) => client.post(`/projects/${pid}/employees/${employeeId}/certifications`, formData).then((r) => r.data),
  update: (pid, employeeId, certificationId, formData) => client.put(`/projects/${pid}/employees/${employeeId}/certifications/${certificationId}`, formData).then((r) => r.data),
  remove: (pid, employeeId, certificationId) => client.delete(`/projects/${pid}/employees/${employeeId}/certifications/${certificationId}`).then((r) => r.data),
};

export const generalEmployeeCertificationsApi = {
  list: (employeeId) => client.get(`/employees/${employeeId}/certifications`).then((r) => r.data),
  create: (employeeId, formData) => client.post(`/employees/${employeeId}/certifications`, formData).then((r) => r.data),
  update: (employeeId, certificationId, formData) => client.put(`/employees/${employeeId}/certifications/${certificationId}`, formData).then((r) => r.data),
  remove: (employeeId, certificationId) => client.delete(`/employees/${employeeId}/certifications/${certificationId}`).then((r) => r.data),
};

// Asignaciones trabajador↔contrato (ver EmployeeAssignment.js/employeeAssignmentController.js): un
// trabajador puede estar asignado a varios proyectos/contratos a la vez, sin que esto cambie su
// vinculación principal (administrativo/de proyecto, ver employeesApi.update más arriba).
export const employeeAssignmentsApi = {
  list: (pid, employeeId) => client.get(`/projects/${pid}/employees/${employeeId}/assignments`).then((r) => r.data),
  create: (pid, employeeId, data) => client.post(`/projects/${pid}/employees/${employeeId}/assignments`, data).then((r) => r.data),
  update: (pid, employeeId, assignmentId, data) => client.put(`/projects/${pid}/employees/${employeeId}/assignments/${assignmentId}`, data).then((r) => r.data),
  finalize: (pid, employeeId, assignmentId, data) => client.post(`/projects/${pid}/employees/${employeeId}/assignments/${assignmentId}/finalize`, data).then((r) => r.data),
  remove: (pid, employeeId, assignmentId) => client.delete(`/projects/${pid}/employees/${employeeId}/assignments/${assignmentId}`).then((r) => r.data),
};

export const generalEmployeeAssignmentsApi = {
  list: (employeeId) => client.get(`/employees/${employeeId}/assignments`).then((r) => r.data),
  create: (employeeId, data) => client.post(`/employees/${employeeId}/assignments`, data).then((r) => r.data),
  update: (employeeId, assignmentId, data) => client.put(`/employees/${employeeId}/assignments/${assignmentId}`, data).then((r) => r.data),
  finalize: (employeeId, assignmentId, data) => client.post(`/employees/${employeeId}/assignments/${assignmentId}/finalize`, data).then((r) => r.data),
  remove: (employeeId, assignmentId) => client.delete(`/employees/${employeeId}/assignments/${assignmentId}`).then((r) => r.data),
};

export const employeeContractsApi = {
  contractTypes: () => client.get('/employee-contract-types').then((r) => r.data),
  list: (pid, employeeId) => client.get(`/projects/${pid}/employees/${employeeId}/contracts`).then((r) => r.data),
  generate: (pid, employeeId, data) => client.post(`/projects/${pid}/employees/${employeeId}/contracts`, data).then((r) => r.data),
  generateOtrosi: (pid, employeeId, contractId, data) => client.post(`/projects/${pid}/employees/${employeeId}/contracts/${contractId}/otrosi`, data).then((r) => r.data),
  remove: (pid, employeeId, contractId) => client.delete(`/projects/${pid}/employees/${employeeId}/contracts/${contractId}`).then((r) => r.data),
  // Envía (o reenvía) el link de firma digital de un documento ya generado — ver
  // contractSignatureService.js#requestSignature. Devuelve signUrl aunque el correo falle, para
  // poder copiarlo y mandarlo a mano.
  requestSignature: (pid, employeeId, contractId) => client.post(`/projects/${pid}/employees/${employeeId}/contracts/${contractId}/request-signature`).then((r) => r.data),
  // "Subir contrato externo" (segunda opción de "Generar contrato", ver
  // employeeContractController.js): scan() lee el archivo con IA SIN guardarlo (mismo patrón que
  // contractsApi.scan de Contractual); uploadExternal() persiste el documento; replaceFile()
  // cambia el archivo de un documento externo ya subido.
  scan: (pid, employeeId, formData) => client.post(`/projects/${pid}/employees/${employeeId}/contracts/scan`, formData).then((r) => r.data),
  uploadExternal: (pid, employeeId, formData) => client.post(`/projects/${pid}/employees/${employeeId}/contracts/external`, formData).then((r) => r.data),
  replaceFile: (pid, employeeId, contractId, formData) => client.put(`/projects/${pid}/employees/${employeeId}/contracts/${contractId}/file`, formData).then((r) => r.data),
};

// Personal del menú principal (sin proyecto fijo, ver backend/globalEmployeeRoutes.js) — mismo
// modelo/tabla y misma lógica de negocio que employeesApi/payrollApi/employeeContractsApi (ver el
// comentario equivalente en generalExpensesApi): solo cambia el punto de entrada. Un trabajador
// administrativo (Employee.projectId null) solo aparece/se gestiona por acá; uno de proyecto
// aparece en los dos lados (mismo registro).
export const generalEmployeesApi = {
  list: (params) => client.get('/employees', { params }).then((r) => r.data),
  get: (id) => client.get(`/employees/${id}`).then((r) => r.data),
  create: (formData) => client.post('/employees', formData).then((r) => r.data),
  update: (id, formData) => client.put(`/employees/${id}`, formData).then((r) => r.data),
  remove: (id) => client.delete(`/employees/${id}`),
  addSocialSecurity: (id, formData) => client.post(`/employees/${id}/social-security`, formData).then((r) => r.data),
  addPayment: (id, formData) => client.post(`/employees/${id}/payments`, formData).then((r) => r.data),
  severancePreview: (id, data) => client.post(`/employees/${id}/severance/preview`, data).then((r) => r.data),
  severanceConfirm: (id, data) => client.post(`/employees/${id}/severance`, data).then((r) => r.data),
  uploadPazYSalvo: (id, formData) => client.post(`/employees/${id}/severance/paz-y-salvo`, formData).then((r) => r.data),
  uploadCedula: (id, formData) => client.post(`/employees/${id}/cedula`, formData).then((r) => r.data),
  previewContractValue: (data) => client.post('/employees/preview-contract-value', data).then((r) => r.data),
};

export const generalPayrollApi = {
  preview: (id, data) => client.post(`/employees/${id}/payroll/preview`, data).then((r) => r.data),
  confirm: (id, data) => client.post(`/employees/${id}/payroll/confirm`, data).then((r) => r.data),
};

export const generalEmployeeContractsApi = {
  list: (employeeId) => client.get(`/employees/${employeeId}/contracts`).then((r) => r.data),
  generate: (employeeId, data) => client.post(`/employees/${employeeId}/contracts`, data).then((r) => r.data),
  generateOtrosi: (employeeId, contractId, data) => client.post(`/employees/${employeeId}/contracts/${contractId}/otrosi`, data).then((r) => r.data),
  remove: (employeeId, contractId) => client.delete(`/employees/${employeeId}/contracts/${contractId}`).then((r) => r.data),
  requestSignature: (employeeId, contractId) => client.post(`/employees/${employeeId}/contracts/${contractId}/request-signature`).then((r) => r.data),
  scan: (employeeId, formData) => client.post(`/employees/${employeeId}/contracts/scan`, formData).then((r) => r.data),
  uploadExternal: (employeeId, formData) => client.post(`/employees/${employeeId}/contracts/external`, formData).then((r) => r.data),
  replaceFile: (employeeId, contractId, formData) => client.put(`/employees/${employeeId}/contracts/${contractId}/file`, formData).then((r) => r.data),
};

// Flujo PÚBLICO de firma digital de contratos (sin sesión, ver contractSignatureRoutes.js): el
// token largo de la URL es la autenticación. Reutiliza el mismo cliente axios de siempre (si por
// casualidad hay un token de sesión guardado en este navegador no estorba: estas rutas no lo
// exigen ni lo usan).
export const contractSignatureApi = {
  get: (token) => client.get(`/contract-signature/${token}`).then((r) => r.data),
  documentUrl: (token) => `${(import.meta.env.VITE_API_URL || 'http://localhost:4000/api')}/contract-signature/${token}/document`,
  sign: (token, data) => client.post(`/contract-signature/${token}`, data).then((r) => r.data),
};

// URL directa con el token en query string (el backend ya acepta ?token= en GET, ver
// middleware/auth.js) — mismo patrón que scheduleApi.exportPdfUrl, para un link <a target="_blank">
// en vez de una descarga por blob: el comprobante se puede VER inline, no solo descargar.
function pdfUrlWithToken(path) {
  const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
  const token = localStorage.getItem('token');
  return `${base}${path}?token=${encodeURIComponent(token)}`;
}

export const expensesApi = {
  list: (pid, params) => client.get(`/projects/${pid}/expenses`, { params }).then((r) => r.data),
  create: (pid, formData) => client.post(`/projects/${pid}/expenses`, formData).then((r) => r.data),
  update: (pid, id, formData) => client.put(`/projects/${pid}/expenses/${id}`, formData).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/expenses/${id}`),
  setBudget: (pid, data) => client.post(`/projects/${pid}/expenses/budget`, data).then((r) => r.data),
  summary: (pid) => client.get(`/projects/${pid}/expenses/summary`).then((r) => r.data),
  scan: (pid, formData) => client.post(`/projects/${pid}/expenses/scan`, formData).then((r) => r.data),
  // Comprobante de egreso — ver pdfService.js#generateExpenseReceiptPdf. Se genera en vivo en cada
  // vista, así que siempre refleja el dato actual del gasto (no hay nada que "regenerar" a mano).
  receiptPdfUrl: (pid, id) => pdfUrlWithToken(`/projects/${pid}/expenses/${id}/pdf`),
  // Firma digital por rol (ver voucherSignatureService.js): signatures() trae el estado de cada
  // rol; sign() firma dentro de la app (usuario ya autenticado); requestSignature() genera/reenvía
  // el enlace público (y lo manda por correo si se da email) para que firme alguien sin cuenta.
  signatures: (pid, id) => client.get(`/projects/${pid}/expenses/${id}/signatures`).then((r) => r.data),
  sign: (pid, id, role, data) => client.post(`/projects/${pid}/expenses/${id}/signatures/${role}`, data).then((r) => r.data),
  requestSignature: (pid, id, role, email) => client.post(`/projects/${pid}/expenses/${id}/signatures/${role}/request`, { email }).then((r) => r.data),
};

// Vista general de Gastos (sin proyecto fijo, ver backend/globalExpenseRoutes.js) — mismo modelo y
// misma lógica que expensesApi; solo cambia el punto de entrada (proyecto va como filtro/campo
// opcional en vez de venir fijo en la URL).
export const generalExpensesApi = {
  list: (params) => client.get('/expenses', { params }).then((r) => r.data),
  create: (formData) => client.post('/expenses', formData).then((r) => r.data),
  update: (id, formData) => client.put(`/expenses/${id}`, formData).then((r) => r.data),
  remove: (id) => client.delete(`/expenses/${id}`),
  scan: (formData) => client.post('/expenses/scan', formData).then((r) => r.data),
  receiptPdfUrl: (id) => pdfUrlWithToken(`/expenses/${id}/pdf`),
  signatures: (id) => client.get(`/expenses/${id}/signatures`).then((r) => r.data),
  sign: (id, role, data) => client.post(`/expenses/${id}/signatures/${role}`, data).then((r) => r.data),
  requestSignature: (id, role, email) => client.post(`/expenses/${id}/signatures/${role}/request`, { email }).then((r) => r.data),
};

export const cashBoxesApi = {
  list: () => client.get('/cash-boxes').then((r) => r.data),
  get: (id) => client.get(`/cash-boxes/${id}`).then((r) => r.data),
  create: (data) => client.post('/cash-boxes', data).then((r) => r.data),
  update: (id, data) => client.put(`/cash-boxes/${id}`, data).then((r) => r.data),
  setStatus: (id, status) => client.post(`/cash-boxes/${id}/status`, { status }).then((r) => r.data),
  // formData: siempre FormData (aunque no haya archivo de soporte) — el backend acepta
  // withholdings como JSON serializado en un campo de texto dentro del multipart.
  addMovement: (id, formData) => client.post(`/cash-boxes/${id}/movements`, formData).then((r) => r.data),
  updateMovement: (id, movementId, formData) => client.put(`/cash-boxes/${id}/movements/${movementId}`, formData).then((r) => r.data),
  removeMovement: (id, movementId) => client.delete(`/cash-boxes/${id}/movements/${movementId}`).then((r) => r.data),
  // Comprobante de ingreso — ver pdfService.js#generateCashIncomeReceiptPdf. También se usa desde
  // "Pagos al proyecto" (ProjectPaymentsPage.jsx): un pago ahí ES un CashBoxMovement, mismo id.
  movementReceiptPdfUrl: (id, movementId) => pdfUrlWithToken(`/cash-boxes/${id}/movements/${movementId}/pdf`),
  movementSignatures: (id, movementId) => client.get(`/cash-boxes/${id}/movements/${movementId}/signatures`).then((r) => r.data),
  signMovement: (id, movementId, role, data) => client.post(`/cash-boxes/${id}/movements/${movementId}/signatures/${role}`, data).then((r) => r.data),
  requestMovementSignature: (id, movementId, role, email) => client.post(`/cash-boxes/${id}/movements/${movementId}/signatures/${role}/request`, { email }).then((r) => r.data),
};

// Flujo PÚBLICO de firma digital de comprobantes de egreso/ingreso (sin sesión, ver
// voucherSignatureRoutes.js) — mismo criterio que contractSignatureApi: el token largo de la URL es
// la autenticación.
export const voucherSignatureApi = {
  get: (token) => client.get(`/voucher-signature/${token}`).then((r) => r.data),
  documentUrl: (token) => `${(import.meta.env.VITE_API_URL || 'http://localhost:4000/api')}/voucher-signature/${token}/document`,
  sign: (token, data) => client.post(`/voucher-signature/${token}`, data).then((r) => r.data),
};

export const withholdingTypesApi = {
  list: () => client.get('/withholding-types').then((r) => r.data),
  create: (data) => client.post('/withholding-types', data).then((r) => r.data),
  update: (id, data) => client.put(`/withholding-types/${id}`, data).then((r) => r.data),
  setStatus: (id, active) => client.post(`/withholding-types/${id}/status`, { active }).then((r) => r.data),
};

// Catálogo de categorías de Gasto Administrativo General por empresa (Administración > Parámetros)
// — mismo patrón que withholdingTypesApi.
export const adminExpenseCategoriesApi = {
  list: () => client.get('/admin-expense-categories').then((r) => r.data),
  create: (data) => client.post('/admin-expense-categories', data).then((r) => r.data),
  update: (id, data) => client.put(`/admin-expense-categories/${id}`, data).then((r) => r.data),
  setStatus: (id, active) => client.post(`/admin-expense-categories/${id}/status`, { active }).then((r) => r.data),
};

// Catálogo de tipos de licencia remunerada (Administración > Parámetros) — mismo patrón que
// withholdingTypesApi. No tiene remove: un tipo ya usado en una novedad no se puede eliminar.
export const leaveTypesApi = {
  list: () => client.get('/leave-types').then((r) => r.data),
  create: (data) => client.post('/leave-types', data).then((r) => r.data),
  update: (id, data) => client.put(`/leave-types/${id}`, data).then((r) => r.data),
  setStatus: (id, active) => client.post(`/leave-types/${id}/status`, { active }).then((r) => r.data),
};

// Catálogo de Cargos (Personal > Configuración, Fase 1e) — mismo patrón que leaveTypesApi: sin
// remove, un cargo ya asignado a trabajadores no se puede eliminar, solo editar/desactivar.
export const positionsApi = {
  list: () => client.get('/positions').then((r) => r.data),
  create: (data) => client.post('/positions', data).then((r) => r.data),
  update: (id, data) => client.put(`/positions/${id}`, data).then((r) => r.data),
  setStatus: (id, active) => client.post(`/positions/${id}/status`, { active }).then((r) => r.data),
};

// Calendario de festivos de Colombia (Administración > Parámetros) — sembrado automáticamente pero
// editable, ver publicHolidayController.js.
export const publicHolidaysApi = {
  list: (year) => client.get('/public-holidays', { params: year ? { year } : {} }).then((r) => r.data),
  create: (data) => client.post('/public-holidays', data).then((r) => r.data),
  update: (id, data) => client.put(`/public-holidays/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/public-holidays/${id}`).then((r) => r.data),
};

// Reporte de Gastos Administrativos Generales — ver adminExpenseReportService.js. "Comparación
// entre periodos" no es un endpoint aparte: el frontend llama get() dos veces con distinto
// from/to y compara los resultados en pantalla.
export const adminExpenseReportApi = {
  get: (params) => client.get('/admin-expenses/report', { params }).then((r) => r.data),
  exportPdf: (params) => getAndDownload('/admin-expenses/report/export-pdf', params, 'reporte-gastos-administrativos.pdf'),
  exportExcel: (params) => getAndDownload('/admin-expenses/report/export-excel', params, 'reporte-gastos-administrativos.xlsx'),
};

export const projectPaymentsApi = {
  summary: (pid) => client.get(`/projects/${pid}/payments/summary`).then((r) => r.data),
  list: (pid, params) => client.get(`/projects/${pid}/payments`, { params }).then((r) => r.data),
  exportPdf: (pid, params) => getAndDownload(`/projects/${pid}/payments/export-pdf`, params, 'pagos-proyecto.pdf'),
  exportExcel: (pid, params) => getAndDownload(`/projects/${pid}/payments/export-excel`, params, 'pagos-proyecto.xlsx'),
};

export const thirdPartiesApi = {
  list: (params) => client.get('/third-parties', { params }).then((r) => r.data),
  get: (id) => client.get(`/third-parties/${id}`).then((r) => r.data),
  create: (formData) => client.post('/third-parties', formData).then((r) => r.data),
  update: (id, formData) => client.put(`/third-parties/${id}`, formData).then((r) => r.data),
  remove: (id) => client.delete(`/third-parties/${id}`),
  scanRut: (formData) => client.post('/third-parties/scan-rut', formData).then((r) => r.data),
  // Proyectos vinculados a un cliente (Project.clientId), con el valor de su presupuesto vigente
  // y el total acumulado — ver thirdPartyController.getClientProjects en el backend.
  getProjects: (id) => client.get(`/third-parties/${id}/projects`).then((r) => r.data),
};

// Órdenes de compra creadas desde la ficha de un proveedor (proyecto opcional), mismo modelo y
// misma lógica de negocio que purchaseOrdersApi (ver backend/purchaseOrderController.js) — solo
// cambia el punto de entrada: /purchase-orders en vez de /projects/:id/purchase-orders. Una orden
// creada aquí con projectId aparece automáticamente en el listado de ese proyecto en Ejecución.
export const supplierPurchaseOrdersApi = {
  list: (params) => client.get('/purchase-orders', { params }).then((r) => r.data),
  get: (id) => client.get(`/purchase-orders/${id}`).then((r) => r.data),
  create: (data) => client.post('/purchase-orders', data).then((r) => r.data),
  update: (id, data) => client.put(`/purchase-orders/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/purchase-orders/${id}`),
  updateItem: (id, itemId, data) => client.put(`/purchase-orders/${id}/items/${itemId}`, data).then((r) => r.data),
  convertToExpense: (id, data) => client.post(`/purchase-orders/${id}/convert-to-expense`, data).then((r) => r.data),
  addReceipt: (id, itemId, data) => client.post(`/purchase-orders/${id}/items/${itemId}/receipts`, data).then((r) => r.data),
  updateReceipt: (id, itemId, receiptId, data) => client.put(`/purchase-orders/${id}/items/${itemId}/receipts/${receiptId}`, data).then((r) => r.data),
  close: (id, closureReason) => client.post(`/purchase-orders/${id}/close`, { closureReason }).then((r) => r.data),
  approve: (id) => client.post(`/purchase-orders/${id}/approve`).then((r) => r.data),
  reject: (id) => client.post(`/purchase-orders/${id}/reject`).then((r) => r.data),
  addPayment: (id, formData) => client.post(`/purchase-orders/${id}/payments`, formData).then((r) => r.data),
  scanQuotation: (formData) => client.post('/purchase-orders/scan-quotation', formData).then((r) => r.data),
};

// Estudio de Mercado de Cotizaciones: módulo "plus" (ver Company.enabledFeatures / HasFeature),
// disponible global (sin pid) y por proyecto (con pid) — mismo backend en ambos casos, ver
// backend/routes/marketStudyRoutes.js y globalMarketStudyRoutes.js.
function marketStudyBase(pid) { return pid ? `/projects/${pid}/market-studies` : '/market-studies'; }
export const marketStudiesApi = {
  list: (pid, params) => client.get(marketStudyBase(pid), { params }).then((r) => r.data),
  get: (pid, id) => client.get(`${marketStudyBase(pid)}/${id}`).then((r) => r.data),
  create: (pid, data) => client.post(marketStudyBase(pid), data).then((r) => r.data),
  update: (pid, id, data) => client.put(`${marketStudyBase(pid)}/${id}`, data).then((r) => r.data),
  remove: (pid, id) => client.delete(`${marketStudyBase(pid)}/${id}`),
  scanQuotation: (pid, id, formData) => client.post(`${marketStudyBase(pid)}/${id}/scan`, formData).then((r) => r.data),
  addQuotation: (pid, id, formData) => client.post(`${marketStudyBase(pid)}/${id}/quotations`, formData).then((r) => r.data),
  updateQuotation: (pid, id, quotationId, data) => client.put(`${marketStudyBase(pid)}/${id}/quotations/${quotationId}`, data).then((r) => r.data),
  removeQuotation: (pid, id, quotationId) => client.delete(`${marketStudyBase(pid)}/${id}/quotations/${quotationId}`),
  comparison: (pid, id) => client.get(`${marketStudyBase(pid)}/${id}/comparison`).then((r) => r.data),
  generateDraft: (pid, id, data) => client.post(`${marketStudyBase(pid)}/${id}/generate-draft`, data).then((r) => r.data),
};

export const inventoryItemsApi = {
  list: (params) => client.get('/inventory-items', { params }).then((r) => r.data),
  get: (id) => client.get(`/inventory-items/${id}`).then((r) => r.data),
  history: (id) => client.get(`/inventory-items/${id}/history`).then((r) => r.data),
  create: (formData) => client.post('/inventory-items', formData).then((r) => r.data),
  update: (id, formData) => client.put(`/inventory-items/${id}`, formData).then((r) => r.data),
  remove: (id) => client.delete(`/inventory-items/${id}`),
};

export const inventoryCheckoutsApi = {
  list: (params) => client.get('/inventory-checkouts', { params }).then((r) => r.data),
  get: (id) => client.get(`/inventory-checkouts/${id}`).then((r) => r.data),
  create: (data) => client.post('/inventory-checkouts', data).then((r) => r.data),
  checkin: (id, data) => client.post(`/inventory-checkouts/${id}/checkin`, data).then((r) => r.data),
  justify: (id, itemId, data) => client.post(`/inventory-checkouts/${id}/items/${itemId}/justify`, data).then((r) => r.data),
  notifySalida: (id, numero) => client.post(`/inventory-checkouts/${id}/notify-salida`, { numero }).then((r) => r.data),
  notifyEntrada: (id, numero, confirmationId) => client.post(`/inventory-checkouts/${id}/notify-entrada`, { numero, confirmationId }).then((r) => r.data),
};

// Endpoints públicos (sin autenticación) para el enlace de confirmación de recepción/devolución
// enviado por WhatsApp. Se usa el mismo cliente axios: si hay un token viejo en localStorage se
// envía igual, pero el backend no lo exige en estas rutas.
export const inventoryConfirmationsApi = {
  get: (token) => client.get(`/inventory-confirmations/${token}`).then((r) => r.data),
  confirm: (token) => client.post(`/inventory-confirmations/${token}/confirm`).then((r) => r.data),
};

// Inventario de Materiales — módulo aparte de inventoryItemsApi/inventoryCheckoutsApi (que siguen
// siendo solo Equipos y Herramientas, sin cambios).
export const warehousesApi = {
  list: () => client.get('/warehouses').then((r) => r.data),
  get: (id) => client.get(`/warehouses/${id}`).then((r) => r.data),
  create: (data) => client.post('/warehouses', data).then((r) => r.data),
  update: (id, data) => client.put(`/warehouses/${id}`, data).then((r) => r.data),
};

export const materialsApi = {
  list: (categoryId) => client.get('/materials', { params: categoryId ? { categoryId } : {} }).then((r) => r.data),
  search: (q, categoryId) => client.get('/materials/search', { params: { q, categoryId } }).then((r) => r.data),
  create: (data) => client.post('/materials', data).then((r) => r.data),
  update: (id, data) => client.put(`/materials/${id}`, data).then((r) => r.data),
  setStatus: (id, active) => client.post(`/materials/${id}/status`, { active }).then((r) => r.data),
  bulkRecategorize: (materialIds, categoryId) => client.post('/materials/bulk-recategorize', { materialIds, categoryId }).then((r) => r.data),
  merge: (id, intoMaterialId) => client.post(`/materials/${id}/merge`, { intoMaterialId }).then((r) => r.data),
  remove: (id) => client.delete(`/materials/${id}`),
};

// Importación masiva de materiales desde Excel/CSV (ver materialImportController.js).
export const materialImportApi = {
  downloadTemplate: () => getAndDownload('/materials/import/template', {}, 'plantilla-materiales.xlsx'),
  parse: (file, mapping) => {
    const form = new FormData();
    form.append('file', file);
    if (mapping) form.append('mapping', JSON.stringify(mapping));
    return client.post('/materials/import/parse', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data);
  },
  commit: (rows) => client.post('/materials/import/commit', { rows }).then((r) => r.data),
  exportErrors: (errorRows) => postAndDownload('/materials/import/export-errors', { errorRows }, 'materiales-con-error.xlsx'),
};

export const materialCategoriesApi = {
  list: () => client.get('/material-categories').then((r) => r.data),
  create: (data) => client.post('/material-categories', data).then((r) => r.data),
  update: (id, data) => client.put(`/material-categories/${id}`, data).then((r) => r.data),
  setStatus: (id, active) => client.post(`/material-categories/${id}/status`, { active }).then((r) => r.data),
  remove: (id) => client.delete(`/material-categories/${id}`),
};

export const materialTransfersApi = {
  list: (warehouseId) => client.get('/material-transfers', { params: warehouseId ? { warehouseId } : {} }).then((r) => r.data),
  get: (id) => client.get(`/material-transfers/${id}`).then((r) => r.data),
  create: (data) => client.post('/material-transfers', data).then((r) => r.data),
  confirm: (id, data) => client.post(`/material-transfers/${id}/confirm`, data).then((r) => r.data),
  reject: (id, rejectionReason) => client.post(`/material-transfers/${id}/reject`, { rejectionReason }).then((r) => r.data),
  voidSigned: (id, observation) => client.post(`/material-transfers/${id}/void`, { observation }).then((r) => r.data),
  requestSignature: (id, data) => client.post(`/material-transfers/${id}/request-signature`, data).then((r) => r.data),
  getSignature: (id) => client.get(`/material-transfers/${id}/signature`).then((r) => r.data),
  pdfUrl: (id) => pdfUrlWithToken(`/material-transfers/${id}/pdf`),
};

export const materialIssuesApi = {
  list: (params) => client.get('/material-issues', { params }).then((r) => r.data),
  get: (id) => client.get(`/material-issues/${id}`).then((r) => r.data),
  create: (data) => client.post('/material-issues', data).then((r) => r.data),
  sign: (id, data) => client.post(`/material-issues/${id}/sign`, data).then((r) => r.data),
  reject: (id, rejectionReason) => client.post(`/material-issues/${id}/reject`, { rejectionReason }).then((r) => r.data),
  voidSigned: (id, observation) => client.post(`/material-issues/${id}/void`, { observation }).then((r) => r.data),
  requestSignature: (id, data) => client.post(`/material-issues/${id}/request-signature`, data).then((r) => r.data),
  getSignature: (id) => client.get(`/material-issues/${id}/signature`).then((r) => r.data),
  pdfUrl: (id) => pdfUrlWithToken(`/material-issues/${id}/pdf`),
};

export const materialReturnsApi = {
  list: (params) => client.get('/material-returns', { params }).then((r) => r.data),
  get: (id) => client.get(`/material-returns/${id}`).then((r) => r.data),
  returnable: (issueId) => client.get(`/material-returns/returnable/${issueId}`).then((r) => r.data),
  create: (data) => client.post('/material-returns', data).then((r) => r.data),
  sign: (id, data) => client.post(`/material-returns/${id}/sign`, data).then((r) => r.data),
  reject: (id, rejectionReason) => client.post(`/material-returns/${id}/reject`, { rejectionReason }).then((r) => r.data),
  voidSigned: (id, observation) => client.post(`/material-returns/${id}/void`, { observation }).then((r) => r.data),
  requestSignature: (id, data) => client.post(`/material-returns/${id}/request-signature`, data).then((r) => r.data),
  pdfUrl: (id) => pdfUrlWithToken(`/material-returns/${id}/pdf`),
};

// Kardex: histórico unificado de movimientos (Fase 6) — puramente de lectura, filtros vía query
// params (ver materialKardexController.js).
export const materialKardexApi = {
  list: (params) => client.get('/material-kardex', { params }).then((r) => r.data),
};

// Análisis de material por contrato (Fase 7) — ver materialContractAnalysisController.js.
export const materialContractAnalysisApi = {
  get: (projectId) => client.get(`/projects/${projectId}/material-analysis`).then((r) => r.data),
  pdfUrl: (projectId) => pdfUrlWithToken(`/projects/${projectId}/material-analysis/pdf`),
  excelUrl: (projectId) => pdfUrlWithToken(`/projects/${projectId}/material-analysis/excel`),
};

// Flujo PÚBLICO de firma/rechazo de movimientos del Inventario de Materiales (traslados/salidas/
// devoluciones, sin sesión, ver materialSignatureRoutes.js) — mismo criterio que voucherSignatureApi.
export const materialSignatureApi = {
  get: (token) => client.get(`/sign-material/${token}`).then((r) => r.data),
  documentUrl: (token) => `${(import.meta.env.VITE_API_URL || 'http://localhost:4000/api')}/sign-material/${token}/document`,
  sign: (token, data) => client.post(`/sign-material/${token}/sign`, data).then((r) => r.data),
  reject: (token, rejectionReason) => client.post(`/sign-material/${token}/reject`, { rejectionReason }).then((r) => r.data),
};

export const risksApi = {
  list: (pid) => client.get(`/projects/${pid}/risks`).then((r) => r.data),
  create: (pid, data) => client.post(`/projects/${pid}/risks`, data).then((r) => r.data),
  update: (pid, id, data) => client.put(`/projects/${pid}/risks/${id}`, data).then((r) => r.data),
  remove: (pid, id) => client.delete(`/projects/${pid}/risks/${id}`),
};

export const reportsApi = {
  evm: (pid, asOfDate) => client.get(`/projects/${pid}/reports/evm`, { params: asOfDate ? { asOfDate } : {} }).then((r) => r.data),
  sCurve: (pid) => client.get(`/projects/${pid}/reports/s-curve`).then((r) => r.data),
  milestonesMinutes: (pid) => client.get(`/projects/${pid}/reports/milestones-minutes`).then((r) => r.data),
  progressByItem: (pid) => client.get(`/projects/${pid}/reports/progress-by-item`).then((r) => r.data),
  exportPdfUrl: (pid) => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
    const token = localStorage.getItem('token');
    return `${base}/projects/${pid}/reports/export-pdf?token=${encodeURIComponent(token)}`;
  },
  // Borrador de las 9 secciones del Informe para Cliente, para la vista previa editable (ver
  // ClientReportPreviewPage.jsx) — la exportación final va por exportClientReportPdf (POST, con
  // los textos editados), nunca por un link GET directo como los demás informes: este sí necesita
  // pasar por la vista previa antes de generarse.
  clientReportDraft: (pid) => client.get(`/projects/${pid}/reports/client-draft`).then((r) => r.data),
  exportClientReportPdf: (pid, overrides) => postAndDownload(`/projects/${pid}/reports/client-pdf`, overrides, 'informe-cliente.pdf'),
  internalReportPdfUrl: (pid, from, to) => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
    const token = localStorage.getItem('token');
    const params = new URLSearchParams({ token: token || '' });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return `${base}/projects/${pid}/reports/internal-pdf?${params.toString()}`;
  },
};

export const priceItemsApi = {
  list: () => client.get('/price-items').then((r) => r.data),
  get: (id) => client.get(`/price-items/${id}`).then((r) => r.data),
  create: (data) => client.post('/price-items', data).then((r) => r.data),
  update: (id, data) => client.put(`/price-items/${id}`, data).then((r) => r.data),
  updateValue: (id, data) => client.put(`/price-items/${id}/value`, data).then((r) => r.data),
  remove: (id) => client.delete(`/price-items/${id}`),
  importExcel: (formData) => client.post('/price-items/import', formData).then((r) => r.data),
  templateUrl: () => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
    const token = localStorage.getItem('token');
    return `${base}/price-items/import/template?token=${encodeURIComponent(token)}`;
  },
};

export const apuApi = {
  list: () => client.get('/apus').then((r) => r.data),
  get: (id) => client.get(`/apus/${id}`).then((r) => r.data),
  create: (data) => client.post('/apus', data).then((r) => r.data),
  update: (id, data) => client.put(`/apus/${id}`, data).then((r) => r.data),
  remove: (id) => client.delete(`/apus/${id}`),
  addComponent: (id, data) => client.post(`/apus/${id}/components`, data).then((r) => r.data),
  removeComponent: (id, componentId) => client.delete(`/apus/${id}/components/${componentId}`),
  importCatalog: (formData) => client.post('/apus/import', formData).then((r) => r.data),
  listImports: () => client.get('/apus/imports').then((r) => r.data),
  priceHistory: (id) => client.get(`/apus/${id}/price-history`).then((r) => r.data),
  exportPdf: (id, data, code) => postAndDownload(`/apus/${id}/export-pdf`, data, `apu-${code || id}.pdf`),
  exportExcel: (id, data, code) => postAndDownload(`/apus/${id}/export-excel`, data, `apu-${code || id}.xlsx`),
};

export const quotationsApi = {
  list: () => client.get('/quotations').then((r) => r.data),
  get: (id) => client.get(`/quotations/${id}`).then((r) => r.data),
  create: (data) => client.post('/quotations', data).then((r) => r.data),
  update: (id, data) => client.put(`/quotations/${id}`, data).then((r) => r.data),
  updateAiu: (id, aiu) => client.put(`/quotations/${id}/budget-aiu`, aiu).then((r) => r.data),
  remove: (id) => client.delete(`/quotations/${id}`),
  addItem: (id, data) => client.post(`/quotations/${id}/items`, data).then((r) => r.data),
  updateItem: (id, itemId, data) => client.put(`/quotations/${id}/items/${itemId}`, data).then((r) => r.data),
  removeItem: (id, itemId) => client.delete(`/quotations/${id}/items/${itemId}`),
  convert: (id) => client.post(`/quotations/${id}/convert`).then((r) => r.data),
  exportBudgetPdf: (id, data) => postAndDownload(`/quotations/${id}/export-pdf`, data, 'presupuesto.pdf'),
  exportBudgetExcel: (id, data) => postAndDownload(`/quotations/${id}/export-excel`, data, 'presupuesto.xlsx'),
  pdfUrl: (id) => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api');
    const token = localStorage.getItem('token');
    return `${base}/quotations/${id}/pdf?token=${encodeURIComponent(token)}`;
  },
};
