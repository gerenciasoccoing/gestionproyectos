// Matriz de requisitos legales: configuración/registro a nivel de EMPRESA (no project-nested),
// mismo criterio que hseqTemplateRoutes.js.
const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/authorize');
const hseqLegalRequirementController = require('../controllers/hseqLegalRequirementController');

router.use(authenticate, requirePermission('hseq', 'view'));

router.get('/', hseqLegalRequirementController.list);
router.get('/:id', hseqLegalRequirementController.get);
router.post('/', requirePermission('hseq', 'create'), hseqLegalRequirementController.create);
router.put('/:id', requirePermission('hseq', 'edit'), hseqLegalRequirementController.update);
router.delete('/:id', requirePermission('hseq', 'delete'), hseqLegalRequirementController.remove);

module.exports = router;
