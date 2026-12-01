// Montado en /hseq/records (sin :projectId) — menú principal (HSEQ general, nivel empresa) y la
// pestaña HSEQ de la ficha del trabajador (?employeeId=...). Mismo controlador que la ruta anidada
// en proyecto, ver hseqRecordController.js.
const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/authorize');
const { preventDuplicateSubmit } = require('../middleware/idempotency');
const hseqRecordController = require('../controllers/hseqRecordController');

router.use(authenticate, requirePermission('hseq', 'view'));

router.get('/', hseqRecordController.list);
router.get('/alerts', hseqRecordController.alerts);
router.get('/signable-users', hseqRecordController.listUsersBrief);
router.get('/:id', hseqRecordController.get);
router.get('/:id/pdf', hseqRecordController.pdf);
router.post('/', requirePermission('hseq', 'create'), preventDuplicateSubmit, hseqRecordController.create);
router.put('/:id', requirePermission('hseq', 'edit'), hseqRecordController.update);
router.delete('/:id', requirePermission('hseq', 'delete'), hseqRecordController.remove);
router.post('/:id/signers/:signerId/sign', requirePermission('hseq', 'edit'), hseqRecordController.sign);
router.post('/:id/signers/:signerId/request-signature', requirePermission('hseq', 'edit'), preventDuplicateSubmit, hseqRecordController.requestSignature);

module.exports = router;
