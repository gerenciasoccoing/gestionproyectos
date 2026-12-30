const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/authorize');
const personnelDashboardController = require('../controllers/personnelDashboardController');

router.use(authenticate);
router.get('/', requirePermission('personal', 'view'), personnelDashboardController.getDashboard);

module.exports = router;
