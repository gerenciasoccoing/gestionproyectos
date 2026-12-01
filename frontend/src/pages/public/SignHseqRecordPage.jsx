import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { hseqSignatureApi } from '../../api';
import { Button } from '../../components/ui';
import Logo from '../../components/Logo';
import useSubmitGuard from '../../hooks/useSubmitGuard';

// Página pública (sin login) a la que llega un trabajador o firmante externo para firmar un
// registro HSEQ (ver hseqSignatureService.js) — mismo patrón que SignVoucherPage.jsx/
// SignContractPage.jsx, con un paso adicional antes del canvas: el enlace por sí solo no alcanza,
// también hace falta un código de 6 dígitos que se envía (y se verifica) desde esta misma página.
export default function SignHseqRecordPage() {
  const { token } = useParams();
  const { t } = useTranslation();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState(null);
  const [signerName, setSignerName] = useState('');
  const [hasDrawn, setHasDrawn] = useState(false);
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);

  const load = () => hseqSignatureApi.get(token)
    .then(setInfo)
    .catch((err) => setError(err.response?.data?.message || t('signHseq.notFound')))
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, [token]);

  const showCanvas = info?.status === 'pendiente' && info?.codeVerified;

  // Firma dibujada a mano sobre un <canvas>: mismo mecanismo (sin librería externa) que el resto
  // de las páginas públicas de firma de este proyecto.
  useEffect(() => {
    if (!showCanvas) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111827';

    const pos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const p = e.touches ? e.touches[0] : e;
      return { x: p.clientX - rect.left, y: p.clientY - rect.top };
    };
    const start = (e) => { drawingRef.current = true; const { x, y } = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
    const move = (e) => {
      if (!drawingRef.current) return;
      e.preventDefault();
      const { x, y } = pos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
      setHasDrawn(true);
    };
    const end = () => { drawingRef.current = false; };

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', start, { passive: true });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);
    return () => {
      canvas.removeEventListener('mousedown', start);
      canvas.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', end);
      canvas.removeEventListener('touchstart', start);
      canvas.removeEventListener('touchmove', move);
      canvas.removeEventListener('touchend', end);
    };
  }, [showCanvas]);

  const clearSignature = () => {
    const canvas = canvasRef.current;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const [doSendCode, sendingCode] = useSubmitGuard(async () => {
    setError('');
    try {
      const res = await hseqSignatureApi.sendCode(token);
      if (res.sent) setCodeSentTo(res.maskedEmail || info.maskedEmail);
      else setError(t('signHseq.codeSendFailed'));
    } catch (err) {
      setError(err.response?.data?.message || t('signHseq.codeSendFailed'));
    }
  });

  const [doVerifyCode, verifyingCode] = useSubmitGuard(async () => {
    setError('');
    if (!code.trim()) { setError(t('signHseq.codeRequired')); return; }
    try {
      await hseqSignatureApi.verifyCode(token, code.trim());
      await load();
    } catch (err) {
      setError(err.response?.data?.message || t('signHseq.signFailed'));
    }
  });

  // useSubmitGuard evita el doble clic al firmar (mismo mecanismo que el resto de la app).
  const [submit, submitting] = useSubmitGuard(async () => {
    setError('');
    if (!signerName.trim()) { setError(t('signHseq.nameRequired')); return; }
    if (!hasDrawn) { setError(t('signHseq.signatureRequired')); return; }
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      const res = await hseqSignatureApi.sign(token, { signatureDataUrl: dataUrl, signerName: signerName.trim() });
      setInfo((i) => ({ ...i, status: 'firmado', signedAt: res.signedAt }));
    } catch (err) {
      setError(err.response?.data?.message || t('signHseq.signFailed'));
    }
  });

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50 to-slate-100 p-4">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-6"><Logo size={48} /></div>

        <div className="bg-white shadow-xl shadow-blue-950/5 border border-gray-100 rounded-2xl p-8">
          {loading && <p className="text-center text-sm text-gray-500">{t('common.loading')}</p>}
          {!loading && error && !info && <p className="text-center text-sm text-red-600">{error}</p>}

          {!loading && info && (
            <>
              <h1 className="text-lg font-semibold text-gray-900 mb-1 text-center">{t('signHseq.title', { role: info.roleLabel })}</h1>
              <p className="text-sm text-gray-500 text-center mb-4">
                {info.recordLabel}{info.employeeName ? ` · ${info.employeeName}` : ''}{info.projectName ? ` · ${info.projectName}` : ''}
              </p>

              {info.status === 'firmado' ? (
                <>
                  <p className="text-center text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg py-3 px-4 mb-4">
                    {t('signHseq.alreadySigned', { date: info.signedAt ? new Date(info.signedAt).toLocaleString('es-CO') : '' })}
                  </p>
                  <a href={hseqSignatureApi.documentUrl(token)} target="_blank" rel="noreferrer" className="block text-center text-sm text-blue-600 hover:underline">
                    {t('signHseq.viewDocument')}
                  </a>
                </>
              ) : info.status === 'vencido' ? (
                <p className="text-center text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg py-3 px-4">{t('signHseq.expired')}</p>
              ) : (
                <>
                  <a href={hseqSignatureApi.documentUrl(token)} target="_blank" rel="noreferrer" className="block text-center text-sm text-blue-600 hover:underline mb-4">
                    {t('signHseq.viewDocument')}
                  </a>

                  {!info.codeVerified ? (
                    <>
                      <p className="text-sm text-gray-600 mb-3">{t('signHseq.codeIntro', { email: info.maskedEmail })}</p>
                      {!codeSentTo ? (
                        <Button type="button" className="w-full py-2.5 rounded-lg mb-3" onClick={doSendCode} loading={sendingCode}>
                          {t('signHseq.sendCode')}
                        </Button>
                      ) : (
                        <>
                          <p className="text-xs text-green-700 mb-3">{t('signHseq.codeSent', { email: codeSentTo })}</p>
                          <label className="block text-sm text-gray-600 mb-1">{t('signHseq.codeLabel')}</label>
                          <input
                            className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm mb-3 text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-400"
                            maxLength={6}
                            inputMode="numeric"
                            value={code}
                            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                          />
                          {error && <p className="text-center text-sm text-red-600 mb-3">{error}</p>}
                          <Button type="button" className="w-full py-2.5 rounded-lg mb-2" onClick={doVerifyCode} loading={verifyingCode}>
                            {t('signHseq.verifyCode')}
                          </Button>
                          <button type="button" className="block mx-auto text-xs text-gray-500 hover:underline" onClick={doSendCode} disabled={sendingCode}>
                            {t('signHseq.resendCode')}
                          </button>
                        </>
                      )}
                      {error && !codeSentTo && <p className="text-center text-sm text-red-600 mt-3">{error}</p>}
                    </>
                  ) : (
                    <>
                      <label className="block text-sm text-gray-600 mb-1">{t('signHseq.fullName')}</label>
                      <input
                        className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-blue-400"
                        value={signerName}
                        onChange={(e) => setSignerName(e.target.value)}
                      />
                      <label className="block text-sm text-gray-600 mb-1">{t('signHseq.drawHere')}</label>
                      <canvas
                        ref={canvasRef}
                        width={340}
                        height={140}
                        className="w-full border border-gray-300 rounded bg-gray-50 mb-2"
                        style={{ touchAction: 'none' }}
                      />
                      <button type="button" className="text-xs text-gray-500 hover:underline mb-4" onClick={clearSignature}>
                        {t('signHseq.clear')}
                      </button>
                      {error && <p className="text-center text-sm text-red-600 mb-3">{error}</p>}
                      <Button type="button" className="w-full py-2.5 rounded-lg" onClick={submit} loading={submitting}>
                        {t('signHseq.confirmSign')}
                      </Button>
                      <p className="text-xs text-gray-400 mt-3 text-center">{t('signHseq.legalNote')}</p>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">ERGY-PROJECT</p>
      </div>
    </div>
  );
}
