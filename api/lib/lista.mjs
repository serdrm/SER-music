// Lista de SER y cliente mínimo de Supabase. Lo usan /api/subscribe y el muro.
// No menciona otros proyectos: el correo habla de SER y de CICLOS.

const FORMSPREE = 'https://formspree.io/f/xykabnza';
const RESPONDER_A = 'unsergioromero@gmail.com';
const EMAIL_RE = /^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/;

export function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extra,
    },
  });
}

export function normalizarEmail(valor) {
  const email = String(valor || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) return '';
  return email;
}

export function credenciales() {
  return {
    url: process.env.SUPABASE_URL || '',
    key: process.env.SUPABASE_SERVICE_KEY || '',
  };
}

export async function supabase(path, { method = 'GET', body, prefer, headers } = {}) {
  const { url, key } = credenciales();
  if (!url || !key) {
    return { ok: false, status: 0, text: 'sin configurar', json: null, headers: new Headers(), configured: false };
  }
  let res;
  try {
    res = await fetch(`${url}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
        ...(headers || {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (_) {
    return { ok: false, status: 0, text: 'sin conexion', json: null, headers: new Headers(), configured: true };
  }
  const text = await res.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch (_) { parsed = null; }
  }
  return { ok: res.ok, status: res.status, text, json: parsed, headers: res.headers, configured: true };
}

export function cuenta(res) {
  const cr = res.headers?.get?.('content-range') || '';
  const m = /\/(\d+)/.exec(cr);
  if (m) return Number(m[1]);
  return Array.isArray(res.json) ? res.json.length : 0;
}

export function tablaAusente(res) {
  const t = (res.text || '').toLowerCase();
  return t.includes('pgrst205') || t.includes('could not find the table') || (t.includes('relation') && t.includes('does not exist'));
}

export function columnaAusente(res) {
  const t = res.text || '';
  return t.includes('PGRST204') || t.includes('consentimiento_en') || t.includes('confirmado_en');
}

export function repetido(res) {
  return res.status === 409 || (res.text || '').includes('23505');
}

// Alta en la lista. `extra` (consentimiento_en, confirmado_en) se intenta guardar
// y, si la columna todavía no existe, se reintenta solo con email y origen.
export async function guardarSuscriptor(email, origen, extra = {}) {
  const completo = { email, origen, ...extra };
  let res = await supabase('suscriptores', {
    method: 'POST',
    body: completo,
    prefer: 'return=minimal',
  });
  if (!res.configured) return { ok: false, motivo: 'sin configurar' };
  if (!res.ok && columnaAusente(res)) {
    console.error('suscriptores sin columnas de consentimiento; alta sin marca de hora');
    res = await supabase('suscriptores', {
      method: 'POST',
      body: { email, origen },
      prefer: 'return=minimal',
    });
  }
  if (res.ok) return { ok: true, nuevo: true };
  if (repetido(res)) {
    if (extra && Object.keys(extra).length) await marcarConsentimiento(email, extra);
    return { ok: true, nuevo: false };
  }
  return { ok: false, motivo: String(res.status || res.text || 'error') };
}

async function marcarConsentimiento(email, extra) {
  const busca = await supabase(
    `suscriptores?select=email&email=ilike.${encodeURIComponent(email)}&limit=1`
  );
  const guardado = Array.isArray(busca.json) && busca.json[0] && busca.json[0].email;
  if (!guardado) return;
  const patch = await supabase(
    `suscriptores?email=eq.${encodeURIComponent(guardado)}`,
    { method: 'PATCH', body: extra, prefer: 'return=minimal' }
  );
  if (!patch.ok && !columnaAusente(patch)) {
    console.error('No se pudo anotar el consentimiento:', patch.status);
  }
}

export async function avisarFormspree(email) {
  try {
    const body = new FormData();
    body.append('email', email);
    await fetch(FORMSPREE, { method: 'POST', body, headers: { Accept: 'application/json' } });
  } catch (_) {
    // El alta ya está en la base si llegamos aquí desde el alta web.
  }
}

function correoBienvenida() {
  const NEGRO = '#0C0C0D';
  const PANEL = '#131113';
  const HUESO = '#F2EFEC';
  const GRIS = '#7A7876';
  const TURQUESA = '#4FA8AB';
  const FONT_DISPLAY = "'Anton',Impact,'Arial Narrow',Arial,sans-serif";
  const FONT_BODY = "'Space Grotesk',Helvetica,Arial,sans-serif";

  const p = (html) =>
    `<p style="margin:0 0 18px;font-size:16px;line-height:1.75;color:${HUESO};font-family:${FONT_BODY}">${html}</p>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>CICLOS — ya estás en la lista de SER</title>
</head>
<body style="margin:0;padding:0;background:${NEGRO}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${NEGRO}">
  <tr>
    <td align="center" style="padding:48px 20px">
      <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;width:100%">
        <tr>
          <td style="background:${PANEL};padding:28px 32px">
            <div style="font-family:${FONT_DISPLAY};font-size:42px;line-height:0.9;color:${TURQUESA}">SER</div>
            <div style="font-family:${FONT_DISPLAY};font-size:42px;line-height:0.9;color:${HUESO}">CICLOS</div>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 32px;font-family:${FONT_BODY}">
            ${p('Ey,')}
            ${p('Dejaste tu correo en ser-music.com. Desde ahora te escribo yo, SER, cuando haya algo nuevo.')}
            ${p('CICLOS es el disco: diez canciones desde Barcelona, en castellano, sobre el amor, la parálisis y el tiempo. Si quieres oírlo, está <a href="https://open.spotify.com/album/5cK8pggREbBChbcaT2VK1F" style="color:${TURQUESA}">aquí</a>.')}
            ${p('Por este correo te aviso de canciones, fechas y lo que se vaya armando. Si quieres escribirme, responde a este mensaje: lo leo.')}
            ${p('Si ya me viste tocar, esto es cómo te enteras de la próxima. Si todavía no, CICLOS es la puerta.')}
            <p style="margin:8px 0 0;font-family:${FONT_DISPLAY};font-size:28px;color:${TURQUESA}">— SER</p>
            <p style="margin:28px 0 0;font-size:12px;line-height:1.6;color:${GRIS};font-family:${FONT_BODY}">Recibes esto porque lo pediste. <a href="https://www.ser-music.com/privacidad" style="color:${GRIS}">Privacidad</a>.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

export function correoConfirmar(enlace) {
  const NEGRO = '#0C0C0D';
  const HUESO = '#F2EFEC';
  const GRIS = '#7A7876';
  const TURQUESA = '#4FA8AB';
  const FONT_DISPLAY = "'Anton',Impact,'Arial Narrow',Arial,sans-serif";
  const FONT_BODY = "'Space Grotesk',Helvetica,Arial,sans-serif";
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8" /><title>Confirma tu dibujo</title></head>
<body style="margin:0;padding:0;background:${NEGRO}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${NEGRO}">
  <tr><td align="center" style="padding:48px 20px">
    <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;width:100%">
      <tr><td style="padding:8px 8px 24px;font-family:${FONT_DISPLAY};font-size:36px;color:${TURQUESA}">SER</td></tr>
      <tr><td style="font-family:${FONT_BODY};font-size:16px;line-height:1.7;color:${HUESO}">
        <p style="margin:0 0 16px">Para fijar tu dibujo en el muro y apuntar este correo a las novedades de SER, confirma con el botón.</p>
        <p style="margin:0 0 24px"><a href="${enlace}" style="display:inline-block;background:${TURQUESA};color:#041014;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px">Confirmar mi dibujo</a></p>
        <p style="margin:0 0 12px;font-size:13px;color:${GRIS}">El enlace caduca en 48 horas. Si no fuiste tú, ignora este mensaje: no se publica nada y este correo no entra en la lista.</p>
        <p style="margin:0;font-size:13px;color:${GRIS};word-break:break-all">${enlace}</p>
        <p style="margin:28px 0 0;font-family:${FONT_DISPLAY};font-size:24px;color:${TURQUESA}">— SER</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

export async function enviarCorreo({ to, subject, html }) {
  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) return { ok: false, motivo: 'sin resend' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'SER <hola@ser-music.com>',
        to: [to],
        reply_to: RESPONDER_A,
        subject,
        html,
      }),
    });
    if (!res.ok) {
      console.error('Resend rejected:', res.status);
      return { ok: false, motivo: String(res.status) };
    }
    return { ok: true };
  } catch (e) {
    console.error('Resend error');
    return { ok: false, motivo: 'sin conexion' };
  }
}

export async function enviarBienvenida(email) {
  return enviarCorreo({
    to: email,
    subject: 'CICLOS — ya estás en la lista de SER',
    html: correoBienvenida(),
  });
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function ipDe(req) {
  const xff = req.headers.get('x-forwarded-for') || '';
  const primero = xff.split(',')[0].trim();
  return primero || req.headers.get('x-real-ip') || '0';
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashIp(ip) {
  const sal = process.env.MURO_IP_SALT || 'ser-muro-v1';
  return sha256(`${sal}|${ip}`);
}

export function tokenNuevo() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function paginaHtml(titulo, cuerpo, status = 200) {
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#020C12;color:#F5E8C8;font-family:Georgia,serif;padding:32px}main{max-width:460px}h1{font-weight:500;font-size:32px;letter-spacing:-0.03em}p{line-height:1.6;color:#d9cbb0}a{color:#00B4D8}</style></head>
<body><main><h1>${titulo}</h1>${cuerpo}</main></body></html>`;
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
