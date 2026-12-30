const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/authorize');
const positionController = require('../controllers/positionController');

router.use(authenticate);

router.get('/', requirePermission('personal', 'view'), positionController.list);
router.post('/', requirePermission('personal', 'edit'), positionController.create);
router.put('/:id', requirePermission('personal', 'edit'), positionController.update);
router.post('/:id/status', requirePermission('personal', 'edit'), positionController.setStatus);

module.exports = router;
