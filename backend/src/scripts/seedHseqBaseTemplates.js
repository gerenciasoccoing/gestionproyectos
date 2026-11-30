// Siembra los 8 formatos base de HSEQ (ver la especificación, sección 2.3) como HseqTemplate reales
// — reproduce fielmente sus secciones, campos, opciones y textos legales (sin los datos de ejemplo
// diligenciados en los archivos originales, ni su control de cambios/Elaboró-Revisó-Aprobó, ver la
// especificación de la sección 2.2). Cada plantilla nace en versión 1 con el código nuevo
// [PREFIJO]-[TIPO]-[consecutivo] (ver hseqCodingService.js) y guarda su código original solo como
// referencia (legacyCode, ver HseqTemplate.js).
//
// Propiedades de fieldsSchema usadas acá, además de key/label/type/required (ver
// hseqFieldTypes.js#FIELD_TYPES):
//   - group: encabezado de sección para agrupar campos visualmente (ver hseqPdfRenderer.js).
//   - systemSource: el valor se autocompleta desde el sistema (ver hseqFieldTypes.js#SYSTEM_SOURCES).
//   - columns: columnas de una 'tabla_repetible' que el usuario puede agregar fila por fila.
//   - fixedRows: filas FIJAS de una 'tabla_repetible' que no son de alta libre (ej. el checklist
//     de inspección de alturas, con sus mismos ítems siempre) — cada una { key, group, numero, item }.
//   - subColumns: para 'matriz_trabajador_elemento', las sub-calificaciones por elemento (ej. ['C','U']
//     = Condición/Uso en la inspección de EPP) en vez de una sola.
//   - hasObservaciones: la matriz incluye una columna libre de observaciones por fila (trabajador).
//
// Idempotente por legacyCode: si ya existe una plantilla con ese legacyCode para la empresa, se
// omite (no actualiza una ya editada a mano) — mismo criterio de "no pisar lo que el usuario ya
// ajustó" que el resto de backfills de este proyecto.
//
// Uso: node src/scripts/seedHseqBaseTemplates.js
require('dotenv').config();
const { Company, HseqTemplate } = require('../models');
const { runWithCompany } = require('../utils/tenantContext');
const { assignNewCode } = require('../services/hseqCodingService');

// --- 1. Lista de personal de ingreso (FT-E-07) ---------------------------------------------
// "Se genera automáticamente con el personal asignado al contrato... HSEQ solo lo revisa y lo
// exporta" — sin campos que diligenciar: hseqPdfRenderer.js la reconoce por legacyCode y arma la
// tabla directamente desde Employee/EmployeeAssignment/afiliaciones, no desde HseqRecord.data.
const LISTADO_PERSONAL = {
  legacyCode: 'FT-E-07', name: 'Lista de personal de ingreso', codeTipo: 'ft',
  scope: 'contrato', targetType: 'documento',
  description: 'Listado del personal asignado al contrato (ítem, nombre, cargo, cédula, ARL, EPS, AFP, teléfono de emergencia y parentesco) — se genera automáticamente, sin diligenciamiento manual.',
  fieldsSchema: [], signerRoles: [],
};

// --- 2. Constancia de recepción de inducción (FT-SST-030) -----------------------------------
const INDUCCION = {
  legacyCode: 'FT-SST-030', name: 'Constancia de recepción de inducción', codeTipo: 'ft',
  scope: 'ambos', targetType: 'trabajador',
  description: 'Constancia de que el trabajador recibió la inducción de peligros y riesgos y completó las evaluaciones correspondientes. Puede ser de nivel empresa (inducción general) o de contrato (inducción del sitio).',
  instructionsText: 'Por la presente, el trabajador identificado en este documento da constancia de haber recibido la inducción de peligros y riesgos por parte de la empresa, en cumplimiento de las normativas vigentes de seguridad y salud en el trabajo. Asimismo, declara haber completado y respondido de manera satisfactoria la evaluación correspondiente a cada una de las inducciones indicadas a continuación.',
  footerText: 'Confirmo que he comprendido y recibido toda la información y capacitación necesaria para la ejecución de las actividades. Me comprometo a seguir las directrices establecidas durante la inducción y a utilizar los equipos de protección personal de acuerdo con los procedimientos establecidos por las normativas vigentes de seguridad y salud en el trabajo y la empresa.',
  fieldsSchema: [
    { key: 'fechaInduccion', label: 'Fecha de la inducción', type: 'fecha', required: true },
    { key: 'evaluacionEpp', label: 'Evaluación de inducción: Elementos de Protección Personal', type: 'si_no_na', required: true },
    { key: 'evaluacionElectrico', label: 'Evaluación de inducción: Trabajo eléctrico', type: 'si_no_na', required: true },
    { key: 'evaluacionAlturas', label: 'Evaluación de inducción: Trabajo en alturas', type: 'si_no_na', required: true },
  ],
  signerRoles: [
    { role: 'trabajador', label: 'Trabajador', platformUser: false },
    { role: 'elaboro', label: 'Elaboró', platformUser: true },
    { role: 'reviso', label: 'Revisó', platformUser: true },
    { role: 'aprobo', label: 'Aprobó', platformUser: true },
  ],
};

// --- 3. Inspección de elementos de protección personal (FT-SST-061) -------------------------
const EPP_ELEMENTOS = [
  { key: 'overol', label: 'Overol' }, { key: 'gafas', label: 'Gafas' }, { key: 'guantes', label: 'Guantes' },
  { key: 'tapabocas', label: 'Tapabocas' }, { key: 'botas', label: 'Botas' }, { key: 'casco', label: 'Casco' },
  { key: 'barbuquejo', label: 'Barbuquejo' }, { key: 'proteccionAuditiva', label: 'Protección auditiva' },
];
const INSPECCION_EPP = {
  legacyCode: 'FT-SST-061', name: 'Inspección de elementos de protección personal', codeTipo: 'ft',
  scope: 'contrato', targetType: 'grupal',
  description: 'Matriz trabajador × elemento de protección personal: califica Uso (U) y Condición (C) de cada elemento con B (Bueno), M (Malo), R (Regular) o N/A.',
  instructionsText: 'Califique con B: Bueno, M: Malo, o R: Regular o N/A el Uso (U) dado y la Condición (C) en que se encuentra cada uno de los Elementos de Protección Personal de cada trabajador.',
  fieldsSchema: [
    { key: 'fechaInspeccion', label: 'Fecha de la inspección', type: 'fecha', required: true },
    { key: 'actividad', label: 'Actividad', type: 'texto', required: true },
    {
      key: 'matrizEpp', label: 'Inspección por trabajador', type: 'matriz_trabajador_elemento', required: true,
      columns: EPP_ELEMENTOS, subColumns: ['C', 'U'], hasObservaciones: true, ratingOptions: ['B', 'M', 'R', 'N/A'],
    },
  ],
  signerRoles: [{ role: 'inspector', label: 'Inspector', platformUser: true }],
};

// --- 4. Inspección de equipos para trabajo en alturas (FT-SST-063) --------------------------
// Checklist fijo por componente — ver la hoja "INSPECCIÓN EQUIPO ALTURA" del archivo original:
// cada componente del equipo tiene sus propios subítems, todos calificados B (bueno) o R (rechazo).
function altCheck(group, items) {
  return items.map(([numero, item]) => ({ group, numero, item }));
}
const ALTURAS_CHECKLIST_ROWS = [
  ...altCheck('Arnés — Tejido o correa', [
    ['1.1', 'Fibras externas cortadas, desgastadas, desgarradas'],
    ['1.2', 'Cortes o rotura del tejido o costuras'],
    ['1.3', 'Grietas'],
    ['1.4', 'Estiramiento excesivo'],
    ['1.5', 'Deterioro general'],
    ['1.6', 'Corrosión o desgaste por exposición a ácidos o productos químicos'],
    ['1.7', 'Quemaduras o fibras derretidas'],
    ['1.8', 'Decoloración del material'],
    ['1.9', 'Presencia de moho'],
  ]),
  ...altCheck('Costuras', [
    ['2.1', 'Cortaduras'],
    ['2.2', 'Deshilachamiento'],
    ['2.3', 'Hilos faltantes'],
    ['2.4', 'Quemaduras'],
    ['2.5', 'Exposición a productos químicos'],
  ]),
  ...altCheck('Argollas en "D", anillos, hebillas y remaches', [
    ['3.1', 'Con deformaciones o desgaste excesivo'],
    ['3.2', 'Picaduras, grietas'],
    ['3.3', 'Deterioro general'],
    ['3.4', 'Defecto de funcionamiento'],
    ['3.5', 'Corrosión'],
  ]),
  ...altCheck('Adaptador de anclaje', [
    ['4.1', 'Fibras externas cortadas, desgastadas, desgarradas'],
    ['4.2', 'Cortes o rotura del tejido o costuras'],
    ['4.3', 'Ajuste de los mosquetones en cierres de seguridad'],
    ['4.4', 'Estiramiento excesivo'],
    ['4.5', 'Desgaste excesivo o deformaciones (dobladuras, etc.)'],
    ['4.6', 'Piezas faltantes'],
    ['4.7', 'Quemaduras o fibras derretidas'],
    ['4.8', 'Presencia de moho y/o corrosión en partes metálicas'],
  ]),
  ...altCheck('Eslinga con absorción de impacto', [
    ['5.1', 'Fibras externas cortadas, desgastadas, desgarradas'],
    ['5.2', 'Cortes o rotura del tejido o costuras'],
    ['5.3', 'Ajuste de los mosquetones en cierres de seguridad'],
    ['5.4', 'Estiramiento excesivo'],
    ['5.5', 'Desgaste excesivo o deformaciones (dobladuras, etc.)'],
    ['5.6', 'Piezas faltantes'],
    ['5.7', 'Quemaduras o fibras derretidas'],
    ['5.8', 'Presencia de moho y/o corrosión en partes metálicas'],
  ]),
  ...altCheck('Cinturón de posicionamiento', [
    ['6.1', 'Fibras externas cortadas, desgastadas, desgarradas'],
    ['6.2', 'Cortes o rotura del tejido o costuras'],
    ['6.3', 'Ajuste de los mosquetones en cierres de seguridad'],
    ['6.4', 'Estiramiento excesivo'],
    ['6.5', 'Desgaste excesivo o deformaciones (dobladuras, etc.)'],
    ['6.6', 'Piezas faltantes'],
    ['6.7', 'Quemaduras o fibras derretidas'],
    ['6.8', 'Presencia de moho y/o corrosión en partes metálicas'],
    ['6.9', 'Otros'],
  ]),
  ...altCheck('Mosquetones y manustop', [
    ['7.1', 'Desgaste excesivo o deformaciones (dobladuras, etc.)'],
    ['7.2', 'Ajuste de los mosquetones en cierres de seguridad'],
    ['7.3', 'Grietas o picaduras'],
    ['7.4', 'Resortes (detectar fallas)'],
    ['7.5', 'Freno automático de manustop (hacer prueba)'],
    ['7.6', 'Deterioro general'],
    ['7.7', 'Corrosión'],
    ['7.8', 'Presencia de moho'],
  ]),
  ...altCheck('Casco, gafas, guantes', [
    ['8.1', 'Puntos de apoyo del casco'],
    ['8.2', 'Grietas, picaduras en casco'],
    ['8.3', 'Quemaduras en casco'],
    ['8.4', 'Rayones en visor de gafas'],
    ['8.5', 'Rotos en guantes'],
    ['8.6', 'Otros'],
  ]),
  ...altCheck('Línea de vida', [
    ['9.1', 'Deformaciones (dobladuras, etc.)'],
    ['9.2', 'Picaduras, grietas'],
    ['9.3', 'Presenta desgaste'],
    ['9.4', 'Corrosión u oxidación'],
    ['9.5', 'Fibras externas cortadas, desgastadas, desgarradas'],
    ['9.6', 'Cortes o rotura del tejido o costuras'],
    ['9.7', 'Ajuste de los mosquetones en cierres de seguridad'],
    ['9.8', 'Estiramiento excesivo'],
    ['9.9', 'Deformaciones (dobladuras, etc.)'],
    ['9.10', 'Quemaduras o fibras derretidas'],
    ['9.11', 'Puntos o áreas duras o brillantes (daño por calor o radiación UV)'],
    ['9.12', 'Corrosión en partes metálicas'],
    ['9.13', 'Presencia de moho'],
    ['9.14', 'Presencia de sustancias químicas en partes metálicas y en las reatas'],
    ['9.15', 'Cuenta con la etiqueta de certificación'],
    ['9.16', 'Se protege de las aristas vivas de muros (contacto con bordes contundentes)'],
  ]),
].map((row, i) => ({ key: `item_${i + 1}`, ...row }));

const INSPECCION_ALTURAS = {
  legacyCode: 'FT-SST-063', name: 'Inspección de equipos para trabajo en alturas', codeTipo: 'ft',
  scope: 'contrato', targetType: 'documento',
  description: 'Lista de chequeo por componente del equipo de trabajo en alturas (arnés, costuras, argollas, adaptador de anclaje, eslinga, cinturón de posicionamiento, mosquetones y manustop, casco/gafas/guantes, línea de vida), calificada Bueno/Rechazo.',
  instructionsText: 'Evaluar ausencia de las siguientes condiciones. Marque cada ítem con B si la parte del equipo está en buen estado, o con R para rechazo.',
  fieldsSchema: [
    { key: 'proyecto', label: 'Proyecto u obra', type: 'texto', systemSource: 'project.name' },
    { key: 'objetivoProyecto', label: 'Objetivo del proyecto u obra a realizar', type: 'texto', required: true },
    { key: 'responsableEquipo', label: 'Responsable del equipo', type: 'texto', required: true },
    { key: 'fechaInspeccion', label: 'Fecha de inspección', type: 'fecha', required: true },
    { key: 'checklist', label: 'Condición de los elementos del equipo', type: 'tabla_repetible', required: true, ratingOptions: ['B', 'R'], fixedRows: ALTURAS_CHECKLIST_ROWS },
    { key: 'observaciones', label: 'Observaciones', type: 'texto' },
  ],
  signerRoles: [{ role: 'coordinador', label: 'Coordinador de alturas (Vo.Bo.)', platformUser: true }],
};

// --- 5. Permiso de trabajo en alturas (FT-SST-058) -------------------------------------------
const ALTURAS_SI_NO_NA_IZQUIERDA = [
  'Se realizó el análisis de seguridad en el trabajo (AST)',
  'El personal cumple con los requisitos de aptitud para realizar la tarea',
  'El personal cuenta con el equipo de protección definido para la tarea',
  'El personal cuenta con el equipo definido para acceder al sitio',
  'El equipo para acceder al sitio y el de protección personal fueron inspeccionados',
  'Se verificó que la formación en alturas del personal esté acorde al trabajo a realizar',
  'El sitio donde se ejecutará el trabajo está aislado y señalizado completamente',
  'Se han instalado mamparas o cinta para aislar y señalizar la zona y no permitir el paso',
  'Cuentan con eslinga de seguridad con absorbente de caídas',
  'Cuentan con freno de seguridad, certificado y apropiado para el tipo de línea de vida',
  'Se cuenta con líneas de vida para cada uno de los operadores',
  'Los conectores o mosquetones son de doble seguro',
  'Las cuerdas se encuentran libres de nudos',
  'Todos los trabajadores autorizados conocen las medidas de precaución establecidas en la evaluación de riesgos',
];
const ALTURAS_SI_NO_NA_DERECHA = [
  'Se han consultado otros permisos y se cumple con los requerimientos de éstos',
  'Si va a utilizar sustancias químicas, cuenta con los controles para su manipulación',
  'Se controlaron los riesgos presentes en el sitio de trabajo',
  'Está presente una persona para que active el plan de emergencia en caso de ser necesario',
  'El lugar donde realizará la labor tiene instalada la línea de vida o una estructura donde el trabajador pueda asegurarse',
  'El personal que va a realizar la labor conoce el procedimiento de emergencia y rescate',
  'Los andamios se encuentran completos, en sus partes y accesorios',
  'Están operando los frenos de las ruedas de los andamios',
  'Los canes o plataformas están asegurados y sobresalen mínimo 30 cm del andamio',
  'Se ha dispuesto de los elementos necesarios para izar y descender la herramienta',
  'Los andamios se encuentran asegurados cada tres secciones',
  'Las barandas del andamio cumplen con las especificaciones técnicas',
  'Las escaleras cumplen las especificaciones técnicas',
];
const PERMISO_ALTURAS = {
  legacyCode: 'FT-SST-058', name: 'Permiso de trabajo en alturas', codeTipo: 'ft',
  scope: 'contrato', targetType: 'grupal',
  description: 'Permiso de trabajo en alturas (Resolución 4272 de 2021, artículo 15): datos básicos, trabajadores con su certificado de alturas y seguridad social, descripción del trabajo, medidas de prevención y protección, y lista de verificación.',
  instructionsText: 'Resolución 4272 de 2021, Artículo 15. Permiso de trabajo en alturas. Todos los trabajos en alturas deben obedecer a una acción planificada, organizada y ejecutada por trabajadores autorizados que debe verse reflejada en los controles administrativos como el Permiso de trabajo o sus anexos. Siempre que un trabajador ingrese a una zona de peligro, debe contar con la debida autorización y si requiere exponerse al riesgo de caídas, debe contar con un aval a través de un permiso de trabajo en alturas acompañado de una lista de chequeo.',
  footerText: 'El permiso de trabajo en alturas debe tener en cuenta las medidas para garantizar que se mantenga una distancia segura entre el trabajo y líneas o equipos eléctricos energizados y que se cuente con los elementos de protección necesarios, acordes con el nivel de riesgo (escaleras dieléctricas, parrillas, EPP dieléctrico, arco eléctrico, entre otros). Cuando se designe un ayudante de seguridad como medida de prevención dentro de un trabajo, en el permiso de trabajo se debe evidenciar esta designación.',
  fieldsSchema: [
    { key: 'municipio', label: 'Municipio', type: 'texto' },
    { key: 'lugarTrabajo', label: 'Lugar de trabajo', type: 'texto', systemSource: 'project.name' },
    { key: 'vigenciaPermiso', label: 'Vigencia del permiso', type: 'fecha', required: true },
    { key: 'fechaTrabajo', label: 'Fecha del trabajo', type: 'fecha', required: true },
    { key: 'horaInicio', label: 'Hora de inicio', type: 'hora', required: true },
    { key: 'horaFinalizacion', label: 'Hora de finalización', type: 'hora', required: true },
    // "la tabla de trabajadores con constancia o certificado de alturas y verificación de seguridad
    // social, que se llenan solas desde el sistema" — ver la especificación: estos dos valores por
    // trabajador los resuelve hseqPdfRenderer.js (certificado/seguridad social vigentes), no se
    // piden como campo de captura.
    { key: 'tiposTrabajoAlturas', label: 'Tipos de trabajo en alturas a realizar', type: 'texto', required: true },
    { key: 'herramientas', label: 'Herramientas a utilizar', type: 'texto' },
    { key: 'alturaAproximada', label: 'Altura aproximada (metros)', type: 'numero', required: true },
    { key: 'sistemasAcceso', label: 'Sistemas de acceso a utilizar', type: 'seleccion', options: ['Andamio', 'Escalera', 'Elevador de personal o grúa con canasta'] },
    { key: 'otrosTrabajosAltoRiesgo', label: '¿Se involucran otros Trabajos de Alto Riesgo (TAR)?', type: 'seleccion', options: ['Espacio confinado', 'Trabajo en caliente', 'Energías peligrosas', 'Ninguno'] },
    { key: 'otrosTrabajosCuales', label: 'Otras TAR, ¿cuáles?', type: 'texto' },
    {
      key: 'eppProteccionCaidas', label: 'Elementos de protección personal y sistemas de protección contra caídas', type: 'seleccion',
      options: [
        'Línea de vida vertical', 'Línea de vida horizontal', 'Eslinga de posicionamiento', 'Eslinga',
        'Sistemas de anclaje', 'Casco con barboquejo', 'Arnés de cuerpo entero', 'Señalización del área', 'Guantes', 'Gafas',
      ],
    },
    { key: 'otrosElementos', label: 'Otros elementos de protección personal o sistemas (¿cuáles?)', type: 'texto' },
    { key: 'checklist', label: 'Lista de verificación', type: 'tabla_repetible', ratingOptions: ['Sí', 'No', 'N/A'], fixedRows: [
      ...ALTURAS_SI_NO_NA_IZQUIERDA.map((item, i) => ({ key: `izq_${i + 1}`, columna: 'izquierda', item })),
      ...ALTURAS_SI_NO_NA_DERECHA.map((item, i) => ({ key: `der_${i + 1}`, columna: 'derecha', item })),
    ] },
  ],
  signerRoles: [
    { role: 'supervisor', label: 'Supervisor', platformUser: true },
    { role: 'autorizado', label: 'Persona Autorizada / Coordinador de Alturas', platformUser: true },
    { role: 'coordinador_alturas', label: 'Coordinador de trabajos en alturas (si es diferente)', platformUser: true },
  ],
};

// --- 6. Permiso de trabajo eléctrico (FT-SST-036) ----------------------------------------------
const PERMISO_ELECTRICO = {
  legacyCode: 'FT-SST-036', name: 'Permiso de trabajo eléctrico', codeTipo: 'ft',
  scope: 'contrato', targetType: 'grupal',
  description: 'Permiso de trabajo eléctrico, secciones A a G: generalidades, documentos adjuntos, preparación para el trabajo, riesgos asociados, precauciones adicionales, EPP requeridos y firmas con vigencia desde/hasta.',
  fieldsSchema: [
    { key: 'otContrato', label: 'OT / Contrato', type: 'texto', systemSource: 'project.contractNumber', group: 'A. Generalidades' },
    { key: 'empresaEjecutora', label: 'Empresa ejecutora', type: 'texto', systemSource: 'company.name', group: 'A. Generalidades' },
    { key: 'especialidad', label: 'Especialidad', type: 'texto', required: true, group: 'A. Generalidades' },
    { key: 'lugar', label: 'Lugar', type: 'texto', required: true, group: 'A. Generalidades' },
    { key: 'equipoObjeto', label: 'Equipo objeto del trabajo', type: 'texto', required: true, group: 'A. Generalidades' },
    { key: 'numPersonasEjecutoras', label: 'N.° de personas ejecutoras', type: 'numero', group: 'A. Generalidades' },
    { key: 'actividadRealizar', label: 'Actividad a realizar', type: 'texto', required: true, group: 'A. Generalidades' },
    { key: 'nivelTension', label: 'Nivel de tensión', type: 'seleccion', group: 'A. Generalidades', options: [
      'Baja tensión < 50V DC', 'Baja tensión 120V DC', 'Baja tensión < 50V AC', 'Baja tensión 110V AC', 'Baja tensión 220V AC', 'Baja tensión 480V AC',
      'Media tensión 2.400V AC', 'Media tensión 4.160V AC', 'Media tensión 6.300/6.600V AC', 'Media tensión 13.800V AC', 'Media tensión 34.500V AC',
    ] },
    { key: 'herramientasEquipos', label: 'Herramientas y/o equipos a utilizar', type: 'texto', group: 'A. Generalidades' },
    { key: 'documentosAdjuntos', label: 'Documentos adjuntos', type: 'seleccion', group: 'B. Documentos adjuntos', options: ['Análisis de riesgos', 'Certificado de trabajo en altura', 'Procedimiento de rescate', 'Otro'] },
    { key: 'desenergizado', label: 'El equipo a intervenir requiere estar desenergizado', type: 'si_no_na', group: 'C. Preparación para el trabajo' },
    { key: 'puestaTierra', label: 'Se requiere la instalación de puestas a tierra / aterrizamiento de circuitos', type: 'si_no_na', group: 'C. Preparación para el trabajo' },
    { key: 'detectorProximidad', label: 'Se requiere utilizar el detector de proximidad para verificar ausencia de tensión', type: 'si_no_na', group: 'C. Preparación para el trabajo' },
    { key: 'areaAcordonada', label: 'Se requiere que el área adyacente esté acordonada', type: 'si_no_na', group: 'C. Preparación para el trabajo' },
    { key: 'guardiaElectrico', label: 'Se requiere la presencia del guardia eléctrico', type: 'si_no_na', group: 'C. Preparación para el trabajo' },
    { key: 'informarRiesgos', label: 'Se requiere informar de los riesgos a los ejecutores del trabajo', type: 'si_no_na', group: 'C. Preparación para el trabajo' },
    { key: 'lineasVivas', label: 'Líneas vivas (energizadas)', type: 'si_no_na', group: 'D. Riesgos asociados' },
    { key: 'gasesToxicos', label: 'Gases tóxicos de equipo eléctrico', type: 'si_no_na', group: 'D. Riesgos asociados' },
    { key: 'otrosRiesgos', label: 'Otros riesgos (¿cuáles?)', type: 'texto', group: 'D. Riesgos asociados' },
    { key: 'guardiaOperaciones', label: '¿Se requiere guardia de operaciones?', type: 'si_no_na', group: 'E. Precauciones adicionales' },
    { key: 'guardiaEmergencias', label: '¿Se requiere guardia de control de emergencias?', type: 'si_no_na', group: 'E. Precauciones adicionales' },
    { key: 'guardiaSeguridad', label: '¿Se requiere guardia de seguridad?', type: 'si_no_na', group: 'E. Precauciones adicionales' },
    { key: 'equipoContraincendio', label: '¿Se requiere equipo de contraincendio a la mano?', type: 'si_no_na', group: 'E. Precauciones adicionales' },
    { key: 'otrasPrecauciones', label: 'Otras precauciones (¿cuáles?)', type: 'texto', group: 'E. Precauciones adicionales' },
    { key: 'eppRequeridos', label: 'Equipos y elementos de protección personal requeridos (adicional a los EPP básicos)', type: 'seleccion', group: 'F. EPP requeridos', options: [
      'Respirador vapores orgánicos', 'Respirador vapores ácidos', 'Respirador para polvos o humos', 'Equipo de aire respirable certificado', 'Equipo de rescate',
      'Equipo protección contra caídas', 'Equipo de primeros auxilios', 'Manta dieléctrica', 'Casco dieléctrico', 'Botas dieléctricas',
    ] },
    { key: 'vestidoEspecial', label: 'Vestido especial', type: 'texto', group: 'F. EPP requeridos' },
    { key: 'gafasCaretaEspecial', label: 'Gafas o careta especial', type: 'texto', group: 'F. EPP requeridos' },
    { key: 'guantesDeteccion', label: 'Guantes', type: 'texto', group: 'F. EPP requeridos' },
    { key: 'sensorTension', label: 'Sensor de tensión por proximidad', type: 'texto', group: 'F. EPP requeridos' },
    { key: 'otrosEpp', label: 'Otros', type: 'texto', group: 'F. EPP requeridos' },
    { key: 'observaciones', label: 'Observaciones', type: 'texto' },
    { key: 'vigenciaDesde', label: 'Vigencia desde', type: 'fecha', group: 'G. Firmas', required: true },
    { key: 'vigenciaHasta', label: 'Vigencia hasta', type: 'fecha', group: 'G. Firmas', required: true },
  ],
  signerRoles: [
    { role: 'apoyo_logistico', label: 'Área de apoyo logístico y salud ocupacional', platformUser: true },
    { role: 'autorizador_electrico', label: 'Autorizador especialidad eléctrica', platformUser: true },
  ],
};

// --- 7. Análisis de Trabajo Seguro - ATS ------------------------------------------------------
const ATS = {
  legacyCode: null, name: 'Análisis de Trabajo Seguro - ATS', codeTipo: 'ft',
  scope: 'contrato', targetType: 'grupal',
  description: 'Datos de la tarea, permisos requeridos, EPP y sistemas contra caídas, pasos de la tarea con peligros/consecuencias/controles, y firmas de ejecutores y del emisor.',
  fieldsSchema: [
    { key: 'empresa', label: 'Empresa', type: 'texto', systemSource: 'project.client' },
    { key: 'ciudad', label: 'Ciudad', type: 'texto' },
    { key: 'areaProceso', label: 'Área / proceso', type: 'texto' },
    { key: 'ubicacionTrabajo', label: 'Ubicación donde se realiza el trabajo', type: 'texto' },
    { key: 'fechaTrabajo', label: 'Fecha de realización del trabajo', type: 'fecha', required: true },
    { key: 'lugarTrabajo', label: 'Lugar de trabajo', type: 'texto' },
    { key: 'horaInicio', label: 'Hora de inicio', type: 'hora', required: true },
    { key: 'horaFinalizacion', label: 'Hora de finalización', type: 'hora', required: true },
    { key: 'descripcionTarea', label: 'Descripción de la tarea a realizar', type: 'texto', required: true },
    { key: 'permisosRequeridos', label: 'Para este trabajo se requiere permiso de', type: 'seleccion', options: ['Trabajo en altura', 'Espacio confinado', 'Caliente', 'Energía eléctrica', 'Otro'] },
    { key: 'otroPermisoCual', label: 'Otro permiso, ¿cuál?', type: 'texto' },
    {
      key: 'eppProteccionCaidas', label: 'Elementos de protección personal y sistemas de protección contra caídas a utilizar', type: 'seleccion',
      options: [
        'Casco con barbuquejo', 'Gafas de seguridad', 'Protección auditiva', 'Protección respiratoria', 'Botas de seguridad', 'Guantes',
        'Eslinga con absorbedor de impactos', 'Eslinga de posicionamiento', 'Anclaje portátil (tie off)', 'Línea de vida portátil', 'Pretales', 'Descendedores',
        'Kit de rescate', 'Autorretráctil', 'Andamios', 'Escalera extensible', 'Arnés de cuerpo completo (multipropósito o dieléctrico)', 'Escalera tijera',
      ],
    },
    {
      key: 'pasos', label: 'Pasos de la tarea', type: 'tabla_repetible', required: true,
      columns: [
        { key: 'paso', label: 'Pasos detallados de la tarea' },
        { key: 'peligro', label: 'Peligros existentes y potenciales' },
        { key: 'consecuencia', label: 'Consecuencias' },
        { key: 'control', label: 'Controles requeridos' },
      ],
    },
  ],
  signerRoles: [
    { role: 'ejecutor', label: 'Trabajador ejecutor', platformUser: false },
    { role: 'emisor', label: 'Emisor', platformUser: true },
  ],
};

// --- 8. Autoevaluación del SG-SST en ejecución de contrato (FT-SST-099) -----------------------
const AUTOEVALUACION = {
  legacyCode: 'FT-SST-099', name: 'Autoevaluación de SG-SST en ejecución de contrato', codeTipo: 'ft',
  scope: 'contrato', targetType: 'documento',
  description: 'Autoevaluación del SG-SST al cierre o por periodo del contrato: uso de EPP (anexa inspecciones), atención de requerimientos SST, orden y aseo (con registro fotográfico), y accidentes (con investigación o constancia de que no hubo).',
  fieldsSchema: [
    { key: 'lugarContrato', label: 'Lugar donde tiene lugar el contrato', type: 'texto', systemSource: 'project.name' },
    { key: 'periodoDesde', label: 'Periodo de ejecución del contrato — desde', type: 'fecha', required: true },
    { key: 'periodoHasta', label: 'Periodo de ejecución del contrato — hasta', type: 'fecha', required: true },
    { key: 'responsable', label: 'Responsable', type: 'texto', required: true },
    { key: 'cumplimientoEpp', label: '1. Cumplimiento de uso de EPP (anexa la inspección de EPP del contrato)', type: 'texto', required: true },
    { key: 'atencionRequerimientos', label: '2. Atención y cierre oportuno de requerimientos en SST', type: 'texto', required: true },
    { key: 'ordenAseo', label: '3. Agilidad en las actividades de orden y aseo (registro fotográfico)', type: 'texto', required: true },
    { key: 'fotosOrdenAseo', label: 'Fotos de orden y aseo', type: 'archivo' },
    { key: 'accidentes', label: '4. Accidentes (adjunte la investigación, o constancia de que no se presentaron)', type: 'texto', required: true },
    { key: 'investigacionAccidente', label: 'Documento de investigación del accidente (si aplica)', type: 'archivo' },
  ],
  signerRoles: [{ role: 'responsable', label: 'Responsable HSEQ del contrato', platformUser: true }],
};

const BASE_TEMPLATES = [LISTADO_PERSONAL, INDUCCION, INSPECCION_EPP, INSPECCION_ALTURAS, PERMISO_ALTURAS, PERMISO_ELECTRICO, ATS, AUTOEVALUACION];

async function run() {
  const companies = await Company.findAll();
  let totalCreated = 0;
  let totalSkipped = 0;
  const failures = [];

  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runWithCompany(company.id, async () => {
      for (const tpl of BASE_TEMPLATES) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const existing = await HseqTemplate.findOne({
            where: tpl.legacyCode ? { legacyCode: tpl.legacyCode } : { name: tpl.name },
          });
          if (existing) { totalSkipped += 1; continue; }

          // eslint-disable-next-line no-await-in-loop
          const code = await assignNewCode(tpl.codeTipo);
          // eslint-disable-next-line no-await-in-loop
          await HseqTemplate.create({
            code, codeTipo: tpl.codeTipo, legacyCode: tpl.legacyCode, name: tpl.name,
            description: tpl.description || null, scope: tpl.scope, targetType: tpl.targetType,
            fieldsSchema: tpl.fieldsSchema, signerRoles: tpl.signerRoles,
            instructionsText: tpl.instructionsText || null, footerText: tpl.footerText || null,
            version: 1,
            versionHistory: [{ version: 1, changedAt: new Date().toISOString(), changedBy: null, summary: 'Carga inicial de formato base' }],
          });
          totalCreated += 1;
          console.log(`[${company.companyName}] "${tpl.name}" creada -> ${code}`);
        } catch (err) {
          failures.push({ company: company.companyName, template: tpl.name, error: err.message });
          console.error(`[${company.companyName}] ERROR en "${tpl.name}": ${err.message}`);
        }
      }
    });
  }

  console.log('\n--- Resumen de la siembra de formatos base HSEQ ---');
  console.log(`Plantillas creadas: ${totalCreated}`);
  console.log(`Ya existían (omitidas): ${totalSkipped}`);
  console.log(`Errores: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
