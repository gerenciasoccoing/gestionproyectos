// Reporte consolidado HSEQ: a nivel de empresa únicamente (ver hseqReportService.js).
const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/authorize');
const hseqReportController = require('../controllers/hseqReportController');

router.use(authenticate, requirePermission('hseq', 'view'));

router.get('/summary', hseqReportController.summary);

module.exports = router;
