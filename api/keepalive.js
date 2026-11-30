export const config = { runtime: 'edge' };

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

// Consulta real a la tabla, sin cuerpo: mantiene el proyecto despierto
// y no devuelve correos ni el total.
async function ping() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return { ok: false, motivo: 'sin configurar' };

  try {
    const res = await fetch(`${url}/rest/v1/suscriptores?select=email`, {
      method: 'HEAD',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: 'count=exact',
      },
    });
    if (!res.ok) return { ok: false, motivo: String(res.status) };
    return { ok: true };
  } catch (_) {
    return { ok: false, motivo: 'sin conexion' };
  }
}

export default async function handler(req) {
  if (req.method !== 'GET') return json({ ok: false }, 405);

  // Vercel envía CRON_SECRET como "Authorization: Bearer <valor>" en cada cron.
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const pinged = await ping();
  if (!pinged.ok) {
    console.error('Keepalive failed:', pinged.motivo);
    return json({ ok: false }, 502);
  }

  return json({ ok: true });
}
