// Firma por enlace con código de verificación de un HseqRecordSigner 'trabajador'/'externo' (fase
// (c), ver la especificación) — mismo patrón de token largo y de un solo uso que
// contractSignatureService.js/voucherSignatureService.js, con un paso adicional: el enlace por sí
// solo NO alcanza para firmar, también hace falta un código de 6 dígitos enviado al correo del
// firmante en ese momento (ver sendVerificationCode/verifyCode más abajo).
//
// requestExternalSignature se llama siempre autenticado (desde la pantalla de registros, con la
// empresa ya resuelta por el JWT) — usa la conexión normal, con RLS activo.
// getSignableSigner/sendVerificationCode/verifyCode/signExternal los llama un desconocido sin
// sesión que llega con un token en la URL — se resuelven con la conexión de administración (exenta
// de RLS), mismo criterio que el resto de los flujos de firma pública de este proyecto.
// recomputeStatus (ver más abajo) es compartida por los dos mundos, pero recibe explícitamente qué
// modelo usar en cada caso — nunca asume uno solo, ver su comentario.
const crypto = require('crypto');
const { HseqRecord, HseqRecordSigner, Employee } = require('../models');
const adminModels = require('../models/adminModels');
const ApiError = require('../utils/ApiError');
const { saveGeneratedFile } = require('../middleware/upload');
const { sendHseqSignatureEmail, sendHseqVerificationCodeEmail } = require('./emailService');

const SIGNATURE_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // mismo plazo que el resto de enlaces de firma.
const VERIFICATION_CODE_TTL_MS = 10 * 60 * 1000;
const VERIFICATION_CODE_RESEND_COOLDOWN_MS = 60 * 1000;
const VERIFICATION_CODE_MAX_ATTEMPTS = 5;

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function frontendUrl(urlPath) {
  const base = (process.env.FRONTEND_PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, '');
  return `${base}${urlPath}`;
}

// Recalcula record.status a partir de sus firmantes — compartido con hseqRecordController.js#sign
// (firma en-app de un rol 'plataforma', con contexto de empresa) y con signExternal de acá abajo
// (firma pública por enlace, SIN contexto de empresa). 'completado' solo cuando TODOS los
// firmantes, de cualquier signerType, ya firmaron.
//
// signerModel: cuál modelo usar para el count() — tiene que ser el MISMO que acaba de guardar la
// firma, nunca el otro. Cada petición autenticada corre dentro de una transacción propia (ver
// middleware/auth.js, Capa 2 de aislamiento) que recién hace commit al terminar la petición; si
// este count() usara la conexión de administración (otra sesión de Postgres) para una firma
// recién guardada por la conexión normal, todavía no vería esa fila actualizada (no es visible
// hasta el commit) y el recálculo quedaría con el estado ANTERIOR — bug real, visto en pruebas:
// la firma se guardaba pero el registro se quedaba en 'borrador'. Los caminos públicos (sin
// transacción de empresa) si necesitan la conexión de administración; los autenticados, la normal.
// Cuando signerModel es un modelo de administración (ruta pública, sin companyId en contexto),
// skipHooks:true es obligatorio — si no, el propio hook de aislamiento (ver
// applyTenantScoping.js#requireCompanyId) lanza igual, aunque la conexión en sí no tenga RLS: ese
// hook es de nivel aplicación (Capa 1), no sabe nada de qué conexión usa el modelo.
async function recomputeStatus(record, signerModel = HseqRecordSigner, { skipHooks = false } = {}) {
  const countOptions = { where: { recordId: record.id, status: 'pendiente' } };
  if (skipHooks) countOptions.hooks = false;
  const pending = await signerModel.count(countOptions);
  record.status = pending === 0 ? 'completado' : 'borrador';
  await record.save();
}

function recordLabelFor(record) {
  return `${record.code} — ${record.HseqTemplate?.name || ''}`.trim();
}

// Genera (o regenera) el enlace de firma de un rol 'trabajador'/'externo' y, si hay correo, lo
// envía — mismo respaldo que el resto de los flujos de firma: devuelve siempre signUrl aunque el
// correo falle, para que quien lo pidió pueda copiarlo y mandarlo a mano. email es obligatorio para
// 'externo' (no hay ninguna ficha de la que tomarlo); para 'trabajador' se toma de Employee.email,
// a menos que ya se haya capturado uno distinto antes.
async function requestExternalSignature({ recordId, signerId, email }) {
  const { HseqTemplate } = require('../models');
  const record = await HseqRecord.findByPk(recordId, { include: [HseqTemplate] });
  if (!record) throw new ApiError(404, 'Registro no encontrado');

  const signer = await HseqRecordSigner.findOne({ where: { id: signerId, recordId: record.id } });
  if (!signer) throw new ApiError(404, 'Firmante no encontrado');
  if (signer.status === 'firmado') throw new ApiError(400, 'Este firmante ya firmó.');
  if (signer.signerType === 'plataforma') {
    throw new ApiError(400, 'Este firmante es un usuario de la plataforma: firma dentro de la app, no por enlace.');
  }

  let resolvedEmail = email || signer.email;
  if (signer.signerType === 'trabajador') {
    const employee = await Employee.findByPk(signer.employeeId);
    if (!employee) throw new ApiError(404, 'Trabajador no encontrado.');
    resolvedEmail = employee.email || resolvedEmail;
    if (!resolvedEmail) {
      throw new ApiError(400, 'Este trabajador no tiene un correo registrado. Agrégalo en su ficha antes de enviarlo a firmar.');
    }
  } else if (!resolvedEmail) {
    throw new ApiError(400, 'Indica el correo del firmante externo para poder enviarle el enlace.');
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  signer.email = resolvedEmail;
  signer.signatureTokenHash = hashToken(rawToken);
  signer.signatureTokenExpiresAt = new Date(Date.now() + SIGNATURE_TOKEN_TTL_MS);
  // Un enlace nuevo invalida cualquier código pendiente del anterior.
  signer.verificationCodeHash = null;
  signer.verificationCodeExpiresAt = null;
  signer.verificationCodeAttempts = 0;
  signer.verificationCodeVerifiedAt = null;
  await signer.save();

  const signUrl = frontendUrl(`/sign-hseq/${rawToken}`);
  const roleLabel = record.HseqTemplate?.signerRoles?.find((r) => r.role === signer.role)?.label || signer.role;
  const result = await sendHseqSignatureEmail({ to: resolvedEmail, roleLabel, recordLabel: recordLabelFor(record), signUrl });
  return { signUrl, emailSent: result.ok, emailError: result.ok ? null : result.error };
}

// Estado de un enlace: 'firmado' siempre gana; la expiración solo se mira si todavía no se firmó —
// mismo criterio que contractSignatureService.js/voucherSignatureService.js.
async function getSignableSigner(rawToken) {
  const signer = await adminModels.HseqRecordSigner.findOne({ where: { signatureTokenHash: hashToken(rawToken) }, hooks: false });
  if (!signer) throw new ApiError(404, 'Enlace no válido.');
  if (signer.status === 'firmado') return { signer, status: 'firmado' };
  if (!signer.signatureTokenExpiresAt || signer.signatureTokenExpiresAt < new Date()) return { signer, status: 'vencido' };
  return { signer, status: 'pendiente' };
}

// Reúne lo que necesita la página pública: el estado del enlace, el registro completo (con
// plantilla/trabajador/proyecto/demás firmantes, para poder generar el MISMO PDF en vivo que ve un
// usuario autenticado) y si el código de verificación de ESTE firmante ya está validado.
async function getSigningIngredients(rawToken) {
  const { signer, status } = await getSignableSigner(rawToken);
  const record = await adminModels.HseqRecord.findByPk(signer.recordId, {
    include: [
      { model: adminModels.HseqTemplate },
      { model: adminModels.Employee, attributes: ['id', 'name', 'documentNumber', 'position'] },
      { model: adminModels.Project, attributes: ['id', 'name', 'contractNumber'] },
      { model: adminModels.HseqRecordSigner, as: 'signers' },
    ],
    hooks: false,
  });
  if (!record) throw new ApiError(404, 'Registro no encontrado.');
  const codeVerified = Boolean(
    signer.verificationCodeVerifiedAt
    && signer.signatureTokenExpiresAt
    && signer.signatureTokenExpiresAt > new Date()
  );
  return { signer, status, record, codeVerified };
}

function generateCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

// Envía (o reenvía) el código de 6 dígitos al correo guardado del firmante — limitado a uno cada 60
// segundos para que la página pública no se pueda usar para mandar correos en cadena. Cada envío
// invalida el código anterior y reinicia el contador de intentos.
async function sendVerificationCode(rawToken) {
  const { signer, status } = await getSignableSigner(rawToken);
  if (status === 'firmado') throw new ApiError(400, 'Este registro ya fue firmado.');
  if (status === 'vencido') throw new ApiError(400, 'Este enlace venció. Pide que te envíen uno nuevo.');
  if (!signer.email) throw new ApiError(400, 'Este enlace no tiene un correo asociado.');
  if (signer.verificationCodeLastSentAt && Date.now() - signer.verificationCodeLastSentAt.getTime() < VERIFICATION_CODE_RESEND_COOLDOWN_MS) {
    throw new ApiError(429, 'Espera un momento antes de pedir otro código.');
  }

  const code = generateCode();
  signer.verificationCodeHash = hashToken(code);
  signer.verificationCodeExpiresAt = new Date(Date.now() + VERIFICATION_CODE_TTL_MS);
  signer.verificationCodeAttempts = 0;
  signer.verificationCodeVerifiedAt = null;
  signer.verificationCodeLastSentAt = new Date();
  await signer.save();

  const result = await sendHseqVerificationCodeEmail({ to: signer.email, code });
  // Mascarado (no el correo completo): página pública, no hay por qué exponerlo entero en la
  // respuesta ni en el log de red del navegador.
  const maskedEmail = signer.email.replace(/^(.{2}).*(@.*)$/, '$1***$2');
  return { sent: result.ok, emailError: result.ok ? null : result.error, maskedEmail };
}

async function verifyCode(rawToken, code) {
  const { signer, status } = await getSignableSigner(rawToken);
  if (status === 'firmado') throw new ApiError(400, 'Este registro ya fue firmado.');
  if (status === 'vencido') throw new ApiError(400, 'Este enlace venció. Pide que te envíen uno nuevo.');
  if (!signer.verificationCodeHash || !signer.verificationCodeExpiresAt) {
    throw new ApiError(400, 'Todavía no se ha enviado un código — pídelo primero.');
  }
  if (signer.verificationCodeExpiresAt < new Date()) {
    throw new ApiError(400, 'El código venció. Pide uno nuevo.');
  }
  if (signer.verificationCodeAttempts >= VERIFICATION_CODE_MAX_ATTEMPTS) {
    throw new ApiError(429, 'Demasiados intentos. Pide un código nuevo.');
  }

  const valid = String(code || '').trim() === '' ? false : hashToken(String(code).trim()) === signer.verificationCodeHash;
  if (!valid) {
    signer.verificationCodeAttempts += 1;
    await signer.save();
    throw new ApiError(400, 'Código incorrecto.');
  }

  signer.verificationCodeVerifiedAt = new Date();
  await signer.save();
  return { verified: true };
}

// Firma final: exige el enlace vigente Y el código ya verificado en esta misma vigencia del enlace
// (ver getSigningIngredients#codeVerified) — reusa exactamente el mismo mecanismo de imagen PNG +
// recomputeStatus que hseqRecordController.js#sign (firma en-app), solo cambia de dónde viene la
// autorización para firmar.
async function signExternal({ rawToken, signatureDataUrl, signerName, ip, userAgent }) {
  const { signer, status, codeVerified } = await getSigningIngredients(rawToken);
  if (status === 'firmado') throw new ApiError(400, 'Este firmante ya firmó.');
  if (status === 'vencido') throw new ApiError(400, 'Este enlace venció. Pide que te envíen uno nuevo.');
  if (!codeVerified) throw new ApiError(400, 'Primero debes verificar el código enviado a tu correo.');
  if (!signatureDataUrl || !String(signerName || '').trim()) {
    throw new ApiError(400, 'signatureDataUrl y signerName son obligatorios.');
  }

  const record = await adminModels.HseqRecord.findByPk(signer.recordId, { hooks: false });
  const base64 = signatureDataUrl.split(',')[1] || signatureDataUrl;
  const buffer = Buffer.from(base64, 'base64');
  signer.signatureImagePath = saveGeneratedFile(signer.companyId, 'hseq-signatures', `${signer.recordId}-${signer.role}-${Date.now()}.png`, buffer);
  signer.name = String(signerName).trim();
  signer.status = 'firmado';
  signer.signedAt = new Date();
  signer.signerIp = ip || null;
  signer.signerUserAgent = userAgent ? String(userAgent).slice(0, 255) : null;
  await signer.save();

  // record/signer vienen de la conexión de administración (sin RLS) — recomputeStatus solo hace un
  // count()+save() sobre un registro ya identificado por id, no necesita contexto de empresa.
  await recomputeStatus(record, adminModels.HseqRecordSigner, { skipHooks: true });
  return signer;
}

module.exports = {
  recomputeStatus, requestExternalSignature, getSignableSigner, getSigningIngredients,
  sendVerificationCode, verifyCode, signExternal,
};
