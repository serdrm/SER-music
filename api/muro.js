import {
  correoConfirmar,
  enviarCorreo,
  hashIp,
  ipDe,
  json,
  normalizarEmail,
  sha256,
  supabase,
  tablaAusente,
  tokenNuevo,
} from './lib/lista.mjs';
import { anotarEvento, limpiarMuroViejo, permitir, sanearPublico, validarTrazos } from './lib/muro.mjs';

export const config = { runtime: 'edge' };

function leyoConsentimiento(valor) {
  return valor === true || valor === '1' || valor === 'on' || valor === 'true';
}

async function listarPublicos() {
  const res = await supabase(
    'dibujos?select=id,trazos,creado_en&estado=eq.aprobado&order=creado_en.desc&limit=180'
  );
  if (!res.configured) return json({ dibujos: [], activo: false });
  if (!res.ok) {
    if (tablaAusente(res)) return json({ dibujos: [], activo: false });
    console.error('muro list', res.status);
    return json({ error: 'No se pudo abrir el muro.' }, 502);
  }
  const filas = Array.isArray(res.json) ? res.json.slice().reverse() : [];
  return new Response(JSON.stringify({ dibujos: sanearPublico(filas), activo: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=15',
    },
  });
}

async function fijar(req) {
  let body;
  try {
    const raw = await req.text();
    if (raw.length > 120000) return json({ error: 'El dibujo es demasiado grande.' }, 413);
    body = JSON.parse(raw);
  } catch (_) {
    return json({ error: 'Petición inválida' }, 400);
  }

  const trazos = validarTrazos(body.trazos);
  if (!trazos.ok) return json({ error: trazos.error }, 400);
  const email = normalizarEmail(body.email);
  if (!email) return json({ error: 'Correo no válido' }, 400);
  if (!leyoConsentimiento(body.consentimiento)) {
    return json({ error: 'Falta aceptar el uso del correo.' }, 400);
  }

  const ipHash = await hashIp(ipDe(req));
  const porIp = await permitir('pinIp', `ip:${ipHash}`, { tabla: 'dibujos', filtro: `ip_hash=eq.${ipHash}` });
  if (porIp.motivo === 'migracion') {
    return json({
      error: 'El muro todavía no puede guardar. Falta aplicar la migración en Supabase.',
      codigo: 'migracion',
    }, 503);
  }
  if (porIp.motivo === 'sin configurar') {
    return json({ error: 'El muro no está configurado.' }, 503);
  }
  if (!porIp.ok && !porIp.motivo) {
    return json({ error: 'Demasiadas marcas desde aquí. Prueba más tarde.' }, 429, { 'Retry-After': '3600' });
  }
  if (porIp.motivo) return json({ error: 'No se pudo comprobar el límite. Intenta de nuevo.' }, 502);

  const porCorreo = await permitir('pinEmail', `email:${email}`, {
    tabla: 'dibujos',
    filtro: `email=eq.${encodeURIComponent(email)}`,
  });
  if (!porCorreo.ok && !porCorreo.motivo) {
    return json({ error: 'Ese correo ya fijó varios dibujos hoy. Prueba mañana.' }, 429, { 'Retry-After': '86400' });
  }
  if (porCorreo.motivo === 'migracion') {
    return json({
      error: 'El muro todavía no puede guardar. Falta aplicar la migración en Supabase.',
      codigo: 'migracion',
    }, 503);
  }
  if (porCorreo.motivo) return json({ error: 'No se pudo comprobar el límite. Intenta de nuevo.' }, 502);

  const token = tokenNuevo();
  const tokenHash = await sha256(token);
  const ahora = new Date();
  const expira = new Date(ahora.getTime() + 48 * 60 * 60 * 1000).toISOString();

  const insertado = await supabase('dibujos', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      trazos: trazos.trazos,
      estado: 'pendiente_correo',
      email,
      consentimiento_en: ahora.toISOString(),
      token_hash: tokenHash,
      token_expira: expira,
      ip_hash: ipHash,
    },
  });

  const fila = Array.isArray(insertado.json) ? insertado.json[0] : (insertado.json && insertado.json.id ? insertado.json : null);
  if (!insertado.ok || !fila) {
    if (tablaAusente(insertado)) {
      return json({
        error: 'El muro todavía no puede guardar. Falta aplicar la migración en Supabase.',
        codigo: 'migracion',
      }, 503);
    }
    console.error('muro insert', insertado.status);
    return json({ error: 'No se pudo guardar el dibujo. Intenta de nuevo.' }, 502);
  }

  await anotarEvento('pin', `ip:${ipHash}`);
  await anotarEvento('pin', `email:${email}`);
  if (Math.random() < 0.2) await limpiarMuroViejo();

  const enlace = `${new URL(req.url).origin}/api/muro-confirmar?token=${token}`;
  const correo = await enviarCorreo({
    to: email,
    subject: 'Confirma tu dibujo en el muro de SER',
    html: correoConfirmar(enlace),
  });
  if (!correo.ok) {
    await supabase(`dibujos?id=eq.${fila.id}`, { method: 'DELETE' });
    console.error('muro confirm mail', correo.motivo);
    return json({
      error: 'No se pudo enviar el correo de confirmación. Intenta de nuevo en un momento.',
    }, 502);
  }

  return json({ ok: true, pendiente: 'correo' });
}

export default async function handler(req) {
  if (req.method === 'GET') return listarPublicos();
  if (req.method === 'POST') return fijar(req);
  return json({ error: 'Method not allowed' }, 405);
}
