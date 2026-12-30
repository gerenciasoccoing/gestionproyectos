// Auditoría genérica de cambios (ver models/AuditLog.js) — registra automáticamente, vía hook
// afterUpdate, quién cambió cuáles campos "sensibles" de un modelo y de qué valor a cuál, sin que
// cada controlador tenga que acordarse de hacerlo a mano. Se activa por modelo llamando
// registerAuditHooks una sola vez (ver defineModels.js), listando los campos a vigilar — no se
// audita el modelo entero por defecto (sería ruido: ni todo campo es sensible ni todo cambio
// amerita quedar registrado, ver la Fase 0: "salarios, salud, disciplina y acoso con acceso
// restringido").
function registerAuditHooks(model, fields) {
  model.addHook('afterUpdate', async (instance, options) => {
    // AuditLog mismo (y cualquier otro modelo sin companyId) no debe auditarse — no aplica acá
    // porque este hook solo se registra sobre modelos ya tenant-scoped, pero se deja explícito.
    if (!instance.companyId) return;

    const { getCurrentUserId } = require('../utils/tenantContext');
    const { AuditLog } = require('../models');

    const changed = fields.filter((f) => instance.changed(f));
    if (changed.length === 0) return;

    const userId = getCurrentUserId();
    await Promise.all(changed.map((field) => AuditLog.create({
      companyId: instance.companyId,
      modelName: model.name,
      recordId: instance.id,
      field,
      oldValue: stringifyAuditValue(instance.previous(field)),
      newValue: stringifyAuditValue(instance.get(field)),
      userId,
    }, { transaction: options.transaction })));
  });
}

function stringifyAuditValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

module.exports = { registerAuditHooks };
