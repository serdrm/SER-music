import { cuenta, hashIp, ipDe, json, repetido, supabase, tablaAusente } from './lib/lista.mjs';
import { anotarEvento, permitir } from './lib/muro.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let body;
  try {
    body = await req.json();
  } catch (_) {
    return json({ error: 'Petición inválida' }, 400);
  }

  const id = String(body.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Dibujo no válido' }, 400);
  let motivo = String(body.motivo || '').trim();
  if (motivo.length > 280) motivo = motivo.slice(0, 280);

  const ipHash = await hashIp(ipDe(req));
  const cupo = await permitir('reporteIp', `ip:${ipHash}`, {
    tabla: 'dibujo_reportes',
    filtro: `ip_hash=eq.${ipHash}`,
  });
  if (cupo.motivo === 'migracion') {
    return json({ error: 'El muro todavía no puede guardar reportes.', codigo: 'migracion' }, 503);
  }
  if (!cupo.ok && !cupo.motivo) {
    return json({ error: 'Demasiados reportes desde aquí. Prueba más tarde.' }, 429, { 'Retry-After': '3600' });
  }
  if (cupo.motivo) return json({ error: 'No se pudo comprobar el límite.' }, 502);

  const dibujo = await supabase(`dibujos?select=id,estado,reportes&id=eq.${id}&limit=1`);
  const fila = Array.isArray(dibujo.json) ? dibujo.json[0] : null;
  if (!fila || fila.estado !== 'aprobado') {
    return json({ error: 'Ese dibujo no está en el muro.' }, 404);
  }

  const insertado = await supabase('dibujo_reportes', {
    method: 'POST',
    body: { dibujo_id: id, motivo: motivo || null, ip_hash: ipHash },
    prefer: 'return=minimal',
  });
  if (!insertado.ok) {
    if (tablaAusente(insertado)) {
      return json({ error: 'El muro todavía no puede guardar reportes.', codigo: 'migracion' }, 503);
    }
    if (repetido(insertado)) return json({ ok: true, ya: true });
    console.error('reporte', insertado.status);
    return json({ error: 'No se pudo enviar el reporte.' }, 502);
  }

  await anotarEvento('reporte', `ip:${ipHash}`);

  const cuantos = await supabase(
    `dibujo_reportes?select=id&dibujo_id=eq.${id}`,
    { prefer: 'count=exact', headers: { Range: '0-0' } }
  );
  const total = cuantos.ok ? cuenta(cuantos) : (Number(fila.reportes) || 0) + 1;
  const parche = { reportes: total };
  if (total >= 3) parche.estado = 'reportado';
  await supabase(`dibujos?id=eq.${id}`, { method: 'PATCH', body: parche, prefer: 'return=minimal' });

  return json({ ok: true, oculto: total >= 3 });
}
