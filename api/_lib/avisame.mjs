// Alta de /avisame. La clave de servicio no sale de este módulo:
// el HTML solo habla con /api/avisame.

import { bloquearSiSpam, honeypotRelleno, registrarIntentoSpam } from './spam.mjs';

export const MENSAJE_NUEVO =
  'Listo. Ya eres de SOMOS. Te escribo cuando salga algo nuevo, o si toco por tu ciudad.';
export const MENSAJE_YA =
  'Ya estabas en SOMOS. Cuando haya algo, te escribo igual.';

const ORIGENES = new Set(['avisame', 'ciclos', 'somos']);
const EMAIL = /^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/;
const MAX_CUERPO = 8000;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function texto(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function claveServicio(env) {
  return String(env.SUPABASE_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

// Devuelve la fila lista para insertar, o un error de validación.
// Un honeypot con texto se trata como éxito vacío: el bot no aprende nada.
export function prepararAlta(raw) {
  const entrada = raw && typeof raw === 'object' ? raw : {};
  if (honeypotRelleno(entrada)) return { honeypot: true };

  const email = texto(entrada.email).toLowerCase();
  if (!email) return { error: 'Falta el correo.', status: 400 };
  if (!EMAIL.test(email) || email.length > 254 || /[<>]/.test(email)) {
    return { error: 'Correo no válido', status: 400 };
  }

  const ciudadLimpia = texto(entrada.ciudad)
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (ciudadLimpia.length > 80) {
    return { error: 'La ciudad es demasiado larga.', status: 400 };
  }

  const pedido = texto(entrada.origen).toLowerCase();
  return {
    fila: {
      email,
      ciudad: ciudadLimpia || null,
      origen: ORIGENES.has(pedido) ? pedido : 'somos',
    },
  };
}

export async function guardarSuscriptor(fila, { url, key, fetchImpl }) {
  if (!url || !key) {
    return {
      ok: false,
      status: 500,
      error: 'No se pudo guardar tu correo. Intenta de nuevo.',
    };
  }

  let res;
  try {
    res = await fetchImpl(`${String(url).replace(/\/$/, '')}/rest/v1/suscriptores`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(fila),
    });
  } catch (_) {
    return {
      ok: false,
      status: 502,
      error: 'No se pudo guardar tu correo. Intenta de nuevo.',
    };
  }

  if (res.ok) return { ok: true, nuevo: true, mensaje: MENSAJE_NUEVO };

  const detalle = await res.text();
  if (res.status === 409 || detalle.includes('23505')) {
    return { ok: true, nuevo: false, mensaje: MENSAJE_YA };
  }

  return {
    ok: false,
    status: 502,
    error: 'No se pudo guardar tu correo. Intenta de nuevo.',
  };
}

async function leerCuerpo(req) {
  const tipo = req.headers.get('content-type') || '';
  if (tipo.includes('application/json')) {
    const text = await req.text();
    if (text.length > MAX_CUERPO) return { error: 'Petición inválida', status: 400 };
    try {
      const raw = JSON.parse(text);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { error: 'Petición inválida', status: 400 };
      }
      return { raw };
    } catch (_) {
      return { error: 'Petición inválida', status: 400 };
    }
  }

  try {
    const form = await req.formData();
    return {
      raw: {
        email: form.get('email'),
        ciudad: form.get('ciudad'),
        origen: form.get('origen'),
        website: form.get('website'),
        company: form.get('company'),
      },
    };
  } catch (_) {
    return { error: 'Petición inválida', status: 400 };
  }
}

export async function manejarAvisame(req, deps = {}) {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const leido = await leerCuerpo(req);
  if (leido.error) return json({ error: leido.error }, leido.status);

  const alta = prepararAlta(leido.raw);
  if (alta.error) return json({ error: alta.error }, alta.status);

  const env = deps.env || process.env;
  const spamDeps = {
    url: String(env.SUPABASE_URL || '').trim(),
    key: claveServicio(env),
    fetchImpl: deps.fetchImpl || fetch,
  };

  if (alta.honeypot) {
    const email = texto(leido.raw && leido.raw.email).toLowerCase();
    if (EMAIL.test(email) && email.length <= 254) {
      await registrarIntentoSpam(
        {
          email,
          motivo: 'honeypot',
          origen: texto(leido.raw && leido.raw.origen) || 'somos',
          ciudad: texto(leido.raw && leido.raw.ciudad) || null,
        },
        spamDeps
      );
    }
    return json({ ok: true, nuevo: true, mensaje: MENSAJE_NUEVO });
  }

  const spam = await bloquearSiSpam(alta.fila.email, alta.fila, spamDeps);
  if (spam.bloqueado) return json({ ok: true, nuevo: true, mensaje: MENSAJE_NUEVO });

  const guardado = await guardarSuscriptor(alta.fila, spamDeps);

  if (!guardado.ok) return json({ error: guardado.error }, guardado.status);
  return json({ ok: true, nuevo: guardado.nuevo, mensaje: guardado.mensaje });
}
