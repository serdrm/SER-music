import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  MENSAJE_NUEVO,
  MENSAJE_YA,
  guardarSuscriptor,
  manejarAvisame,
  prepararAlta,
} from '../api/_lib/avisame.mjs';
import {
  escaparCsv,
  exportarSuscriptores,
  filasACsv,
  filtroCiudad,
  leerArgs,
} from './export-suscriptores-csv.mjs';

const PROHIBIDO = [/los colores/i, /animales de papel/i, /oyentes/i, /listeners/i];

function jsonRespuesta(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  };
}

test('normaliza correo y ciudad, y deja la ciudad vacía en null', () => {
  const alta = prepararAlta({
    email: '  Fan@Correo.com ',
    ciudad: '  Caracas   ',
    origen: 'CICLOS',
  });
  assert.deepEqual(alta.fila, {
    email: 'fan@correo.com',
    ciudad: 'Caracas',
    origen: 'ciclos',
  });
});

test('un origen desconocido se guarda como somos, y ciclos sigue valiendo', () => {
  const alta = prepararAlta({ email: 'ana@correo.com', origen: 'web' });
  assert.equal(alta.fila.origen, 'somos');
  assert.equal(alta.fila.ciudad, null);
  assert.equal(prepararAlta({ email: 'ana@correo.com', origen: 'ciclos' }).fila.origen, 'ciclos');
  assert.equal(prepararAlta({ email: 'ana@correo.com', origen: 'avisame' }).fila.origen, 'avisame');
});

test('rechaza correos inválidos y ciudades largas', () => {
  assert.equal(prepararAlta({ email: '' }).error, 'Falta el correo.');
  assert.equal(prepararAlta({ email: 'no-es-correo' }).status, 400);
  assert.equal(prepararAlta({ email: 'a@b.c' }).status, 400);
  assert.equal(prepararAlta({ email: 'ana@correo.com', ciudad: 'x'.repeat(81) }).status, 400);
});

test('el honeypot no escribe en la base', async () => {
  const urls = [];
  const res = await manejarAvisame(
    new Request('https://ser-music.com/api/avisame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bot@correo.com', website: 'https://spam.test' }),
    }),
    {
      env: { SUPABASE_URL: 'https://ejemplo.supabase.co', SUPABASE_SERVICE_KEY: 'secreta' },
      fetchImpl: async (url) => {
        urls.push(String(url));
        if (String(url).includes('/suscriptores')) throw new Error('no debía guardar el alta');
        if (String(url).includes('/correos_spam') && !String(url).includes('email=eq.')) {
          return jsonRespuesta(201, '');
        }
        return jsonRespuesta(200, []);
      },
    }
  );
  assert.equal(res.status, 200);
  assert.equal(urls.some((url) => url.includes('/suscriptores')), false);
  assert.equal(urls.some((url) => url.includes('/correos_spam')), true);
  const cuerpo = await res.json();
  assert.equal(cuerpo.ok, true);
  assert.equal(cuerpo.email, undefined);
});

test('un alta nueva y un correo repetido responden sin filtrar datos', async () => {
  const env = { SUPABASE_URL: 'https://ejemplo.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'rol' };
  const peticiones = [];
  let altas = 0;
  const fetchImpl = async (url, init) => {
    peticiones.push({ url, init });
    if (String(url).includes('/correos_spam') || String(url).includes('/dominios_spam')) {
      return jsonRespuesta(200, []);
    }
    altas += 1;
    if (altas === 1) return jsonRespuesta(201, '');
    return jsonRespuesta(409, { code: '23505', message: 'duplicate key' });
  };

  const nueva = await manejarAvisame(
    new Request('https://ser-music.com/api/avisame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'Ana@Correo.com', ciudad: 'Madrid', origen: 'avisame' }),
    }),
    { env, fetchImpl }
  );
  assert.deepEqual(await nueva.json(), { ok: true, nuevo: true, mensaje: MENSAJE_NUEVO });

  const repetida = await manejarAvisame(
    new Request('https://ser-music.com/api/avisame', {
      method: 'POST',
      body: new URLSearchParams({ email: 'ana@correo.com', ciudad: '' }),
    }),
    { env, fetchImpl }
  );
  const json = await repetida.json();
  assert.equal(repetida.status, 200);
  assert.equal(json.nuevo, false);
  assert.equal(json.mensaje, MENSAJE_YA);
  assert.equal(json.email, undefined);

  const altaNueva = peticiones.find((p) => String(p.url).includes('/suscriptores') && p.init.method === 'POST');
  const guardado = JSON.parse(altaNueva.init.body);
  assert.deepEqual(guardado, { email: 'ana@correo.com', ciudad: 'Madrid', origen: 'avisame' });
  assert.equal(altaNueva.init.headers.apikey, 'rol');
  assert.match(altaNueva.url, /\/rest\/v1\/suscriptores$/);
  const repetidaAlta = peticiones.filter((p) => String(p.url).includes('/suscriptores') && p.init.method === 'POST')[1];
  assert.equal(JSON.parse(repetidaAlta.init.body).ciudad, null);
});

test('sin claves no llama a Supabase y no las menciona', async () => {
  let llamadas = 0;
  const res = await manejarAvisame(
    new Request('https://ser-music.com/api/avisame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ana@correo.com' }),
    }),
    {
      env: {},
      fetchImpl: async () => {
        llamadas += 1;
        return jsonRespuesta(201, '');
      },
    }
  );
  assert.equal(llamadas, 0);
  assert.equal(res.status, 500);
  const texto = JSON.stringify(await res.json());
  assert.doesNotMatch(texto, /SERVICE|supabase\.co|key/i);
});

test('un fallo de Supabase que no es duplicado no se disfraza de alta', async () => {
  const resultado = await guardarSuscriptor(
    { email: 'ana@correo.com', ciudad: null, origen: 'avisame' },
    {
      url: 'https://ejemplo.supabase.co',
      key: 'secreta',
      fetchImpl: async () => jsonRespuesta(401, { message: 'Invalid API key' }),
    }
  );
  assert.equal(resultado.ok, false);
  assert.doesNotMatch(resultado.error, /Invalid API key|secreta/);
});

test('el CSV escapa comas, comillas y saltos, y el filtro no parte la consulta', () => {
  const csv = filasACsv([
    {
      email: 'ana@correo.com',
      ciudad: 'Madrid, España',
      origen: 'avisame',
      creado_en: '2026-12-17T10:00:00Z',
    },
    { email: 'luis@correo.com', ciudad: 'Dice "hola"\nsegunda', origen: 'ciclos', creado_en: '' },
  ]);
  assert.ok(csv.startsWith('email,ciudad,origen,creado_en\r\n'));
  assert.match(csv, /"Madrid, España"/);
  assert.match(csv, /"Dice ""hola""\nsegunda"/);
  assert.equal(escaparCsv('=cmd'), "'=cmd");
  assert.equal(leerArgs(['--ciudad=Barcelona', '--out=lista.csv']).ciudad, 'Barcelona');
  assert.equal(leerArgs(['--ciudad', '"Caracas"']).ciudad, 'Caracas');
  assert.match(decodeURIComponent(filtroCiudad('Madrid, España')), /ilike\."Madrid, España"/);
  assert.match(decodeURIComponent(filtroCiudad('100%_real')), /100\\%\\_real/);
});

test('la exportación pagina, filtra y no imprime la clave', async () => {
  const llamadas = [];
  const escritos = [];
  const logs = [];
  const fetchImpl = async (url, init) => {
    llamadas.push({ url, init });
    if (llamadas.length === 1) {
      return jsonRespuesta(206, [
        { email: 'nuevo@correo.com', ciudad: 'Barcelona', origen: 'avisame', creado_en: '2026-12-17T12:00:00Z' },
      ]);
    }
    return jsonRespuesta(200, []);
  };

  const resultado = await exportarSuscriptores({
    env: { SUPABASE_URL: 'https://ejemplo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'super-secreta' },
    argv: ['--ciudad=Barcelona', '--out=-'],
    fetchImpl,
    escribir: (csv) => escritos.push(csv),
    log: (mensaje) => logs.push(mensaje),
  });

  assert.equal(resultado.filas, 1);
  assert.match(escritos[0], /^\uFEFFemail,ciudad,origen,creado_en/);
  assert.match(escritos[0], /nuevo@correo.com,Barcelona,avisame,2026-12-17T12:00:00Z/);
  assert.match(llamadas[0].url, /order=creado_en\.desc/);
  assert.match(decodeURIComponent(llamadas[0].url), /ciudad=ilike\."Barcelona"/);
  assert.equal(llamadas[0].init.headers.Authorization, 'Bearer super-secreta');
  assert.equal(logs.join('\n').includes('super-secreta'), false);
});

test('la página, el enlace de ciclos y la doc no nombran lo prohibido ni claves', () => {
  const archivos = [
    'somos/index.html',
    'avisame/index.html',
    'docs/avisame.md',
    'api/avisame.js',
    'api/_lib/avisame.mjs',
    'api/_lib/spam.mjs',
    'scripts/export-suscriptores-csv.mjs',
    'vercel.json',
  ];
  const ciclos = readFileSync(new URL('../ciclos/index.html', import.meta.url), 'utf8');
  assert.match(ciclos, /href="\/somos\?origen=ciclos"/);
  assert.match(ciclos, /Forma parte de SOMOS/);
  for (const archivo of archivos) {
    const texto = readFileSync(new URL(`../${archivo}`, import.meta.url), 'utf8');
    for (const regla of PROHIBIDO) assert.doesNotMatch(texto, regla, archivo);
    assert.doesNotMatch(texto, /eyJ[A-Za-z0-9_-]{20,}/, archivo);
  }
  const pagina = readFileSync(new URL('../somos/index.html', import.meta.url), 'utf8');
  assert.match(pagina, /name="website"/);
  assert.match(pagina, /aria-hidden="true"/);
  assert.match(pagina, /Madrid, Barcelona, Caracas\.\.\./);
  assert.match(pagina, /\/api\/avisame/);
  assert.match(pagina, /<h1>Forma parte de SOMOS<\/h1>/);
  assert.match(pagina, />Unirme</);
  assert.doesNotMatch(pagina, /clamp\(64px/);
  const aviso = readFileSync(new URL('../avisame/index.html', import.meta.url), 'utf8');
  assert.match(aviso, /\/somos/);
  const vercel = readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');
  assert.match(vercel, /"source": "\/avisame"/);
  assert.match(vercel, /"destination": "\/somos"/);
});
