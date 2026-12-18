-- Suscripciones públicas de alertas tempranas por zona y radio geográfico.
CREATE TABLE IF NOT EXISTS suscripciones_alertas (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  nombre_zona text NOT NULL,
  latitud double precision NOT NULL CHECK (latitud BETWEEN -90 AND 90),
  longitud double precision NOT NULL CHECK (longitud BETWEEN -180 AND 180),
  radio_km integer NOT NULL CHECK (radio_km BETWEEN 5 AND 1000),
  severidad_minima text NOT NULL DEFAULT 'high' CHECK (severidad_minima IN ('low','medium','high','critical')),
  tipos text[] NOT NULL DEFAULT '{}',
  email text,
  webhook_url text,
  unsubscribe_token text NOT NULL UNIQUE,
  estado text NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa','baja')),
  last_notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR webhook_url IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS suscripciones_activas_idx
  ON suscripciones_alertas(estado) WHERE estado = 'activa';

CREATE INDEX IF NOT EXISTS suscripciones_email_idx
  ON suscripciones_alertas(email) WHERE email IS NOT NULL AND estado = 'activa';

CREATE INDEX IF NOT EXISTS suscripciones_webhook_idx
  ON suscripciones_alertas(webhook_url) WHERE webhook_url IS NOT NULL AND estado = 'activa';

CREATE TABLE IF NOT EXISTS entregas_suscripcion (
  suscripcion_id text NOT NULL REFERENCES suscripciones_alertas(id) ON DELETE CASCADE,
  incidente_id text NOT NULL REFERENCES incidentes(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (suscripcion_id, incidente_id)
);
