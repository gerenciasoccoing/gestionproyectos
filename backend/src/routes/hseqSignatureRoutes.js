const router = require('express').Router();
const { preventDuplicateSubmit } = require('../middleware/idempotency');
const publicHseqSignatureController = require('../controllers/publicHseqSignatureController');

// Rutas públicas (sin sesión, sin authenticate) — mismo criterio que voucherSignatureRoutes.js/
// contractSignatureRoutes.js: el token largo y de un solo uso en la URL ES la autenticación acá; el
// código de verificación (sendCode/verifyCode) es el paso adicional de esta fase (ver
// hseqSignatureService.js).
router.get('/:token', publicHseqSignatureController.get);
router.get('/:token/document', publicHseqSignatureController.getDocument);
router.post('/:token/send-code', preventDuplicateSubmit, publicHseqSignatureController.sendCode);
router.post('/:token/verify-code', preventDuplicateSubmit, publicHseqSignatureController.verifyCode);
router.post('/:token/sign', preventDuplicateSubmit, publicHseqSignatureController.sign);

module.exports = router;
