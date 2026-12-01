// Controlador PÚBLICO (sin sesión, ver hseqSignatureRoutes.js): quien firma un registro HSEQ por
// este camino es un trabajador o un firmante externo, sin cuenta en la plataforma — el token largo
// de la URL identifica el enlace, y el código de verificación (ver hseqSignatureService.js)
// confirma que quien lo abre también tiene acceso al correo al que se mandó, mismo criterio que
// publicVoucherSignatureController.js con ese paso adicional.
const asyncHandler = require('../utils/asyncHandler');
const hseqSignatureService = require('../services/hseqSignatureService');
const { generateHseqRecordPdf } = require('../services/pdfService');
const adminModels = require('../models/adminModels');
const path = require('path');
const { UPLOAD_ROOT } = require('../middleware/upload');

// Mismo criterio que voucherSignatureService.js#resolveLetterheadAdmin: quien abre el enlace no
// tiene ninguna empresa de contexto, así que se resuelve a mano con record.companyId/el consorcio
// del proyecto en vez de letterheadService.js#getLetterheadForProject (depende de contexto de RLS).
async function resolveLetterheadAdmin(record, project) {
  if (project?.consortiumId) {
    const consortium = await adminModels.Consortium.findByPk(project.consortiumId, { hooks: false });
    if (consortium) {
      return {
        companyName: consortium.name, nit: consortium.nit, address: consortium.address,
        phone: consortium.phone, managerName: consortium.legalRepName,
        logoPath: consortium.logoPath ? path.join(UPLOAD_ROOT, consortium.logoPath) : null,
      };
    }
  }
  const company = await adminModels.Company.findByPk(record.companyId, { hooks: false });
  if (!company) return null;
  return {
    companyName: company.companyName, nit: company.nit, address: company.address,
    phone: company.phone, managerName: company.managerName,
    logoPath: company.logoPath ? path.join(UPLOAD_ROOT, company.logoPath) : null,
  };
}

const get = asyncHandler(async (req, res) => {
  const { signer, status, record, codeVerified } = await hseqSignatureService.getSigningIngredients(req.params.token);
  const roleLabel = record.HseqTemplate?.signerRoles?.find((r) => r.role === signer.role)?.label || signer.role;
  res.json({
    status,
    codeVerified,
    roleLabel,
    recordLabel: `${record.code} — ${record.HseqTemplate?.name || ''}`.trim(),
    projectName: record.Project?.name || null,
    employeeName: record.Employee?.name || null,
    maskedEmail: signer.email ? signer.email.replace(/^(.{2}).*(@.*)$/, '$1***$2') : null,
    signedAt: signer.signedAt,
  });
});

// Sirve el registro EN VIVO (mismo renderizador que la vista autenticada, ver
// hseqRecordController.js#pdf) con las firmas de los demás roles ya dibujadas, para que quien va a
// firmar vea el documento real, no uno en blanco.
const getDocument = asyncHandler(async (req, res) => {
  const { record } = await hseqSignatureService.getSigningIngredients(req.params.token);
  const company = await resolveLetterheadAdmin(record, record.Project);
  const doc = generateHseqRecordPdf({
    template: record.HseqTemplate, record, company, project: record.Project, employee: record.Employee, signers: record.signers,
  });
  res.setHeader('Content-Type', 'application/pdf');
  doc.pipe(res);
});

const sendCode = asyncHandler(async (req, res) => {
  const result = await hseqSignatureService.sendVerificationCode(req.params.token);
  res.json(result);
});

const verifyCode = asyncHandler(async (req, res) => {
  const result = await hseqSignatureService.verifyCode(req.params.token, req.body.code);
  res.json(result);
});

const sign = asyncHandler(async (req, res) => {
  const { signatureDataUrl, signerName } = req.body;
  const signer = await hseqSignatureService.signExternal({
    rawToken: req.params.token, signatureDataUrl, signerName, ip: req.ip, userAgent: req.headers['user-agent'],
  });
  res.json({ status: 'firmado', signedAt: signer.signedAt });
});

module.exports = { get, getDocument, sendCode, verifyCode, sign };
