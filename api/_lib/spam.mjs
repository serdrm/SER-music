// Filtro antispam de SOMOS. Consulta y escribe con la clave de servicio;
// el HTML nunca habla con estas tablas.

const EMAIL = /^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/;

export function texto(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function honeypotRelleno(raw) {
  const entrada = raw && typeof raw === 'object' ? raw : {};
  return Boolean(texto(entrada.website) || texto(entrada.company));
}

export function correoValido(email) {
  const limpio = String(email || '').trim().toLowerCase();
  return Boolean(limpio) && EMAIL.test(limpio) && limpio.length <= 254 && !/[<>]/.test(limpio);
}

export function dominioDe(email) {
  const limpio = String(email || '').trim().toLowerCase();
  const corte = limpio.lastIndexOf('@');
  return corte >= 0 ? limpio.slice(corte + 1) : '';
}

export function claveServicio(env) {
  return String((env && (env.SUPABASE_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY)) || '').trim();
}

function baseUrl(url) {
  return String(url || '').replace(/\/$/, '');
}

function cabeceras(key, extra) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...(extra || {}),
  };
}

function filtroEq(campo, valor) {
  return `${campo}=eq.${encodeURIComponent(valor)}`;
}

async function leerJson(res) {
  try {
    return await res.json();
  } catch (_) {
    return null;
  }
}

// Si Supabase no responde, el alta real sigue: no se bloquea por un fallo transitorio.
export async function consultarSpam(email, { url, key, fetchImpl } = {}) {
  const correo = String(email || '').trim().toLowerCase();
  const dominio = dominioDe(correo);
  if (!correo || !dominio || !url || !key) return { bloqueado: false };

  const fetchFn = fetchImpl || fetch;
  const raiz = baseUrl(url);

  try {
    const [porCorreo, porDominio] = await Promise.all([
      fetchFn(
        `${raiz}/rest/v1/correos_spam?${filtroEq('email', correo)}&select=email,motivo,dominio&limit=1`,
        { headers: cabeceras(key, { Accept: 'application/json' }) }
      ),
      fetchFn(
        `${raiz}/rest/v1/dominios_spam?${filtroEq('dominio', dominio)}&select=dominio,motivo&limit=1`,
        { headers: cabeceras(key, { Accept: 'application/json' }) }
      ),
    ]);

    if (!porCorreo.ok || !porDominio.ok) {
      console.error('Spam lookup failed:', porCorreo.status, porDominio.status);
      return { bloqueado: false };
    }

    const filasCorreo = await leerJson(porCorreo);
    const filasDominio = await leerJson(porDominio);
    const correoSpam = Array.isArray(filasCorreo) ? filasCorreo[0] : null;
    const dominioSpam = Array.isArray(filasDominio) ? filasDominio[0] : null;

    if (correoSpam) {
      return { bloqueado: true, motivo: correoSpam.motivo || 'spam', via: 'correo' };
    }
    if (dominioSpam) {
      return { bloqueado: true, motivo: dominioSpam.motivo || 'dominio', via: 'dominio' };
    }
    return { bloqueado: false };
  } catch (err) {
    console.error('Spam lookup error:', err);
    return { bloqueado: false };
  }
}

export async function registrarIntentoSpam(
  { email, motivo, origen, ciudad },
  { url, key, fetchImpl } = {}
) {
  const correo = String(email || '').trim().toLowerCase();
  const dominio = dominioDe(correo);
  if (!correoValido(correo) || !dominio || !url || !key) return { ok: false };

  const fetchFn = fetchImpl || fetch;
  const raiz = baseUrl(url);
  const ahora = new Date().toISOString();

  try {
    const existente = await fetchFn(
      `${raiz}/rest/v1/correos_spam?${filtroEq('email', correo)}&select=id,intentos&limit=1`,
      { headers: cabeceras(key, { Accept: 'application/json' }) }
    );
    if (!existente.ok) {
      console.error('Spam register lookup failed:', existente.status);
      return { ok: false };
    }

    const filas = await leerJson(existente);
    const fila = Array.isArray(filas) ? filas[0] : null;

    if (fila) {
      const intentos = Number(fila.intentos) > 0 ? Number(fila.intentos) + 1 : 2;
      const actualizado = await fetchFn(
        `${raiz}/rest/v1/correos_spam?${filtroEq('email', correo)}`,
        {
          method: 'PATCH',
          headers: cabeceras(key, { Prefer: 'return=minimal' }),
          body: JSON.stringify({ intentos, ultimo_intento_en: ahora }),
        }
      );
      if (!actualizado.ok) {
        console.error('Spam register update failed:', actualizado.status);
        return { ok: false };
      }
      return { ok: true, nuevo: false, intentos };
    }

    const insertado = await fetchFn(`${raiz}/rest/v1/correos_spam`, {
      method: 'POST',
      headers: cabeceras(key, { Prefer: 'return=minimal' }),
      body: JSON.stringify({
        email: correo,
        dominio,
        motivo: texto(motivo) || 'spam',
        origen: texto(origen) || null,
        ciudad: texto(ciudad) || null,
        intentos: 1,
        detectado_en: ahora,
        ultimo_intento_en: ahora,
      }),
    });

    if (insertado.ok) return { ok: true, nuevo: true, intentos: 1 };

    const detalle = await insertado.text();
    if (insertado.status === 409 || detalle.includes('23505')) {
      return registrarIntentoSpam(
        { email: correo, motivo, origen, ciudad },
        { url, key, fetchImpl }
      );
    }

    console.error('Spam register insert failed:', insertado.status);
    return { ok: false };
  } catch (err) {
    console.error('Spam register error:', err);
    return { ok: false };
  }
}

export async function bloquearSiSpam(email, extras, deps) {
  const consulta = await consultarSpam(email, deps);
  if (!consulta.bloqueado) return { bloqueado: false };
  await registrarIntentoSpam(
    {
      email,
      motivo: consulta.motivo,
      origen: extras && extras.origen,
      ciudad: extras && extras.ciudad,
    },
    deps
  );
  return { bloqueado: true, motivo: consulta.motivo, via: consulta.via };
}

export async function marcarComoSpam(
  { email, bloquearDominio },
  { url, key, fetchImpl } = {}
) {
  const correo = String(email || '').trim().toLowerCase();
  if (!correoValido(correo) || !url || !key) {
    return { ok: false, status: 400, error: 'Correo no válido' };
  }

  const fetchFn = fetchImpl || fetch;
  const raiz = baseUrl(url);
  const dominio = dominioDe(correo);

  try {
    const actual = await fetchFn(
      `${raiz}/rest/v1/suscriptores?${filtroEq('email', correo)}&select=email,ciudad,origen,creado_en&limit=1`,
      { headers: cabeceras(key, { Accept: 'application/json' }) }
    );
    if (!actual.ok) {
      return { ok: false, status: 502, error: `Supabase ${actual.status}` };
    }
    const filas = await leerJson(actual);
    const suscriptor = Array.isArray(filas) ? filas[0] : null;
    if (!suscriptor) return { ok: false, status: 404, error: 'Ese correo no está en la lista.' };

    const ahora = new Date().toISOString();
    const yaSpam = await fetchFn(
      `${raiz}/rest/v1/correos_spam?${filtroEq('email', correo)}&select=id,intentos&limit=1`,
      { headers: cabeceras(key, { Accept: 'application/json' }) }
    );
    if (!yaSpam.ok) return { ok: false, status: 502, error: `Supabase ${yaSpam.status}` };
    const spamFilas = await leerJson(yaSpam);
    const spam = Array.isArray(spamFilas) ? spamFilas[0] : null;

    if (spam) {
      const intentos = Number(spam.intentos) > 0 ? Number(spam.intentos) + 1 : 2;
      const patch = await fetchFn(`${raiz}/rest/v1/correos_spam?${filtroEq('email', correo)}`, {
        method: 'PATCH',
        headers: cabeceras(key, { Prefer: 'return=minimal' }),
        body: JSON.stringify({
          motivo: 'manual',
          origen: suscriptor.origen || null,
          ciudad: suscriptor.ciudad || null,
          creado_en_original: suscriptor.creado_en || null,
          intentos,
          ultimo_intento_en: ahora,
        }),
      });
      if (!patch.ok) return { ok: false, status: 502, error: `Supabase ${patch.status}` };
    } else {
      const insertado = await fetchFn(`${raiz}/rest/v1/correos_spam`, {
        method: 'POST',
        headers: cabeceras(key, { Prefer: 'return=minimal' }),
        body: JSON.stringify({
          email: correo,
          dominio,
          motivo: 'manual',
          origen: suscriptor.origen || null,
          ciudad: suscriptor.ciudad || null,
          creado_en_original: suscriptor.creado_en || null,
          intentos: 1,
          detectado_en: ahora,
          ultimo_intento_en: ahora,
        }),
      });
      if (!insertado.ok) {
        const detalle = await insertado.text();
        if (!(insertado.status === 409 || detalle.includes('23505'))) {
          return { ok: false, status: 502, error: `Supabase ${insertado.status}` };
        }
      }
    }

    const borrado = await fetchFn(`${raiz}/rest/v1/suscriptores?${filtroEq('email', correo)}`, {
      method: 'DELETE',
      headers: cabeceras(key, { Prefer: 'return=minimal' }),
    });
    if (!borrado.ok) return { ok: false, status: 502, error: `Supabase ${borrado.status}` };

    if (bloquearDominio && dominio) {
      const dominioRes = await fetchFn(`${raiz}/rest/v1/dominios_spam`, {
        method: 'POST',
        headers: cabeceras(key, { Prefer: 'return=minimal' }),
        body: JSON.stringify({ dominio, motivo: 'manual' }),
      });
      if (!dominioRes.ok) {
        const detalle = await dominioRes.text();
        if (!(dominioRes.status === 409 || detalle.includes('23505'))) {
          return { ok: false, status: 502, error: `Supabase ${dominioRes.status}` };
        }
      }
    }

    return { ok: true, email: correo, dominio, bloqueado_dominio: Boolean(bloquearDominio) };
  } catch (err) {
    console.error('Mark spam error:', err);
    return { ok: false, status: 502, error: 'No se pudo apartar el correo.' };
  }
}

export async function restaurarDesdeSpam(email, { url, key, fetchImpl } = {}) {
  const correo = String(email || '').trim().toLowerCase();
  if (!correoValido(correo) || !url || !key) {
    return { ok: false, status: 400, error: 'Correo no válido' };
  }

  const fetchFn = fetchImpl || fetch;
  const raiz = baseUrl(url);

  try {
    const actual = await fetchFn(
      `${raiz}/rest/v1/correos_spam?${filtroEq('email', correo)}&select=email,origen,ciudad,creado_en_original&limit=1`,
      { headers: cabeceras(key, { Accept: 'application/json' }) }
    );
    if (!actual.ok) return { ok: false, status: 502, error: `Supabase ${actual.status}` };
    const filas = await leerJson(actual);
    const spam = Array.isArray(filas) ? filas[0] : null;
    if (!spam) return { ok: false, status: 404, error: 'Ese correo no está en spam.' };

    const alta = await fetchFn(`${raiz}/rest/v1/suscriptores`, {
      method: 'POST',
      headers: cabeceras(key, { Prefer: 'return=minimal' }),
      body: JSON.stringify({
        email: correo,
        origen: spam.origen || 'restaurado',
        ciudad: spam.ciudad || null,
      }),
    });
    if (!alta.ok) {
      const detalle = await alta.text();
      if (!(alta.status === 409 || detalle.includes('23505'))) {
        return { ok: false, status: 502, error: `Supabase ${alta.status}` };
      }
    }

    const borrado = await fetchFn(`${raiz}/rest/v1/correos_spam?${filtroEq('email', correo)}`, {
      method: 'DELETE',
      headers: cabeceras(key, { Prefer: 'return=minimal' }),
    });
    if (!borrado.ok) return { ok: false, status: 502, error: `Supabase ${borrado.status}` };

    return { ok: true, email: correo };
  } catch (err) {
    console.error('Restore spam error:', err);
    return { ok: false, status: 502, error: 'No se pudo restaurar el correo.' };
  }
}
