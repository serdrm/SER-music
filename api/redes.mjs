export const config = { runtime: 'edge' };

// Foto fija para /panel. Sustituye el objeto REDES y despliega: el panel no
// consulta Instagram, TikTok, YouTube, Spotify ni Apple Music, y esta ruta
// no guarda claves de esas plataformas. La misma PANEL_PASSWORD de /api/stats
// abre el panel; no se registra ni se devuelve.
const REDES = {
  "nota": "Snapshot para el panel. No incluye contraseña ni emails. Para actualizar las cifras, sustituye este objeto (y rangos, actualizado y paneles_al si cambió el periodo) y despliega. El panel no consulta las plataformas.",
  "actualizado": "2026-12-01",
  "zona": "Europe/Madrid",
  "paneles_al": "2026-11-30",
  "rangos": {
    "instagram_actividad_30": "30 días hasta el 30 nov 2026",
    "instagram_actividad_90": "90 días hasta el 30 nov 2026",
    "tiktok": "28 días hasta el 30 nov 2026",
    "tiktok_365": "365 días hasta el 30 nov 2026",
    "youtube": "2 – 29 nov 2026",
    "spotify": "1 – 28 nov 2026",
    "apple_4s": "4 semanas hasta el 30 nov 2026",
    "apple_ytd": "año 2026 hasta el 30 nov 2026",
    "apple_historico": "histórico hasta el 30 nov 2026"
  },
  "instagram": {
    "seguidores_mbs": 1322,
    "seguidores_insights_30nov": 1323,
    "vistas_30d": 7761,
    "vistas_90d": 17060,
    "alcance_30d": 1324,
    "alcance_90d": 2037,
    "cuentas_interactuaron_30d": 292,
    "cuentas_interactuaron_90d": 418,
    "interacciones_30d": 479,
    "interacciones_90d": 1250,
    "visitas_perfil_30d": 133,
    "visitas_perfil_90d": 461,
    "toques_enlace_30d": 3,
    "toques_enlace_90d": 7,
    "vistas_no_seguidores_30d_pct": 59,
    "top": "Reel 1 nov: 1,4 mil vistas, 124 interacciones",
    "mbs_rango": "Total 1 nov 2023 – 30 nov 2026",
    "genero": {
      "hombres": 66.7,
      "mujeres": 33.3
    },
    "edad_h_m": {
      "18-24": [
        2.7,
        1.2
      ],
      "25-34": [
        32.1,
        19.4
      ],
      "35-44": [
        25.5,
        9
      ],
      "45-54": [
        4.7,
        2.3
      ],
      "55-64": [
        1.1,
        1.1
      ],
      "65+": [
        0.6,
        0.3
      ]
    },
    "ciudades_pct": [
      [
        "Caracas",
        13
      ],
      [
        "Barcelona",
        7
      ],
      [
        "Buenos Aires",
        4.5
      ],
      [
        "Madrid",
        3.1
      ],
      [
        "Lloret de Mar",
        2.6
      ],
      [
        "Ciudad de México",
        1.7
      ],
      [
        "Santiago de Chile",
        1.5
      ],
      [
        "Guatire",
        1.4
      ],
      [
        "Valencia, Carabobo",
        1.3
      ],
      [
        "Barquisimeto",
        1.3
      ]
    ],
    "paises_pct": [
      [
        "Venezuela",
        29.5
      ],
      [
        "Argentina",
        29.3
      ],
      [
        "España",
        22.8
      ],
      [
        "EE. UU.",
        3.7
      ],
      [
        "México",
        3.5
      ],
      [
        "Colombia",
        1.7
      ],
      [
        "Chile",
        1.7
      ],
      [
        "Perú",
        1.1
      ],
      [
        "Reino Unido",
        0.9
      ],
      [
        "Francia",
        0.7
      ]
    ]
  },
  "tiktok_28d": {
    "vistas": 2900,
    "vistas_pct": 874,
    "visitas_perfil": 19,
    "likes": 59,
    "comentarios": 8,
    "compartidos": 14,
    "seguidores": 338,
    "top": "[SER] ensayando y montando cosas nuevas: 2,8 mil",
    "paises_seguidores_pct": [
      [
        "España",
        46.4
      ],
      [
        "Venezuela",
        13.6
      ],
      [
        "Rumanía",
        4.2
      ],
      [
        "EE. UU.",
        3
      ]
    ],
    "edad_25_34_pct": 44.5,
    "mujeres_pct": 51,
    "for_you_pct": 88.9,
    "vistas_365d": 9600
  },
  "youtube_2_29_nov": {
    "vistas": 120,
    "vistas_pct": 3,
    "horas": 1,
    "audiencia_mensual": 64,
    "suscriptores": 1918,
    "suscriptores_cambio": -2,
    "top": [
      [
        "FALTA POCO",
        11
      ],
      [
        "YO QUISIERA",
        10
      ],
      [
        "¿Qué quieres de mí?",
        9
      ],
      [
        "Monotonía",
        7
      ],
      [
        "NO HICE NADA",
        6
      ]
    ],
    "shorts": [
      [
        "Mia cover",
        12
      ],
      [
        "Pido ensayo",
        8
      ]
    ],
    "geo": "Venezuela 32,5%",
    "trafico": "playlists 38,3%, búsqueda 29,2%, páginas del canal 10,8%"
  },
  "spotify_1_28_nov": {
    "oyentes": 10,
    "oyentes_pct": -44.4,
    "streams": 14,
    "streams_pct": -68.9,
    "activos": 9,
    "nuevos": 2,
    "saves": 0,
    "playlist_adds": 0,
    "seguidores": 247,
    "pais": "España 6",
    "canciones": [
      [
        "NO HICE NADA",
        6
      ],
      [
        "Algo Más",
        3
      ],
      [
        "PIDO",
        2
      ],
      [
        "Intenso",
        2
      ],
      [
        "TE PERDÍ",
        1
      ]
    ]
  },
  "apple_music": {
    "plays_4s": 26,
    "plays_4s_pct": -37,
    "ciudades_4s": [
      [
        "Barcelona",
        24
      ],
      [
        "Buenos Aires",
        1
      ],
      [
        "Valencia",
        1
      ]
    ],
    "plays_historico": 362,
    "shazams": 21,
    "radio": 33,
    "compras": 0,
    "paises_historico": [
      [
        "España",
        169
      ],
      [
        "México",
        90
      ],
      [
        "EE. UU.",
        62
      ],
      [
        "Rep. Dominicana",
        22
      ],
      [
        "Guatemala",
        3
      ]
    ],
    "ciudades_historico": [
      [
        "Barcelona",
        79
      ],
      [
        "Ecatepec",
        42
      ],
      [
        "Madrid",
        22
      ],
      [
        "San Francisco",
        22
      ],
      [
        "Santo Domingo",
        22
      ]
    ],
    "ytd_plays": 185,
    "ytd_pct": 147,
    "ytd_canciones": [
      [
        "PIDO",
        41
      ],
      [
        "NO HICE NADA",
        18
      ],
      [
        "FALTA POCO",
        16
      ],
      [
        "YO QUISIERA",
        15
      ]
    ],
    "genero_historico": {
      "hombres": 271,
      "mujeres": 31
    }
  }
};

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export default async function handler(req) {
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const password = process.env.PANEL_PASSWORD;
  if (!password) {
    return json({ error: 'Faltan variables en Vercel: PANEL_PASSWORD.', faltan: ['PANEL_PASSWORD'] }, 500);
  }

  const dada = req.headers.get('x-panel-key') || '';
  if (!safeEqual(dada, password)) return json({ error: 'Clave incorrecta.' }, 401);

  return json(REDES);
}
