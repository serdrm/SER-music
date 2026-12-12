-- Muro de SER (ser-music.com) y consentimiento de la lista.
--
-- Sergio: esto NO se ha ejecutado. Hay que pegarlo en el SQL Editor
-- del proyecto Supabase «ser-music» y darle a Run, una sola vez.
-- No hace falta crear variables nuevas en Vercel.
-- Opcional, si quieres rotar la sal del hash de IP: MURO_IP_SALT.
--
-- Qué hace:
--   1. Guarda la hora del consentimiento en `suscriptores`.
--   2. Crea `dibujos` (trazos del muro), `dibujo_reportes` y `muro_eventos`
--      (límites por IP/correo). Las tres quedan cerradas a anon/authenticated:
--      solo las toca la API con la service key.
--
-- Después de ejecutarlo, /muro puede fijar dibujos y /panel muestra la cola.

comment on table public.suscriptores is
  'Altas de la lista de novedades de SER (CICLOS) desde ser-music.com';

alter table public.suscriptores
  add column if not exists consentimiento_en timestamptz,
  add column if not exists confirmado_en timestamptz;

comment on column public.suscriptores.consentimiento_en is
  'Momento en que la persona marcó el consentimiento para usar su correo.';
comment on column public.suscriptores.confirmado_en is
  'Doble opt-in. Solo se rellena cuando el alta llega desde el muro.';

create table if not exists public.dibujos (
  id uuid primary key default gen_random_uuid(),
  trazos jsonb not null,
  estado text not null default 'pendiente_correo',
  email text not null,
  consentimiento_en timestamptz not null,
  token_hash text,
  token_expira timestamptz,
  confirmado_en timestamptz,
  ip_hash text,
  reportes integer not null default 0,
  creado_en timestamptz not null default now(),
  moderado_en timestamptz,
  constraint dibujos_estado_chk check (
    estado in ('pendiente_correo', 'en_cola', 'aprobado', 'rechazado', 'reportado')
  ),
  constraint dibujos_trazos_tamano_chk check (octet_length(trazos::text) <= 80000),
  constraint dibujos_email_chk check (
    char_length(email) between 6 and 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  constraint dibujos_reportes_chk check (reportes >= 0)
);

comment on table public.dibujos is
  'Trazos del muro. pendiente_correo hasta el doble opt-in; en_cola hasta moderar; aprobado es público.';

create index if not exists dibujos_publicos_idx
  on public.dibujos (creado_en desc)
  where estado = 'aprobado';

create index if not exists dibujos_cola_idx
  on public.dibujos (creado_en desc)
  where estado in ('en_cola', 'reportado');

create index if not exists dibujos_email_creado_idx
  on public.dibujos (email, creado_en desc);

create index if not exists dibujos_ip_creado_idx
  on public.dibujos (ip_hash, creado_en desc);

create unique index if not exists dibujos_token_hash_idx
  on public.dibujos (token_hash)
  where token_hash is not null;

create table if not exists public.dibujo_reportes (
  id bigint generated always as identity primary key,
  dibujo_id uuid not null references public.dibujos (id) on delete cascade,
  motivo text,
  ip_hash text not null,
  creado_en timestamptz not null default now(),
  constraint dibujo_reportes_motivo_chk check (motivo is null or char_length(motivo) <= 280)
);

create unique index if not exists dibujo_reportes_unico_idx
  on public.dibujo_reportes (dibujo_id, ip_hash);

create index if not exists dibujo_reportes_ip_idx
  on public.dibujo_reportes (ip_hash, creado_en desc);

create table if not exists public.muro_eventos (
  id bigint generated always as identity primary key,
  clave text not null,
  tipo text not null,
  creado_en timestamptz not null default now(),
  constraint muro_eventos_tipo_chk check (tipo in ('pin', 'reporte')),
  constraint muro_eventos_clave_chk check (char_length(clave) between 3 and 200)
);

create index if not exists muro_eventos_busca_idx
  on public.muro_eventos (tipo, clave, creado_en desc);

alter table public.dibujos enable row level security;
alter table public.dibujo_reportes enable row level security;
alter table public.muro_eventos enable row level security;

revoke all on table public.dibujos from anon, authenticated;
revoke all on table public.dibujo_reportes from anon, authenticated;
revoke all on table public.muro_eventos from anon, authenticated;

grant select, insert, update, delete on table public.dibujos to service_role;
grant select, insert, update, delete on table public.dibujo_reportes to service_role;
grant select, insert, update, delete on table public.muro_eventos to service_role;
grant usage, select on all sequences in schema public to service_role;
