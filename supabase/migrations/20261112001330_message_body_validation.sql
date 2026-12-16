-- supabase/migrations/20261112001330_message_body_validation.sql
-- Valida también peticiones directas a la API: máximo almacenado de 2.000 caracteres y al menos un carácter no blanco.
-- Historial aplicado: los comentarios son explicativos; los cambios de comportamiento requieren otra migración.
-- Guía completa: docs/guia-codigo/README.md.

-- Bound the stored body itself, including whitespace, for direct Data API calls.
alter table public.messages add constraint messages_body_content
  check (char_length(body) between 1 and 2000 and body ~ '[^[:space:]]');
