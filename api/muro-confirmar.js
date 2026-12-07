import {
  avisarFormspree,
  enviarBienvenida,
  guardarSuscriptor,
  paginaHtml,
  sha256,
  supabase,
} from './lib/lista.mjs';

export const config = { runtime: 'edge' };

function irAlMuro() {
  return new Response(null, {
    status: 302,
    headers: { Location: '/muro?marca=lista', 'Cache-Control': 'no-store' },
  });
}

export default async function handler(req) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return paginaHtml('No se puede confirmar así', '<p>Abre el enlace del correo.</p>', 405);
  }

  const token = new URL(req.url).searchParams.get('token') || '';
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return paginaHtml('Enlace no válido', '<p>Ese enlace no corresponde a un dibujo. <a href="/muro">Volver al muro</a>.</p>', 400);
  }

  const tokenHash = await sha256(token);
  const busca = await supabase(
    `dibujos?select=id,email,estado,consentimiento_en,token_expira&token_hash=eq.${tokenHash}&limit=1`
  );
  const fila = Array.isArray(busca.json) ? busca.json[0] : null;
  if (!busca.ok || !fila) {
    return paginaHtml(
      'Enlace caducado',
      '<p>Este enlace ya no está activo. Si confirmaste antes, tu dibujo está en revisión. Si no, vuelve al muro y fíjalo otra vez.</p><p><a href="/muro">Volver al muro</a></p>',
      404
    );
  }

  if (fila.estado !== 'pendiente_correo') return irAlMuro();

  if (fila.token_expira && new Date(fila.token_expira).getTime() < Date.now()) {
    return paginaHtml(
      'El enlace caducó',
      '<p>Han pasado más de 48 horas. El dibujo no se publicó. <a href="/muro">Puedes fijarlo de nuevo</a>.</p>',
      410
    );
  }

  const ahora = new Date().toISOString();
  const alta = await guardarSuscriptor(fila.email, 'muro', {
    consentimiento_en: fila.consentimiento_en || ahora,
    confirmado_en: ahora,
  });
  if (!alta.ok) {
    console.error('muro alta', alta.motivo);
    return paginaHtml(
      'No se pudo confirmar',
      '<p>El correo no se guardó. Abre el enlace otra vez en un momento.</p>',
      502
    );
  }

  const actualizado = await supabase(
    `dibujos?id=eq.${fila.id}&estado=eq.pendiente_correo`,
    {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        estado: 'en_cola',
        confirmado_en: ahora,
        token_hash: null,
        token_expira: null,
      },
    }
  );
  if (!actualizado.ok || !Array.isArray(actualizado.json) || !actualizado.json.length) {
    console.error('muro confirmar dibujo', actualizado.status);
    return paginaHtml(
      'No se pudo confirmar',
      '<p>Tu correo quedó apuntado, pero el dibujo no entró en la cola. Abre el enlace otra vez.</p>',
      502
    );
  }

  await avisarFormspree(fila.email);
  if (alta.nuevo) await enviarBienvenida(fila.email);
  return irAlMuro();
}
