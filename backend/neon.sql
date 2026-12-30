-- Ejecutar una vez en el editor SQL de la base de datos de Neon.
CREATE TABLE IF NOT EXISTS pasillo_diario (
  perfil text NOT NULL,
  entrada text NOT NULL,
  desbloqueado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (perfil, entrada)
);
