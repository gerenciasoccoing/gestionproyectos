// Catálogo de módulos y acciones disponibles para el RBAC.
// Se usa tanto para sembrar la tabla Permission como para validar en el middleware de autorización.

const MODULES = [
  'admin',
  'proyectos',
  'contractual',
  'ejecucion',
  'ordenes_compra',
  'estudio_mercado',
  'personal',
  'gastos',
  'informes',
  'cotizaciones',
  'terceros',
  'inventario',
  // Inventario de Materiales (bodegas/lotes/traslados/salidas/devoluciones) — módulo aparte de
  // 'inventario' (que sigue siendo solo Equipos y Herramientas, sin cambios). 'bodegas' administra
  // el catálogo de bodegas; 'traslados_material' cubre registrar Y confirmar/rechazar un traslado
  // (create=registrar, edit=confirmar/rechazar — mismo criterio que 'ordenes_compra', una sola
  // acción 'edit' para "modificar el estado"); 'salidas_material'/'devoluciones_material' solo
  // necesitan view/create en la práctica pero se dan los 4 verbos estándar por consistencia con el
  // resto de MODULES (ver ACTIONS más abajo).
  'inventario_materiales',
  'bodegas',
  'traslados_material',
  'salidas_material',
  'devoluciones_material',
  'cajas',
  'entrega_final',
  // Gasto Administrativo General (crear/editar gastos sin proyecto y ver su reporte) — módulo
  // aparte de 'gastos' porque el cliente pidió que sea configurable con roles propios, distintos de
  // quién puede registrar gastos de proyecto. Al estar en MODULES, admin y gerente_proyecto lo
  // reciben automáticamente (ver DEFAULT_ROLE_PERMISSIONS.admin/gerente_proyecto abajo) — el resto
  // de roles NO lo tiene por defecto (ninguno lo lista a mano más abajo), cumpliendo exactamente
  // "por defecto: Administrador y Gerente" sin impedir que se le dé a otro rol después desde
  // Administración > Roles.
  'gastos_admin',
  // HSEQ (SG-SST): plantillas + registros, ver hseqTemplateController.js/hseqRecordController.js.
  // Un solo módulo para las dos cosas (cero duplicación: misma implementación desde el menú
  // principal, el proyecto y la ficha del trabajador) — crear/editar una PLANTILLA (el código, los
  // campos) queda restringido a Administrador dentro del controlador mismo, no por un módulo
  // separado, igual criterio que Administración > Roles ya restringe por req.user.isAdmin.
  'hseq',
  // Visibilidad de campos sensibles de Personal (salario, afiliaciones de salud/pensión/ARL,
  // cuenta bancaria, disciplina, acoso) — módulo aparte de 'personal' con el mismo criterio que
  // 'gastos_admin': por defecto solo Administrador y Gerente de Proyecto lo reciben (ver
  // DEFAULT_ROLE_PERMISSIONS abajo, que les da TODOS los módulos); cualquier otro rol que necesite
  // ver estos campos se le asigna desde Administración > Roles, sin tocar código. Solo importa la
  // acción 'view' en la práctica (ver employeeController.js#maskSensitiveFields), pero se dan los 4
  // verbos estándar por consistencia con el resto de MODULES.
  'personal_sensible',
];

const ACTIONS = ['view', 'create', 'edit', 'delete'];

// Matriz de permisos por defecto para los roles iniciales del sistema.
// admin: acceso total. Los demás roles se pueden ajustar luego desde el módulo de administración.
const DEFAULT_ROLE_PERMISSIONS = {
  admin: MODULES.flatMap((m) => ACTIONS.map((a) => `${m}:${a}`)),
  gerente_proyecto: MODULES.flatMap((m) => ACTIONS.map((a) => `${m}:${a}`)).filter(
    (p) => !p.startsWith('admin:')
  ),
  residente_obra: [
    'proyectos:view',
    'contractual:view',
    'ejecucion:view',
    'ejecucion:create',
    'ejecucion:edit',
    'ordenes_compra:view',
    'ordenes_compra:create',
    'ordenes_compra:edit',
    'personal:view',
    'gastos:view',
    'gastos:create',
    'informes:view',
    'terceros:view',
    'inventario:view',
    'inventario:create',
    'inventario:edit',
    'inventario_materiales:view',
    'bodegas:view',
    'traslados_material:view',
    'traslados_material:create',
    'traslados_material:edit',
    'salidas_material:view',
    'salidas_material:create',
    'devoluciones_material:view',
    'devoluciones_material:create',
    'cajas:view',
    'entrega_final:view',
    'entrega_final:create',
  ],
  financiero: [
    'proyectos:view',
    'contractual:view',
    'ejecucion:view',
    'ordenes_compra:view',
    'personal:view',
    'personal:create',
    'personal:edit',
    'gastos:view',
    'gastos:create',
    'gastos:edit',
    'informes:view',
    'cotizaciones:view',
    'terceros:view',
    'cajas:view',
    'cajas:create',
    'cajas:edit',
    'inventario_materiales:view',
    'bodegas:view',
    'entrega_final:view',
    'entrega_final:create',
    'entrega_final:edit',
  ],
  comercial: [
    'proyectos:view',
    'cotizaciones:view',
    'cotizaciones:create',
    'cotizaciones:edit',
    'informes:view',
    'terceros:view',
    'terceros:create',
    'terceros:edit',
  ],
  // Rol nuevo pedido en la especificación ("un nuevo rol 'hseq'") — visibilidad por proyecto igual
  // que el resto (ver req.user.projectIds), sin 'hseq:delete' por defecto (mismo criterio
  // conservador que el resto de roles no-admin: borrar queda para Administrador/Gerente, que ya lo
  // reciben vía el flatMap de arriba).
  hseq: [
    'proyectos:view',
    'personal:view',
    'hseq:view',
    'hseq:create',
    'hseq:edit',
  ],
};

module.exports = { MODULES, ACTIONS, DEFAULT_ROLE_PERMISSIONS };
