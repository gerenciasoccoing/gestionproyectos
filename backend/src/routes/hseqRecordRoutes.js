// Montado en /projects/:projectId/hseq/records (mergeParams:true) — ver el comentario de
// hseqRecordController.js: mismo controlador que la ruta global, solo cambia el filtro.
const router = require('express').Router({ mergeParams: true });
const { authenticate } = require('../middleware/auth');
const { requirePermission, requireProjectAccess } = require('../middleware/authorize');
const { preventDuplicateSubmit } = require('../middleware/idempotency');
const hseqRecordController = require('../controllers/hseqRecordController');

router.use(authenticate, requireProjectAccess((r) => r.params.projectId), requirePermission('hseq', 'view'));

router.get('/', hseqRecordController.list);
router.get('/alerts', hseqRecordController.alerts);
router.get('/personnel-roster/pdf', hseqRecordController.personnelRosterPdf);
router.get('/:id', hseqRecordController.get);
router.get('/:id/pdf', hseqRecordController.pdf);
router.post('/', requirePermission('hseq', 'create'), preventDuplicateSubmit, hseqRecordController.create);
router.put('/:id', requirePermission('hseq', 'edit'), hseqRecordController.update);
router.delete('/:id', requirePermission('hseq', 'delete'), hseqRecordController.remove);
router.post('/:id/signers/:signerId/sign', requirePermission('hseq', 'edit'), hseqRecordController.sign);
router.post('/:id/signers/:signerId/request-signature', requirePermission('hseq', 'edit'), preventDuplicateSubmit, hseqRecordController.requestSignature);

module.exports = router;
