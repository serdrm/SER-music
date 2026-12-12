import { credenciales, json, safeEqual, supabase, tablaAusente } from './lib/lista.mjs';
import { validarTrazos } from './lib/muro.mjs';

export const config = { runtime: 'edge' };

function autorizado(req) {
  const password = process.env.PANEL_PASSWORD;
  const { url, key } = credenciales();
  const faltan = [];
  if (!password) faltan.push('PANEL_PASSWORD');
  if (!url) faltan.push('SUPABASE_URL');
  if (!key) faltan.push('SUPABASE_SERVICE_KEY');
  if (faltan.length) return { ok: false, res: json({ error: `Faltan variables en Vercel: ${faltan.join(', ')}.`, faltan }, 500) };
  const dada = req.headers.get('x-panel-key') || '';
  if (!safeEqual(dada, password)) return { ok: false, res: json({ error: 'Clave incorrecta.' }, 401) };
  return { ok: true };
}

export default async function handler(req) {
  const acceso = autorizado(req);
  if (!acceso.ok) return acceso.res;

  if (req.method === 'GET') {
    const res = await supabase(
      'dibujos?select=id,trazos,estado,email,creado_en,reportes,consentimiento_en&estado=in.(en_cola,reportado)&order=creado_en.asc&limit=80'
    );
    if (!res.ok) {
      if (tablaAusente(res)) {
        return json({
          error: 'Falta aplicar la migración del muro en Supabase.',
          codigo: 'migracion',
          dibujos: [],
        }, 503);
      }
      console.error('moderar list', res.status);
      return json({ error: 'No se pudo leer la cola.' }, 502);
    }
    const dibujos = (Array.isArray(res.json) ? res.json : []).map((fila) => {
      const v = validarTrazos(fila.trazos);
      return {
        id: fila.id,
        estado: fila.estado,
        email: fila.email,
        creado_en: fila.creado_en,
        reportes: fila.reportes || 0,
        consentimiento_en: fila.consentimiento_en,
        trazos: v.ok ? v.trazos : [],
      };
    });
    return json({ dibujos });
  }

  if (req.method === 'POST') {
    let body;
    try { body = await req.json(); } catch (_) { return json({ error: 'Petición inválida' }, 400); }
    const id = String(body.id || '');
    const accion = body.accion;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Dibujo no válido' }, 400);
    if (accion !== 'aprobar' && accion !== 'rechazar') return json({ error: 'Acción no válida' }, 400);

    const estado = accion === 'aprobar' ? 'aprobado' : 'rechazado';
    const res = await supabase(
      `dibujos?id=eq.${id}&estado=in.(en_cola,reportado)`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          estado,
          moderado_en: new Date().toISOString(),
          ...(accion === 'aprobar' ? { reportes: 0 } : {}),
        },
      }
    );
    if (!res.ok) {
      if (tablaAusente(res)) return json({ error: 'Falta aplicar la migración del muro.', codigo: 'migracion' }, 503);
      console.error('moderar patch', res.status);
      return json({ error: 'No se pudo actualizar.' }, 502);
    }
    if (!Array.isArray(res.json) || !res.json.length) {
      return json({ error: 'Ese dibujo ya no está en la cola.' }, 409);
    }
    return json({ ok: true, estado });
  }

  return json({ error: 'Method not allowed' }, 405);
}
