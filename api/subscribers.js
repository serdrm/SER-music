export const config = { runtime: 'edge' };

import { marcarComoSpam, restaurarDesdeSpam } from './_lib/spam.mjs';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const VALIDO = /^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/;

export default async function handler(req) {
  const password = process.env.PANEL_PASSWORD;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;

  // Se avisa de todas las que falten a la vez, para no descubrirlas de una en una
  const faltan = [];
  if (!password) faltan.push('PANEL_PASSWORD');
  if (!url) faltan.push('SUPABASE_URL');
  if (!key) faltan.push('SUPABASE_SERVICE_KEY');
  if (faltan.length) {
    return json({ error: `Faltan variables en Vercel: ${faltan.join(', ')}.`, faltan }, 500);
  }

  const dada = req.headers.get('x-panel-key') || '';
  if (!safeEqual(dada, password)) return json({ error: 'Clave incorrecta.' }, 401);

  const cabeceras = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  // ---- Listar suscriptores y la carpeta de spam ----
  if (req.method === 'GET') {
    const [res, spamRes, dominiosRes] = await Promise.all([
      fetch(
        `${url}/rest/v1/suscriptores?select=email,ciudad,creado_en,origen&order=creado_en.desc`,
        { headers: { ...cabeceras, Prefer: 'count=exact' } }
      ),
      fetch(
        `${url}/rest/v1/correos_spam?select=email,dominio,motivo,origen,ciudad,intentos,ultimo_intento_en,detectado_en,creado_en_original&order=ultimo_intento_en.desc`,
        { headers: { ...cabeceras, Prefer: 'count=exact' } }
      ),
      fetch(
        `${url}/rest/v1/dominios_spam?select=dominio,motivo,creado_en&order=creado_en.desc`,
        { headers: { ...cabeceras, Prefer: 'count=exact' } }
      ),
    ]);
    if (!res.ok) return json({ error: `Supabase ${res.status}: ${(await res.text()).slice(0, 160)}` }, 502);
    if (!spamRes.ok) return json({ error: `Supabase ${spamRes.status}: ${(await spamRes.text()).slice(0, 160)}` }, 502);
    if (!dominiosRes.ok) {
      return json({ error: `Supabase ${dominiosRes.status}: ${(await dominiosRes.text()).slice(0, 160)}` }, 502);
    }

    const filas = await res.json();
    const spam = await spamRes.json();
    const dominios_spam = await dominiosRes.json();
    return json({
      total: filas.length,
      suscriptores: filas,
      spam,
      dominios_spam,
    });
  }

  // ---- Marcar spam o restaurar un correo ----
  if (req.method === 'PATCH') {
    let cuerpo = {};
    try {
      cuerpo = await req.json();
    } catch (_) {
      return json({ error: 'Petición inválida' }, 400);
    }

    const accion = String((cuerpo && cuerpo.accion) || '').trim();
    const email = String((cuerpo && cuerpo.email) || '').trim().toLowerCase();
    const deps = { url, key };

    if (accion === 'spam') {
      const resultado = await marcarComoSpam(
        { email, bloquearDominio: cuerpo.bloquear_dominio === true },
        deps
      );
      if (!resultado.ok) return json({ error: resultado.error }, resultado.status);
      return json(resultado);
    }

    if (accion === 'restaurar') {
      const resultado = await restaurarDesdeSpam(email, deps);
      if (!resultado.ok) return json({ error: resultado.error }, resultado.status);
      return json(resultado);
    }

    return json({ error: 'Acción no válida' }, 400);
  }

  // ---- Importar en bloque (pegar los correos que ya existen) ----
  if (req.method === 'POST') {
    let texto = '';
    try {
      texto = (await req.json()).emails || '';
    } catch (_) {
      return json({ error: 'Petición inválida' }, 400);
    }

    // Acepta correos separados por comas, saltos de línea, espacios o punto y coma,
    // y también columnas de un CSV exportado
    const encontrados = String(texto)
      .split(/[\s,;]+/)
      .map(s => s.replace(/^["'<]+|["'>]+$/g, '').trim().toLowerCase())
      .filter(s => VALIDO.test(s) && s.length <= 254);

    const unicos = [...new Set(encontrados)];
    if (!unicos.length) return json({ error: 'No se encontró ningún correo válido.' }, 400);

    let insertados = 0, repetidos = 0;
    // De uno en uno para que un repetido no tumbe todo el lote
    for (const email of unicos) {
      const res = await fetch(`${url}/rest/v1/suscriptores`, {
        method: 'POST',
        headers: { ...cabeceras, Prefer: 'return=minimal' },
        body: JSON.stringify({ email, origen: 'importado' }),
      });
      if (res.ok) insertados++;
      else {
        const t = await res.text();
        if (res.status === 409 || t.includes('23505')) repetidos++;
        else return json({ error: `Supabase ${res.status}: ${t.slice(0, 160)}` }, 502);
      }
    }

    return json({ ok: true, encontrados: unicos.length, insertados, repetidos });
  }

  return json({ error: 'Method not allowed' }, 405);
}
