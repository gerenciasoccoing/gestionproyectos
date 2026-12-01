// Formatos HSEQ adicionales (fase d) — sin legacyCode: no vienen de un archivo original, son
// formatos propuestos que completan el motor con los dos permisos de trabajo de alto riesgo que
// todavía faltaban (espacios confinados, trabajo en caliente — ya aparecían como OPCIONES dentro
// del ATS y del permiso eléctrico, pero sin su propio formato dedicado), más la investigación de
// incidentes/accidentes (obligación legal del SG-SST que no tenía ningún formato) y la inspección
// periódica de extintores. Mismo motor, mismo criterio de "cero duplicación" que
// seedHseqBaseTemplates.js — reproduce esa misma estructura, nunca una página por formato.
//
// Idempotente por name (sin legacyCode que los identifique) — si ya existe una plantilla con ese
// nombre para la empresa, se omite.
//
// Uso: node src/scripts/seedHseqAdditionalTemplates.js
require('dotenv').config();
const { Company, HseqTemplate } = require('../models');
const { runWithCompany } = require('../utils/tenantContext');
const { assignNewCode } = require('../services/hseqCodingService');

// --- 1. Investigación de incidentes y accidentes de trabajo ------------------------------------
const INVESTIGACION_INCIDENTES = {
  legacyCode: null, name: 'Investigación de incidentes y accidentes de trabajo', codeTipo: 'ft',
  scope: 'ambos', targetType: 'trabajador',
  description: 'Investigación del evento (accidente de trabajo, incidente o casi accidente) que afectó a un trabajador: hechos, causas inmediatas y básicas, clasificación de severidad y medidas correctivas con responsable y fecha compromiso.',
  instructionsText: 'Todo accidente de trabajo, incidente o casi accidente debe investigarse para identificar sus causas y definir acciones que eviten que se repita, como parte del Sistema de Gestión de la Seguridad y Salud en el Trabajo.',
  fieldsSchema: [
    { key: 'lugarEvento', label: 'Proyecto / lugar del evento', type: 'texto', systemSource: 'project.name' },
    { key: 'fechaEvento', label: 'Fecha del evento', type: 'fecha', required: true },
    { key: 'horaEvento', label: 'Hora del evento', type: 'hora', required: true },
    { key: 'tipoEvento', label: 'Tipo de evento', type: 'seleccion', required: true, options: ['Accidente de trabajo', 'Incidente', 'Casi accidente (near miss)', 'Enfermedad laboral'] },
    { key: 'parteCuerpoAfectada', label: 'Parte del cuerpo afectada (si aplica)', type: 'texto' },
    { key: 'diasIncapacidad', label: 'Días de incapacidad (si aplica)', type: 'numero' },
    { key: 'descripcionEvento', label: 'Descripción detallada del evento', type: 'texto', required: true },
    { key: 'testigos', label: 'Testigos del evento', type: 'texto' },
    { key: 'causasInmediatas', label: 'Causas inmediatas (actos y condiciones subestándar)', type: 'texto', required: true },
    { key: 'causasBasicas', label: 'Causas básicas (factores personales y del trabajo)', type: 'texto', required: true },
    {
      key: 'medidasCorrectivas', label: 'Medidas correctivas y preventivas', type: 'tabla_repetible', required: true,
      columns: [
        { key: 'medida', label: 'Medida' },
        { key: 'responsable', label: 'Responsable' },
        { key: 'fechaCompromiso', label: 'Fecha compromiso' },
      ],
    },
    { key: 'evidenciaFotografica', label: 'Evidencia fotográfica', type: 'archivo' },
  ],
  signerRoles: [
    { role: 'trabajador', label: 'Trabajador afectado', platformUser: false },
    { role: 'jefe_inmediato', label: 'Jefe inmediato', platformUser: true },
    { role: 'investigador', label: 'Responsable HSEQ / investigador', platformUser: true },
  ],
};

// --- 2. Permiso de trabajo en espacios confinados -----------------------------------------------
const PERMISO_ESPACIOS_CONFINADOS = {
  legacyCode: null, name: 'Permiso de trabajo en espacios confinados', codeTipo: 'ft',
  scope: 'contrato', targetType: 'grupal',
  description: 'Permiso de ingreso a espacios confinados: datos del espacio, mediciones de la atmósfera interna, equipo de rescate y lista de verificación antes de autorizar el ingreso.',
  instructionsText: 'Todo ingreso a un espacio confinado (tanque, pozo, cárcamo, ducto u otro espacio con ventilación limitada y riesgo de atmósfera peligrosa) debe contar con un permiso de trabajo previo, mediciones de la atmósfera interna y un vigía permanente en el exterior durante toda la labor.',
  fieldsSchema: [
    { key: 'lugarTrabajo', label: 'Proyecto / lugar de trabajo', type: 'texto', systemSource: 'project.name' },
    { key: 'fechaTrabajo', label: 'Fecha del trabajo', type: 'fecha', required: true },
    { key: 'horaInicio', label: 'Hora de inicio', type: 'hora', required: true },
    { key: 'horaFinalizacion', label: 'Hora de finalización', type: 'hora', required: true },
    { key: 'descripcionEspacio', label: 'Descripción del espacio confinado y de la labor a realizar', type: 'texto', required: true },
    { key: 'medicionOxigeno', label: 'Medición de oxígeno (%)', type: 'numero', required: true },
    { key: 'medicionGasesInflamables', label: 'Medición de gases inflamables (%LEL)', type: 'numero', required: true },
    { key: 'medicionGasesToxicos', label: 'Medición de gases tóxicos (ppm)', type: 'numero', required: true },
    { key: 'vigia', label: 'Vigía asignado (nombre)', type: 'texto', required: true },
    { key: 'equipoRescate', label: 'Equipo de rescate disponible', type: 'seleccion', options: ['Trípode y sistema de izaje', 'Arnés de rescate', 'Equipo de respiración autónoma', 'Botiquín', 'Camilla'] },
    {
      key: 'checklist', label: 'Lista de verificación', type: 'tabla_repetible', ratingOptions: ['Sí', 'No', 'N/A'], fixedRows: [
        { key: 'item_1', item: 'El espacio fue aislado y señalizado' },
        { key: 'item_2', item: 'La atmósfera interna fue medida antes del ingreso' },
        { key: 'item_3', item: 'Se cuenta con ventilación mecánica si se requiere' },
        { key: 'item_4', item: 'El personal cuenta con el EPP definido para la tarea' },
        { key: 'item_5', item: 'Hay comunicación permanente entre el vigía y quien ingresa' },
        { key: 'item_6', item: 'El equipo de rescate está disponible junto al espacio' },
        { key: 'item_7', item: 'Se conoce el procedimiento de emergencia y rescate' },
      ],
    },
    { key: 'observaciones', label: 'Observaciones', type: 'texto' },
  ],
  signerRoles: [
    { role: 'ejecutor', label: 'Trabajador ejecutor', platformUser: false },
    { role: 'vigia', label: 'Vigía', platformUser: false },
    { role: 'autorizador', label: 'Autorizador del permiso', platformUser: true },
  ],
};

// --- 3. Permiso de trabajo en caliente -----------------------------------------------------------
const PERMISO_TRABAJO_CALIENTE = {
  legacyCode: null, name: 'Permiso de trabajo en caliente', codeTipo: 'ft',
  scope: 'contrato', targetType: 'grupal',
  description: 'Permiso para labores que generan chispa, llama abierta o calor (soldadura, corte, esmerilado): verificación del área, materiales combustibles retirados, vigía de fuego y lista de verificación.',
  instructionsText: 'Toda labor que genere chispa, llama abierta o calor suficiente para iniciar un incendio (soldadura, corte con oxicorte o esmeril, entre otras) debe contar con un permiso de trabajo en caliente, despeje del área de materiales combustibles y un vigía de fuego durante la labor y al menos 30 minutos después de terminada.',
  fieldsSchema: [
    { key: 'lugarTrabajo', label: 'Proyecto / lugar de trabajo', type: 'texto', systemSource: 'project.name' },
    { key: 'fechaTrabajo', label: 'Fecha del trabajo', type: 'fecha', required: true },
    { key: 'horaInicio', label: 'Hora de inicio', type: 'hora', required: true },
    { key: 'horaFinalizacion', label: 'Hora de finalización', type: 'hora', required: true },
    { key: 'descripcionTrabajo', label: 'Descripción del trabajo en caliente a realizar', type: 'texto', required: true },
    { key: 'tipoTrabajo', label: 'Tipo de trabajo', type: 'seleccion', options: ['Soldadura', 'Corte con oxicorte', 'Esmerilado', 'Uso de llama abierta', 'Otro'] },
    { key: 'vigiaFuego', label: 'Vigía de fuego asignado (nombre)', type: 'texto', required: true },
    {
      key: 'checklist', label: 'Lista de verificación', type: 'tabla_repetible', ratingOptions: ['Sí', 'No', 'N/A'], fixedRows: [
        { key: 'item_1', item: 'Se retiraron los materiales combustibles e inflamables del área (radio mínimo 10 m)' },
        { key: 'item_2', item: 'Se cubrieron o protegieron los materiales combustibles que no se pudieron retirar' },
        { key: 'item_3', item: 'Hay un extintor adecuado disponible junto al área de trabajo' },
        { key: 'item_4', item: 'El personal cuenta con el EPP definido para la tarea (careta, guantes, peto)' },
        { key: 'item_5', item: 'Se verificó que no hay atmósfera explosiva en el área' },
        { key: 'item_6', item: 'El vigía de fuego permanecerá durante la labor y 30 minutos después de terminada' },
      ],
    },
    { key: 'observaciones', label: 'Observaciones', type: 'texto' },
  ],
  signerRoles: [
    { role: 'ejecutor', label: 'Trabajador ejecutor', platformUser: false },
    { role: 'vigia_fuego', label: 'Vigía de fuego', platformUser: false },
    { role: 'autorizador', label: 'Autorizador del permiso', platformUser: true },
  ],
};

// --- 4. Inspección de extintores ------------------------------------------------------------------
const INSPECCION_EXTINTORES = {
  legacyCode: null, name: 'Inspección de extintores', codeTipo: 'ft',
  scope: 'contrato', targetType: 'documento',
  description: 'Inspección periódica de los extintores del contrato/obra: ubicación, tipo, vigencia de la recarga, presión y señalización.',
  instructionsText: 'Revise cada extintor del contrato/obra y califique su estado. Un extintor con la presión fuera de rango, vencido o con acceso obstruido debe reportarse de inmediato para su recarga, reemplazo o reubicación.',
  periodicityDays: 180,
  fieldsSchema: [
    { key: 'fechaInspeccion', label: 'Fecha de la inspección', type: 'fecha', required: true },
    { key: 'responsable', label: 'Responsable de la inspección', type: 'texto', required: true },
    {
      key: 'extintores', label: 'Extintores inspeccionados', type: 'tabla_repetible', required: true,
      columns: [
        { key: 'ubicacion', label: 'Ubicación' },
        { key: 'tipo', label: 'Tipo (PQS/CO2/Agua)' },
        { key: 'capacidad', label: 'Capacidad' },
        { key: 'vencimientoRecarga', label: 'Vencimiento de la recarga' },
        { key: 'presion', label: 'Presión (B/R)' },
        { key: 'senalizacionAcceso', label: 'Señalización y acceso (B/R)' },
        { key: 'observaciones', label: 'Observaciones' },
      ],
    },
  ],
  signerRoles: [{ role: 'inspector', label: 'Inspector', platformUser: true }],
};

const ADDITIONAL_TEMPLATES = [INVESTIGACION_INCIDENTES, PERMISO_ESPACIOS_CONFINADOS, PERMISO_TRABAJO_CALIENTE, INSPECCION_EXTINTORES];

async function run() {
  const companies = await Company.findAll();
  let totalCreated = 0;
  let totalSkipped = 0;
  const failures = [];

  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runWithCompany(company.id, async () => {
      for (const tpl of ADDITIONAL_TEMPLATES) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const existing = await HseqTemplate.findOne({ where: { name: tpl.name } });
          if (existing) { totalSkipped += 1; continue; }

          // eslint-disable-next-line no-await-in-loop
          const code = await assignNewCode(tpl.codeTipo);
          // eslint-disable-next-line no-await-in-loop
          await HseqTemplate.create({
            code, codeTipo: tpl.codeTipo, legacyCode: tpl.legacyCode, name: tpl.name,
            description: tpl.description || null, scope: tpl.scope, targetType: tpl.targetType,
            fieldsSchema: tpl.fieldsSchema, signerRoles: tpl.signerRoles,
            instructionsText: tpl.instructionsText || null, footerText: tpl.footerText || null,
            periodicityDays: tpl.periodicityDays || null,
            version: 1,
            versionHistory: [{ version: 1, changedAt: new Date().toISOString(), changedBy: null, summary: 'Carga inicial de formato adicional' }],
          });
          totalCreated += 1;
          console.log(`[${company.companyName}] "${tpl.name}" creada -> ${code}`);
        } catch (err) {
          failures.push(`[${company.companyName}] "${tpl.name}": ${err.message}`);
          console.error(`[${company.companyName}] ERROR en "${tpl.name}": ${err.message}`);
        }
      }
    });
  }

  console.log('\n--- Resumen de la siembra de formatos adicionales HSEQ ---');
  console.log(`Plantillas creadas: ${totalCreated}`);
  console.log(`Ya existían (omitidas): ${totalSkipped}`);
  console.log(`Errores: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}

run().catch((err) => {
  console.error('Error fatal en seedHseqAdditionalTemplates:', err);
  process.exit(1);
});
