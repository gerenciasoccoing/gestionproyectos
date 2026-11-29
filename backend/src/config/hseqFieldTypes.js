// Tipos de campo del motor de plantillas HSEQ (ver la especificación, sección 2.1 "Tipos de
// campo") — catálogo fijo, usado tanto para validar el constructor de plantillas
// (hseqTemplateController.js) como para que el renderizador de PDF (hseqPdfRenderer.js) y el
// formulario de captura del frontend sepan cómo mostrar/guardar cada campo.
const FIELD_TYPES = [
  'texto', 'numero', 'fecha', 'hora', 'seleccion',
  'si_no_na', // casillas SÍ/NO/N.A.
  'escala_br', // B/R
  'escala_bmrna', // B/M/R/N.A.
  'tabla_repetible', // filas repetibles con columnas configurables (ej. pasos del ATS)
  'matriz_trabajador_elemento', // trabajador × elemento (ej. inspección de EPP)
  'archivo', // foto o adjunto
  'firma', // bloque de firma con rol (ver signerRoles de la plantilla, no un campo más de `data`)
];

// Campos que el sistema autocompleta en vez de pedirlos a mano (ver la especificación: "empresa,
// contrato/OT, lugar, actividad, datos del trabajador... certificados vigentes") — un campo con
// systemSource distinto de null nunca se pide en el formulario de captura; se resuelve en
// hseqRecordService.js#resolveSystemFields al crear o mostrar el registro.
const SYSTEM_SOURCES = [
  'company.name', 'company.nit', 'project.name', 'project.contractNumber', 'project.client',
  'employee.name', 'employee.documentNumber', 'employee.position', 'employee.epsName',
  'employee.pensionFundName', 'employee.arlName', 'employee.phone', 'employee.emergencyContactPhone',
  'employee.emergencyContactRelationship',
];

const SCOPES = ['empresa', 'contrato', 'ambos'];
const TARGET_TYPES = ['trabajador', 'grupal', 'documento'];
// [PREFIJO]-[TIPO]-[consecutivo] — ver hseqCodingService.js. 'ft' = formato diligenciable
// (registros/permisos/inspecciones/actas), 'doc' = documento del sistema (política/matriz/plan/
// programa), 'pr' = procedimiento.
const CODE_TIPOS = ['ft', 'doc', 'pr'];

module.exports = { FIELD_TYPES, SYSTEM_SOURCES, SCOPES, TARGET_TYPES, CODE_TIPOS };
