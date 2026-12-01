import { hseqRecordsApi, generalHseqRecordsApi } from '../../api';

// Une las rutas anidada (proyecto) y global (menú principal / ficha del trabajador) de registros
// HSEQ en un solo objeto, mismo criterio que employeeApiFactory.js#buildEmployeeApi: el componente
// que diligencia/firma/muestra un registro no decide cuál ruta llamar, solo si hay projectId.
export function buildHseqRecordsApi(projectId) {
  const isGeneral = !projectId;
  return isGeneral ? {
    isGeneral,
    list: (params) => generalHseqRecordsApi.list(params),
    alerts: () => generalHseqRecordsApi.alerts(),
    get: (id) => generalHseqRecordsApi.get(id),
    create: (data) => generalHseqRecordsApi.create(data),
    update: (id, data) => generalHseqRecordsApi.update(id, data),
    remove: (id) => generalHseqRecordsApi.remove(id),
    sign: (id, signerId, data) => generalHseqRecordsApi.sign(id, signerId, data),
    requestSignature: (id, signerId, email) => generalHseqRecordsApi.requestSignature(id, signerId, email),
    pdfUrl: (id) => generalHseqRecordsApi.pdfUrl(id),
    signableUsers: () => generalHseqRecordsApi.signableUsers(),
  } : {
    isGeneral,
    list: (params) => hseqRecordsApi.list(projectId, params),
    alerts: () => hseqRecordsApi.alerts(projectId),
    get: (id) => hseqRecordsApi.get(projectId, id),
    create: (data) => hseqRecordsApi.create(projectId, data),
    update: (id, data) => hseqRecordsApi.update(projectId, id, data),
    remove: (id) => hseqRecordsApi.remove(projectId, id),
    sign: (id, signerId, data) => hseqRecordsApi.sign(projectId, id, signerId, data),
    requestSignature: (id, signerId, email) => hseqRecordsApi.requestSignature(projectId, id, signerId, email),
    pdfUrl: (id) => hseqRecordsApi.pdfUrl(projectId, id),
    personnelRosterPdfUrl: () => hseqRecordsApi.personnelRosterPdfUrl(projectId),
    // El picker de firmantes 'plataforma' necesita la lista de usuarios de la empresa — no depende
    // del proyecto, siempre pasa por la ruta global aunque se esté creando un registro de contrato.
    signableUsers: () => generalHseqRecordsApi.signableUsers(),
  };
}
