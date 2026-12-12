import {
  avisarFormspree,
  enviarBienvenida,
  guardarSuscriptor,
  json,
  normalizarEmail,
} from './lib/lista.mjs';

export const config = { runtime: 'edge' };

function leyoConsentimiento(valor) {
  return valor === true || valor === '1' || valor === 'on' || valor === 'true';
}

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let email = '';
  let consentimiento = false;
  try {
    const ct = req.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const body = await req.json();
      email = body.email || '';
      consentimiento = leyoConsentimiento(body.consentimiento);
    } else {
      const form = await req.formData();
      email = form.get('email') || '';
      consentimiento = leyoConsentimiento(form.get('consentimiento'));
    }
  } catch (_) {
    return json({ error: 'Petición inválida' }, 400);
  }

  email = normalizarEmail(email);
  if (!email) return json({ error: 'Correo no válido' }, 400);
  if (!consentimiento) {
    return json({ error: 'Falta aceptar el uso del correo.' }, 400);
  }

  const guardado = await guardarSuscriptor(email, 'web', {
    consentimiento_en: new Date().toISOString(),
  });
  await avisarFormspree(email);

  if (!guardado.ok) {
    console.error('Subscribe save failed:', guardado.motivo);
    return json({ error: 'No se pudo guardar tu correo. Intenta de nuevo.' }, 502);
  }

  const esNuevo = guardado.nuevo === true;
  if (esNuevo) await enviarBienvenida(email);

  return json({ ok: true, guardado: true, nuevo: esNuevo });
}
