// Plantillas HSEQ: configuración a nivel de EMPRESA (no project-nested, a diferencia del resto de
// Personal) — se usan desde las tres vistas (menú principal, cada proyecto, ficha del trabajador)
// para crear registros, pero la plantilla en sí no pertenece a ningún proyecto en particular.
const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/authorize');
const hseqTemplateController = require('../controllers/hseqTemplateController');

router.use(authenticate, requirePermission('hseq', 'view'));

router.get('/', hseqTemplateController.list);
router.get('/code-equivalence', hseqTemplateController.codeEquivalence);
router.get('/:id', hseqTemplateController.get);
router.post('/', requirePermission('hseq', 'edit'), hseqTemplateController.create);
router.put('/:id', requirePermission('hseq', 'edit'), hseqTemplateController.update);
router.delete('/:id', requirePermission('hseq', 'edit'), hseqTemplateController.remove);

module.exports = router;
