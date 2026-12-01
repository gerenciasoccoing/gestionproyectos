// Siembra un punto de partida para la matriz de requisitos legales del SG-SST (fase d) — marco
// normativo colombiano de uso general en Seguridad y Salud en el Trabajo, no exhaustivo: cada
// empresa debe revisarlo y completarlo según su propia identificación de peligros y actividad
// económica (ver la matriz en /hseq > Matriz legal, editable igual que cualquier otro requisito).
// Idempotente por (regulation, article): si ya existe, se omite — mismo criterio que
// seedHseqBaseTemplates.js.
//
// Uso: node src/scripts/seedHseqLegalRequirements.js
require('dotenv').config();
const { Company, HseqLegalRequirement, HseqTemplate } = require('../models');
const { runWithCompany } = require('../utils/tenantContext');

const REQUIREMENTS = [
  {
    category: 'Sistema de Gestión SST', regulation: 'Decreto 1072 de 2015 (Libro 2, Parte 2, Título 4, Capítulo 6)', article: 'Todo el capítulo',
    description: 'Implementación y mantenimiento del Sistema de Gestión de la Seguridad y Salud en el Trabajo (SG-SST) con enfoque de mejora continua.',
  },
  {
    category: 'Sistema de Gestión SST', regulation: 'Resolución 0312 de 2019', article: 'Estándares mínimos',
    description: 'Cumplimiento de los estándares mínimos del SG-SST según el número de trabajadores y la clase de riesgo de la empresa.',
  },
  {
    category: 'Sistema de Gestión SST', regulation: 'Ley 1562 de 2012', article: 'Artículo 1',
    description: 'Afiliación y cotización oportuna de todos los trabajadores al Sistema General de Riesgos Laborales.',
  },
  {
    category: 'Inducción y capacitación', regulation: 'Resolución 0312 de 2019', article: 'Numeral de capacitación e inducción',
    description: 'Inducción y reinducción en SST a todo trabajador nuevo, antes de iniciar labores, incluyendo peligros y riesgos de su cargo.',
    legacyCode: 'FT-SST-030',
  },
  {
    category: 'Elementos de Protección Personal', regulation: 'Resolución 2400 de 1979', article: 'Título IV, Capítulo II',
    description: 'Suministro de Elementos de Protección Personal (EPP) acordes al riesgo de cada labor, con reposición e inspección periódica de su estado.',
    legacyCode: 'FT-SST-061',
  },
  {
    category: 'Trabajo en alturas', regulation: 'Resolución 4272 de 2021', article: 'Artículo 15',
    description: 'Permiso de trabajo en alturas para toda labor por encima de 1,50 m, acompañado de su lista de chequeo y personal certificado.',
    legacyCode: 'FT-SST-058',
  },
  {
    category: 'Trabajo en alturas', regulation: 'Resolución 4272 de 2021', article: 'Inspección de equipos',
    description: 'Inspección periódica (preoperacional) de los equipos de protección contra caídas antes de cada uso en trabajo en alturas.',
    legacyCode: 'FT-SST-063',
  },
  {
    category: 'Trabajo eléctrico', regulation: 'RETIE (Resolución 90708 de 2013 y modificaciones)', article: 'Requisitos generales',
    description: 'Permiso de trabajo eléctrico con identificación de riesgos, medidas de bloqueo/etiquetado y EPP dieléctrico para labores con riesgo eléctrico.',
    legacyCode: 'FT-SST-036',
  },
  {
    category: 'Identificación de peligros', regulation: 'Decreto 1072 de 2015', article: 'Artículo 2.2.4.6.15',
    description: 'Identificación de peligros, evaluación y valoración de riesgos (matriz IPEVR) actualizada, y su divulgación a los trabajadores.',
  },
  {
    category: 'Análisis de trabajo seguro', regulation: 'Resolución 2400 de 1979 / guías técnicas colombianas (GTC 45)', article: 'Aplicación general',
    description: 'Análisis de Trabajo Seguro (ATS) previo a tareas no rutinarias o de alto riesgo, con identificación de peligros, consecuencias y controles.',
  },
  {
    category: 'Listado de personal', regulation: 'Decreto 1072 de 2015', article: 'Artículo 2.2.4.6.8 (afiliación y seguridad social)',
    description: 'Verificación de afiliación vigente a EPS, ARL y fondo de pensión de todo el personal asignado a cada contrato/obra.',
    legacyCode: 'FT-E-07',
  },
  {
    category: 'Evaluación del SG-SST', regulation: 'Resolución 0312 de 2019', article: 'Autoevaluación de estándares mínimos',
    description: 'Autoevaluación periódica de los estándares mínimos del SG-SST en la ejecución de cada contrato, con plan de mejora cuando aplique.',
    legacyCode: 'FT-SST-099',
  },
];

async function seedForCompany(company) {
  let created = 0;
  let skipped = 0;
  await runWithCompany(company.id, async () => {
    for (const req of REQUIREMENTS) {
      const exists = await HseqLegalRequirement.findOne({ where: { regulation: req.regulation, article: req.article } });
      if (exists) { skipped += 1; continue; }
      let evidenceTemplateId = null;
      if (req.legacyCode) {
        const tpl = await HseqTemplate.findOne({ where: { legacyCode: req.legacyCode } });
        evidenceTemplateId = tpl ? tpl.id : null;
      }
      await HseqLegalRequirement.create({
        category: req.category, regulation: req.regulation, article: req.article, description: req.description,
        applicability: 'aplica', complianceStatus: 'no_cumple', evidenceTemplateId,
      });
      created += 1;
    }
  });
  console.log(`[${company.companyName}] ${created} requisito(s) creado(s), ${skipped} ya existían.`);
}

async function main() {
  const companies = await Company.findAll();
  for (const company of companies) {
    await seedForCompany(company);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('Error en seedHseqLegalRequirements:', err);
  process.exit(1);
});
