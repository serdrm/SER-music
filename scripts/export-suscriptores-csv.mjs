#!/usr/bin/env node
// Exporta public.suscriptores a CSV.
// Lee SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY del entorno
// (si esa clave no está, usa SUPABASE_SERVICE_KEY, que es la que ya tiene Vercel).
// No lleva claves en el código.
//
//   node scripts/export-suscriptores-csv.mjs
//   node scripts/export-suscriptores-csv.mjs --ciudad="Barcelona"
//   node scripts/export-suscriptores-csv.mjs --out=lista.csv
//   node scripts/export-suscriptores-csv.mjs --out=-

import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PAGINA = 1000;

export function leerArgs(argv) {
  let ciudad = '';
  let out = 'suscriptores.csv';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--ciudad') ciudad = argv[++i] ?? '';
    else if (arg.startsWith('--ciudad=')) ciudad = arg.slice('--ciudad='.length);
    else if (arg === '--out') out = argv[++i] || out;
    else if (arg.startsWith('--out=')) out = arg.slice('--out='.length);
  }
  if (
    (ciudad.startsWith('"') && ciudad.endsWith('"') && ciudad.length >= 2) ||
    (ciudad.startsWith("'") && ciudad.endsWith("'") && ciudad.length >= 2)
  ) {
    ciudad = ciudad.slice(1, -1);
  }
  return { ciudad: ciudad.trim(), out };
}

export function filtroCiudad(ciudad) {
  const limpio = String(ciudad || '').trim();
  if (!limpio) return '';
  const literal = limpio
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
    .replace(/"/g, '\\"');
  return `&ciudad=ilike.${encodeURIComponent(`"${literal}"`)}`;
}

export function escaparCsv(valor) {
  let s = valor == null ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function filasACsv(filas) {
  const lineas = [
    ['email', 'ciudad', 'origen', 'creado_en'],
    ...filas.map((fila) => [
      fila.email ?? '',
      fila.ciudad ?? '',
      fila.origen ?? '',
      fila.creado_en ?? '',
    ]),
  ];
  return lineas.map((cols) => cols.map(escaparCsv).join(',')).join('\r\n') + '\r\n';
}

export async function listarSuscriptores({ url, key, ciudad, fetchImpl }) {
  const filas = [];
  const base = `${String(url).replace(/\/$/, '')}/rest/v1/suscriptores?select=email,ciudad,origen,creado_en&order=creado_en.desc${filtroCiudad(ciudad)}`;
  let desde = 0;

  while (true) {
    const res = await fetchImpl(base, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        Range: `${desde}-${desde + PAGINA - 1}`,
      },
    });
    if (!res.ok && res.status !== 206) {
      const detalle = await res.text();
      throw new Error(`Supabase respondió ${res.status}: ${detalle.slice(0, 180)}`);
    }
    const lote = await res.json();
    if (!Array.isArray(lote) || lote.length === 0) break;
    filas.push(...lote);
    if (lote.length < PAGINA) break;
    desde += PAGINA;
  }

  return filas;
}

export async function exportarSuscriptores({ env, argv, fetchImpl, escribir, log }) {
  const url = String(env.SUPABASE_URL || '').trim();
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || '').trim();
  if (!url || !key) {
    throw new Error(
      'Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o SUPABASE_SERVICE_KEY) en el entorno.'
    );
  }

  const { ciudad, out } = leerArgs(argv);
  const filas = await listarSuscriptores({ url, key, ciudad, fetchImpl });
  const csv = `\uFEFF${filasACsv(filas)}`;

  if (out === '-') {
    escribir(csv);
  } else {
    writeFileSync(out, csv, 'utf8');
  }

  const donde = out === '-' ? 'stdout' : out;
  const filtro = ciudad ? ` (ciudad «${ciudad}»)` : '';
  log(`${filas.length} ${filas.length === 1 ? 'fila' : 'filas'}${filtro} → ${donde}`);
  return { filas: filas.length, out };
}

function esPrincipal() {
  const entrada = process.argv[1];
  return Boolean(entrada) && import.meta.url === pathToFileURL(entrada).href;
}

if (esPrincipal()) {
  exportarSuscriptores({
    env: process.env,
    argv: process.argv.slice(2),
    fetchImpl: fetch,
    escribir: (csv) => process.stdout.write(csv),
    log: (mensaje) => console.error(mensaje),
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : 'No se pudo exportar.');
    process.exitCode = 1;
  });
}
