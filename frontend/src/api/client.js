import axios from 'axios';

const client = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => res,
  (err) => {
    // Solo trata el 401 como "sesión vencida" si la petición llevaba un token de sesión: un 401
    // en una petición pública (ej. clave de operador equivocada en /register-company, o un enlace
    // de confirmación por WhatsApp vencido) no es una sesión que expiró, es un error normal que la
    // propia página debe mostrar — redirigir a /login en ese caso le ocultaba el mensaje al usuario.
    const hadSessionToken = Boolean(err.config?.headers?.Authorization);
    if (err.response?.status === 401 && hadSessionToken) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (!window.location.pathname.includes('/login')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

export default client;

// Instancia aparte para el panel de super-admin (ver PlatformAdminLoginPage/DashboardPage): usa su
// propia clave de localStorage ('platformAdminToken', nunca 'token') y su propio manejo de 401, así
// que iniciar sesión como operador nunca pisa ni se confunde con una sesión de usuario de empresa
// abierta en la misma pestaña.
export const platformAdminClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
});

platformAdminClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('platformAdminToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

platformAdminClient.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && err.config?.url !== '/platform-admin/login') {
      localStorage.removeItem('platformAdminToken');
      if (!window.location.pathname.includes('/platform-admin/login')) {
        window.location.href = '/platform-admin/login';
      }
    }
    return Promise.reject(err);
  }
);

// URL para incrustar directamente en <img>/<a> (incluye el token por query string, ver backend/src/middleware/auth.js).
export function fileUrl(relativePath) {
  if (!relativePath) return null;
  const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/api$/, '');
  const token = localStorage.getItem('token');
  return `${base}/api/files/${relativePath}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
}

// URL del PDF de una orden de compra (endpoint global /purchase-orders/:id/pdf, funciona tenga o
// no proyecto asignado la orden — ver backend/purchaseOrderController.js#exportPdf). lang sigue el
// idioma activo de la interfaz para que el PDF salga en el mismo idioma.
export function purchaseOrderPdfUrl(id, lang) {
  if (!id) return null;
  const base = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
  const token = localStorage.getItem('token');
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  if (lang) params.set('lang', lang);
  return `${base}/purchase-orders/${id}/pdf?${params.toString()}`;
}

// URL para abrir en una pestaña nueva el PDF en vivo de un registro HSEQ o de la lista de personal
// de ingreso (mismo criterio que purchaseOrderPdfUrl: el token va en query string porque un <a>/
// window.open no puede mandar el header Authorization).
export function hseqPdfUrl(path) {
  const base = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
  const token = localStorage.getItem('token');
  return `${base}${path}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
}

// Descarga un archivo protegido (requiere token) e inicia la descarga en el navegador.
export async function downloadProtectedFile(relativePath, filename) {
  const res = await client.get(`/files/${relativePath}`, { responseType: 'blob' });
  const url = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || relativePath.split('/').pop();
  a.click();
  window.URL.revokeObjectURL(url);
}

// Para exportaciones que necesitan enviar datos en el body (AIU, nombres de firma): hace el POST
// con responseType blob e inicia la descarga con el nombre de archivo indicado por el backend.
export async function postAndDownload(path, data, fallbackFilename) {
  const res = await client.post(path, data, { responseType: 'blob' });
  const disposition = res.headers['content-disposition'] || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : fallbackFilename;
  const url = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

// Igual que postAndDownload, pero por GET con query params (filtros de fecha/tipo de retención de
// Pagos al Proyecto) en vez de un body — evita exponer el token en la URL como haría un <a href>
// directo, y dispara el diálogo de guardado con el nombre real que manda el backend.
export async function getAndDownload(path, params, fallbackFilename) {
  const res = await client.get(path, { params, responseType: 'blob' });
  const disposition = res.headers['content-disposition'] || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : fallbackFilename;
  const url = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
