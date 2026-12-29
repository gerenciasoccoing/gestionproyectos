// SOLO LECTURA — no modifica ni borra nada. Lista los APU privados de proyecto (ver APU.projectId,
// creados por el asistente "Cargar con IA (con APU)" de Presupuesto del Proyecto) cuyos componentes
// de mano de obra coinciden con la firma del bug ya corregido (ver projectApuService.js#
// buildComponentRows, antes de este arreglo): TODO componente de categoría "personal" creado por
// ese camino quedaba con yield=1 y prestacionalPercent=0 sin importar lo que trajera el archivo —
// eran los valores fijos que ponía el código, no un resultado de los datos.
//
// LÍMITE IMPORTANTE (que este script no puede resolver): el archivo original (rendimiento, valor
// día y prestaciones por separado) NUNCA se guardó — solo quedó el valor unitario ya mezclado que
// la IA haya extraído, con yield/prestacionalPercent puestos en 1/0 a mano. Por eso este reporte
// NO calcula un "valor corregido": no hay manera de reconstruirlo desde lo que ya está guardado.
// Lo único confiable es volver a leer el archivo original de cada ítem con el asistente ya
// corregido (que sí valida/compara contra el total del archivo) y comparar ahí. Este script solo
// ayuda a encontrar CUÁLES ítems hay que revisar así, y a detectar duplicados/incompletos.
//
// Uso: node src/scripts/auditApuLaborImports.js  [ > auditoria.txt ]
require('dotenv').config();
const { Company, APU, APUComponent, BudgetItem, Project, Budget } = require('../models');
const { runWithCompany } = require('../utils/tenantContext');

// Firma exacta de los valores que el código viejo ponía siempre, sin mirar el archivo.
function looksLikeOldBugSignature(component) {
  const yieldVal = component.yield == null ? null : Number(component.yield);
  const prest = component.prestacionalPercent == null ? null : Number(component.prestacionalPercent);
  return yieldVal === 1 && prest === 0;
}

async function run() {
  const companies = await Company.findAll();
  const report = { suspectItems: [], incompleteComponents: [], duplicateDescriptions: [] };

  for (const company of companies) {
    // eslint-disable-next-line no-await-in-loop
    await runWithCompany(company.id, async () => {
      const apus = await APU.findAll({
        where: { projectId: { [require('sequelize').Op.not]: null } },
        include: [
          { model: APUComponent, as: 'components' },
          { model: Project },
          { model: BudgetItem },
        ],
      });

      for (const apu of apus) {
        const personal = apu.components.filter((c) => c.category === 'personal');
        const suspectComponents = personal.filter(looksLikeOldBugSignature);
        const incomplete = apu.components.filter((c) => c.quantity == null || c.unitValue == null);

        if (suspectComponents.length) {
          report.suspectItems.push({
            company: company.companyName,
            project: apu.Project?.name || '(proyecto no encontrado)',
            apuId: apu.id,
            apuName: apu.name?.slice(0, 120),
            budgetItems: (apu.BudgetItems || []).map((bi) => bi.id),
            currentDirectCost: apu.directCost,
            suspectLaborResources: suspectComponents.map((c) => ({
              id: c.id, description: c.description, quantity: c.quantity, unitValue: c.unitValue,
            })),
          });
        }
        if (incomplete.length) {
          report.incompleteComponents.push({
            company: company.companyName, apuId: apu.id, apuName: apu.name?.slice(0, 120),
            incompleteIds: incomplete.map((c) => c.id),
          });
        }
      }

      // Duplicados: mismo presupuesto + misma descripción de ítem repetida (posible doble carga).
      const budgets = await Budget.findAll({ include: [{ model: BudgetItem, as: 'items' }] });
      for (const budget of budgets) {
        const byDescription = new Map();
        for (const item of budget.items || []) {
          const key = (item.description || '').trim().toLowerCase();
          if (!key) continue;
          if (!byDescription.has(key)) byDescription.set(key, []);
          byDescription.get(key).push(item.id);
        }
        for (const [description, ids] of byDescription.entries()) {
          if (ids.length > 1) {
            report.duplicateDescriptions.push({ company: company.companyName, budgetId: budget.id, description: description.slice(0, 120), budgetItemIds: ids });
          }
        }
      }
    });
  }

  console.log('=== APU privados de proyecto con mano de obra en la firma del bug anterior (yield=1, prestaciones=0 puestos por el código, no por el archivo) ===');
  console.log(`Total: ${report.suspectItems.length}\n`);
  report.suspectItems.forEach((it) => {
    console.log(`- [${it.company}] Proyecto "${it.project}" — APU ${it.apuId} ("${it.apuName}")`);
    console.log(`  BudgetItem(s): ${it.budgetItems.join(', ') || '(ninguno)'}  |  directCost actual del APU: ${it.currentDirectCost}`);
    it.suspectLaborResources.forEach((r) => console.log(`    · recurso "${r.description}" (componente ${r.id}): cantidad=${r.quantity}, valor unitario guardado=${r.unitValue}`));
  });

  console.log('\n=== Componentes incompletos (cantidad o valor unitario nulos) ===');
  console.log(`Total: ${report.incompleteComponents.length}\n`);
  report.incompleteComponents.forEach((it) => {
    console.log(`- [${it.company}] APU ${it.apuId} ("${it.apuName}") — componentes incompletos: ${it.incompleteIds.join(', ')}`);
  });

  console.log('\n=== Posibles ítems duplicados (misma descripción repetida en el mismo presupuesto) ===');
  console.log(`Total: ${report.duplicateDescriptions.length}\n`);
  report.duplicateDescriptions.forEach((it) => {
    console.log(`- [${it.company}] Presupuesto ${it.budgetId} — "${it.description}" aparece en los ítems: ${it.budgetItemIds.join(', ')}`);
  });

  console.log('\nNo se modificó ni se borró nada. Para corregir un ítem de la primera lista: vuelve a cargarlo con "Cargar con IA (con APU)" usando el archivo original — el asistente ya corregido compara el total contra el archivo antes de guardar. Antes de recalcular o eliminar cualquiera de estos registros, se espera tu aprobación explícita.');
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
