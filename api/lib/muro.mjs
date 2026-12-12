// Reglas del muro: trazos, límites y consultas. La verdad está aquí;
// el navegador solo propone.

import { cuenta, supabase, tablaAusente } from './lista.mjs';

export const COLORES = ['#F5E8C8', '#111111', '#00B4D8', '#F59E0B', '#EC4899'];
export const GROSORES = [0.006, 0.014, 0.028];

const MAX_TRAZOS = 60;
const MAX_PUNTOS = 350;
const MAX_PUNTOS_TOTAL = 2500;

function cerca(valor, permitido) {
  return Math.abs(valor - permitido) <= 0.001;
}

export function validarTrazos(entrada) {
  if (!Array.isArray(entrada) || entrada.length < 1 || entrada.length > MAX_TRAZOS) {
    return { ok: false, error: 'El dibujo tiene que tener al menos un trazo.' };
  }
  let total = 0;
  const trazos = [];
  for (const bruto of entrada) {
    if (!bruto || typeof bruto !== 'object') return { ok: false, error: 'Trazo inválido.' };
    const color = COLORES.find((c) => c.toLowerCase() === String(bruto.c || '').toLowerCase());
    const ancho = GROSORES.find((g) => cerca(Number(bruto.w), g));
    if (!color || ancho === undefined) return { ok: false, error: 'Ese pincel no está en la paleta.' };
    if (!Array.isArray(bruto.p) || bruto.p.length < 2 || bruto.p.length > MAX_PUNTOS) {
      return { ok: false, error: 'Un trazo viene vacío o demasiado largo.' };
    }
    const puntos = [];
    for (const pt of bruto.p) {
      if (!Array.isArray(pt) || pt.length < 2) return { ok: false, error: 'Punto inválido.' };
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
        return { ok: false, error: 'El trazo se sale del muro.' };
      }
      puntos.push([Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);
    }
    total += puntos.length;
    if (total > MAX_PUNTOS_TOTAL) return { ok: false, error: 'El dibujo es demasiado largo.' };
    trazos.push({ c: color, w: ancho, p: puntos });
  }
  return { ok: true, trazos };
}

const VENTANAS = {
  pinIp: { tipo: 'pin', max: 5, ms: 60 * 60 * 1000 },
  pinEmail: { tipo: 'pin', max: 3, ms: 24 * 60 * 60 * 1000 },
  reporteIp: { tipo: 'reporte', max: 8, ms: 60 * 60 * 1000 },
};

async function contarEventos(tipo, clave, desde) {
  const q = `muro_eventos?select=id&tipo=eq.${encodeURIComponent(tipo)}&clave=eq.${encodeURIComponent(clave)}&creado_en=gte.${encodeURIComponent(desde)}`;
  return supabase(q, { prefer: 'count=exact', headers: { Range: '0-0' } });
}

async function contarEn(tabla, filtro) {
  return supabase(`${tabla}?select=id&${filtro}`, { prefer: 'count=exact', headers: { Range: '0-0' } });
}

// `respaldo` es { tabla, filtro } por si `muro_eventos` todavía no existe.
export async function permitir(clase, clave, respaldo) {
  const regla = VENTANAS[clase];
  const desde = new Date(Date.now() - regla.ms).toISOString();
  const res = await contarEventos(regla.tipo, clave, desde);
  if (!res.configured) return { ok: false, motivo: 'sin configurar' };
  if (res.ok) {
    const n = cuenta(res);
    return { ok: n < regla.max, n, max: regla.max };
  }
  if (tablaAusente(res) && respaldo) {
    const alt = await contarEn(respaldo.tabla, `${respaldo.filtro}&creado_en=gte.${encodeURIComponent(desde)}`);
    if (!alt.ok) {
      return { ok: false, motivo: tablaAusente(alt) ? 'migracion' : 'conteo' };
    }
    const n = cuenta(alt);
    return { ok: n < regla.max, n, max: regla.max };
  }
  if (tablaAusente(res)) return { ok: false, motivo: 'migracion' };
  return { ok: false, motivo: 'conteo' };
}

export async function anotarEvento(tipo, clave) {
  const res = await supabase('muro_eventos', {
    method: 'POST',
    body: { tipo, clave },
    prefer: 'return=minimal',
  });
  if (!res.ok && !tablaAusente(res)) console.error('muro_eventos', res.status);
  return res;
}

export async function limpiarMuroViejo() {
  const haceDosDias = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const haceUnDia = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  await supabase(`muro_eventos?creado_en=lt.${encodeURIComponent(haceDosDias)}`, { method: 'DELETE' });
  await supabase(
    `dibujos?estado=eq.pendiente_correo&token_expira=lt.${encodeURIComponent(haceUnDia)}`,
    { method: 'DELETE' }
  );
}

export function sanearPublico(filas) {
  if (!Array.isArray(filas)) return [];
  const salida = [];
  for (const fila of filas) {
    const v = validarTrazos(fila.trazos);
    if (!v.ok || !fila.id) continue;
    salida.push({ id: fila.id, trazos: v.trazos, creado_en: fila.creado_en });
  }
  return salida;
}
