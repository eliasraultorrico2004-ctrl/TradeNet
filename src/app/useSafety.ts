/**
 * src/app/useSafety.ts
 * Factoría del servicio de seguridad usando el cliente compartido. Las reglas de acceso y las decisiones administrativas se verifican en PostgreSQL.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { getSupabase } from "../lib/supabase/client";
import { createSafetyService } from "../lib/supabase/safety";
/** Construye el servicio de seguridad con la sesión vigente del cliente compartido. */
export const safetyService = () => createSafetyService(getSupabase());
