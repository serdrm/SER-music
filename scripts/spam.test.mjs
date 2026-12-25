import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { manejarAvisame } from '../api/_lib/avisame.mjs';
import {
  bloquearSiSpam,
  consultarSpam,
  dominioDe,
  honeypotRelleno,
  registrarIntentoSpam,
} from '../api/_lib/spam.mjs';
import subscribe from '../api/subscribe.js';
import subscribers from '../api/subscribers.js';

const PROHIBIDO = [/animales de papel/i];

function jsonRespuesta(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  };
}

function entorno(extra = {}) {
  return {
    SUPABASE_URL: 'https://ejemplo.supabase.co',
    SUPABASE_SERVICE_KEY: 'secreta',
    RESEND_API_KEY: 're_test',
    PANEL_PASSWORD: 'clave-panel',
    ...extra,
  };
}

test('extrae el dominio y detecta el honeypot', () => {
  assert.equal(dominioDe('Bot@Empowredmail.com'), 'empowredmail.com');
  assert.equal(honeypotRelleno({ website: ' https://spam.test ' }), true);
  assert.equal(honeypotRelleno({ company: 'Acme' }), true);
  assert.equal(honeypotRelleno({ website: '  ', company: '' }), false);
});

test('un dominio bloqueado se detecta y un fallo de consulta no bloquea', async () => {
  const deps = {
    url: 'https://ejemplo.supabase.co',
    key: 'secreta',
    fetchImpl: async (url) => {
      if (String(url).includes('/dominios_spam')) {
        return jsonRespuesta(200, [{ dominio: 'empowredmail.com', motivo: 'spam' }]);
      }
      return jsonRespuesta(200, []);
    },
  };
  const bloqueado = await consultarSpam('bot@empowredmail.com', deps);
  assert.equal(bloqueado.bloqueado, true);
  assert.equal(bloqueado.via, 'dominio');

  const caido = await consultarSpam('ana@correo.com', {
    ...deps,
    fetchImpl: async () => {
      throw new Error('timeout');
    },
  });
  assert.equal(caido.bloqueado, false);
});

test('un correo ya marcado incrementa intentos', async () => {
  const llamadas = [];
  const resultado = await registrarIntentoSpam(
    { email: 'bot@correo.com', motivo: 'honeypot', origen: 'web' },
    {
      url: 'https://ejemplo.supabase.co',
      key: 'secreta',
      fetchImpl: async (url, init = {}) => {
        llamadas.push({ url: String(url), init });
        if (!init.method || init.method === 'GET') {
          return jsonRespuesta(200, [{ id: 1, intentos: 3 }]);
        }
        return jsonRespuesta(204, '');
      },
    }
  );
  assert.equal(resultado.ok, true);
  assert.equal(resultado.intentos, 4);
  assert.equal(llamadas[1].init.method, 'PATCH');
  assert.equal(JSON.parse(llamadas[1].init.body).intentos, 4);
});

test('subscribe: honeypot no guarda, no avisa y responde éxito silencioso', async () => {
  const prev = { ...process.env };
  Object.assign(process.env, entorno());
  const urls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    urls.push({ url: String(url), init });
    if (String(url).includes('formspree') || String(url).includes('resend.com')) {
      throw new Error('no debía avisar');
    }
    if (String(url).includes('/suscriptores')) throw new Error('no debía guardar');
    if (String(url).includes('/correos_spam') && init.method === 'POST') return jsonRespuesta(201, '');
    return jsonRespuesta(200, []);
  };

  try {
    const res = await subscribe(
      new Request('https://ser-music.com/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bot@correo.com', website: 'https://spam.test' }),
      })
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, guardado: false, nuevo: false });
    assert.equal(urls.some((l) => l.url.includes('/suscriptores')), false);
    assert.equal(urls.some((l) => l.url.includes('formspree')), false);
    assert.equal(urls.some((l) => l.url.includes('resend.com')), false);
    const altaSpam = urls.find((l) => l.url.endsWith('/correos_spam') && l.init.method === 'POST');
    assert.equal(JSON.parse(altaSpam.init.body).motivo, 'honeypot');
  } finally {
    globalThis.fetch = original;
    process.env = prev;
  }
});

test('subscribe: dominio bloqueado no da de alta ni envía bienvenida', async () => {
  const prev = { ...process.env };
  Object.assign(process.env, entorno());
  const urls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    urls.push({ url: String(url), init });
    if (String(url).includes('/dominios_spam')) {
      return jsonRespuesta(200, [{ dominio: 'empowredmail.com', motivo: 'spam' }]);
    }
    if (String(url).includes('/correos_spam') && (!init.method || init.method === 'GET')) {
      return jsonRespuesta(200, []);
    }
    if (String(url).includes('/correos_spam') && init.method === 'POST') return jsonRespuesta(201, '');
    throw new Error('no debía continuar el alta: ' + url);
  };

  try {
    const res = await subscribe(
      new Request('https://ser-music.com/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'nuevo@empowredmail.com' }),
      })
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, guardado: false, nuevo: false });
    assert.equal(urls.some((l) => l.url.includes('/suscriptores')), false);
  } finally {
    globalThis.fetch = original;
    process.env = prev;
  }
});

test('subscribe: correo bloqueado registra el intento', async () => {
  const prev = { ...process.env };
  Object.assign(process.env, entorno());
  const original = globalThis.fetch;
  let parche = null;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('/correos_spam') && (!init.method || init.method === 'GET')) {
      return jsonRespuesta(200, [{ email: 'spam@correo.com', motivo: 'manual', id: 9, intentos: 1 }]);
    }
    if (String(url).includes('/dominios_spam')) return jsonRespuesta(200, []);
    if (String(url).includes('/correos_spam') && init.method === 'PATCH') {
      parche = JSON.parse(init.body);
      return jsonRespuesta(204, '');
    }
    throw new Error('no debía continuar el alta: ' + url);
  };

  try {
    const res = await subscribe(
      new Request('https://ser-music.com/api/subscribe', {
        method: 'POST',
        body: new URLSearchParams({ email: 'spam@correo.com' }),
      })
    );
    assert.deepEqual(await res.json(), { ok: true, guardado: false, nuevo: false });
    assert.equal(parche.intentos, 2);
  } finally {
    globalThis.fetch = original;
    process.env = prev;
  }
});

test('subscribe: un alta legítima se guarda y avisa', async () => {
  const prev = { ...process.env };
  Object.assign(process.env, entorno());
  const urls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    urls.push(String(url));
    if (String(url).includes('/correos_spam') || String(url).includes('/dominios_spam')) {
      return jsonRespuesta(200, []);
    }
    if (String(url).includes('/suscriptores')) return jsonRespuesta(201, '');
    if (String(url).includes('formspree')) return jsonRespuesta(200, { ok: true });
    if (String(url).includes('resend.com')) return jsonRespuesta(200, { id: 'mail' });
    throw new Error('url inesperada: ' + url);
  };

  try {
    const res = await subscribe(
      new Request('https://ser-music.com/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'Ana@Correo.com' }),
      })
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, guardado: true, nuevo: true });
    assert.equal(urls.some((url) => url.includes('/suscriptores')), true);
    assert.equal(urls.some((url) => url.includes('formspree')), true);
    assert.equal(urls.some((url) => url.includes('resend.com')), true);
  } finally {
    globalThis.fetch = original;
    process.env = prev;
  }
});

test('avisame: un correo bloqueado no entra en suscriptores', async () => {
  const urls = [];
  const res = await manejarAvisame(
    new Request('https://ser-music.com/api/avisame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'spam@correo.com', origen: 'somos' }),
    }),
    {
      env: entorno(),
      fetchImpl: async (url, init = {}) => {
        urls.push(String(url));
        if (String(url).includes('/correos_spam') && (!init.method || init.method === 'GET')) {
          return jsonRespuesta(200, [{ email: 'spam@correo.com', motivo: 'manual', intentos: 2 }]);
        }
        if (String(url).includes('/dominios_spam')) return jsonRespuesta(200, []);
        if (String(url).includes('/correos_spam') && init.method === 'PATCH') return jsonRespuesta(204, '');
        throw new Error('no debía guardar: ' + url);
      },
    }
  );
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
  assert.equal(urls.some((url) => url.includes('/suscriptores')), false);
});

test('si la consulta de spam falla, el alta legítima sigue', async () => {
  const bloqueo = await bloquearSiSpam(
    'ana@correo.com',
    { origen: 'web' },
    {
      url: 'https://ejemplo.supabase.co',
      key: 'secreta',
      fetchImpl: async () => jsonRespuesta(500, { message: 'boom' }),
    }
  );
  assert.equal(bloqueo.bloqueado, false);
});

test('el panel lista spam y permite marcar o restaurar', async () => {
  const prev = { ...process.env };
  Object.assign(process.env, entorno());
  const original = globalThis.fetch;
  const llamadas = [];
  globalThis.fetch = async (url, init = {}) => {
    llamadas.push({ url: String(url), method: init.method || 'GET', body: init.body });
    if (String(url).includes('/suscriptores') && (!init.method || init.method === 'GET')) {
      return jsonRespuesta(200, [{ email: 'ana@correo.com', ciudad: 'Madrid', origen: 'web', creado_en: '2026-12-01' }]);
    }
    if (String(url).includes('/correos_spam') && (!init.method || init.method === 'GET') && String(url).includes('order=')) {
      return jsonRespuesta(200, [{ email: 'bot@empowredmail.com', motivo: 'spam', intentos: 2, ultimo_intento_en: '2026-12-20T10:00:00Z' }]);
    }
    if (String(url).includes('/dominios_spam') && (!init.method || init.method === 'GET')) {
      return jsonRespuesta(200, [{ dominio: 'empowredmail.com', motivo: 'spam', creado_en: '2026-12-20T10:00:00Z' }]);
    }
    if (String(url).includes('/suscriptores') && String(url).includes('email=eq.') && (!init.method || init.method === 'GET')) {
      return jsonRespuesta(200, [{ email: 'ana@correo.com', ciudad: 'Madrid', origen: 'web', creado_en: '2026-12-01' }]);
    }
    if (String(url).includes('/correos_spam') && String(url).includes('email=eq.') && (!init.method || init.method === 'GET')) {
      if (llamadas.some((l) => l.method === 'PATCH' && String(l.url).includes('accion'))) {
        return jsonRespuesta(200, []);
      }
      return jsonRespuesta(200, []);
    }
    return jsonRespuesta(201, '');
  };

  try {
    const lista = await subscribers(
      new Request('https://ser-music.com/api/subscribers', {
        headers: { 'x-panel-key': 'clave-panel' },
      })
    );
    const cuerpo = await lista.json();
    assert.equal(lista.status, 200);
    assert.equal(cuerpo.total, 1);
    assert.equal(cuerpo.spam[0].email, 'bot@empowredmail.com');
    assert.equal(cuerpo.dominios_spam[0].dominio, 'empowredmail.com');

    const marcado = await subscribers(
      new Request('https://ser-music.com/api/subscribers', {
        method: 'PATCH',
        headers: { 'x-panel-key': 'clave-panel', 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'spam', email: 'ana@correo.com', bloquear_dominio: true }),
      })
    );
    assert.equal(marcado.status, 200);
    assert.equal((await marcado.json()).ok, true);

    globalThis.fetch = async (url, init = {}) => {
      if (String(url).includes('/correos_spam') && (!init.method || init.method === 'GET')) {
        return jsonRespuesta(200, [{ email: 'bot@empowredmail.com', origen: 'web', ciudad: null }]);
      }
      return jsonRespuesta(201, '');
    };
    const restaurado = await subscribers(
      new Request('https://ser-music.com/api/subscribers', {
        method: 'PATCH',
        headers: { 'x-panel-key': 'clave-panel', 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'restaurar', email: 'bot@empowredmail.com' }),
      })
    );
    assert.equal(restaurado.status, 200);
    assert.equal((await restaurado.json()).ok, true);

    const sinClave = await subscribers(
      new Request('https://ser-music.com/api/subscribers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'spam', email: 'ana@correo.com' }),
      })
    );
    assert.equal(sinClave.status, 401);
  } finally {
    globalThis.fetch = original;
    process.env = prev;
  }
});

test('la portada, el panel y el filtro no nombran lo prohibido', () => {
  const archivos = [
    'panel/index.html',
    'api/subscribe.js',
    'api/subscribers.js',
    'api/_lib/spam.mjs',
    'somos/index.html',
  ];
  for (const archivo of archivos) {
    const texto = readFileSync(new URL(`../${archivo}`, import.meta.url), 'utf8');
    for (const regla of PROHIBIDO) assert.doesNotMatch(texto, regla, archivo);
  }
  const home = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(home, /name="website"/);
  assert.match(home, /tabindex="-1"/);
  assert.match(home, /autocomplete="off"/);
  const panel = readFileSync(new URL('../panel/index.html', import.meta.url), 'utf8');
  assert.match(panel, /Correos spam/);
  assert.match(panel, /Último intento/);
});
