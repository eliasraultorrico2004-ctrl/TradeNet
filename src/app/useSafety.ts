import { getSupabase } from "../lib/supabase/client";
import { createSafetyService } from "../lib/supabase/safety";
export const safetyService = () => createSafetyService(getSupabase());
