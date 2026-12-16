/**
 * scripts/check-supabase.mjs
 * Comprobación de conexión, catálogo y permisos anónimos del proyecto real. Los intentos de operaciones privadas deben rechazarse antes de escribir.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { createClient } from "@supabase/supabase-js";
import { readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { readSupabaseConfiguration } from "../src/lib/supabase/configuration.ts";
import { createProductService } from "../src/lib/supabase/products.ts";

let local = {};
try {
  local = parseEnv(
    await readFile(new URL("../.env.local", import.meta.url), "utf8"),
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const configuration = readSupabaseConfiguration({ ...local, ...process.env });
if (configuration.status !== "ready") {
  console.error(configuration.message);
  process.exitCode = 1;
} else {
  try {
    const client = createClient(
      configuration.url,
      configuration.publishableKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );
    const settings = await fetch(`${configuration.url}/auth/v1/settings`, {
      headers: { apikey: configuration.publishableKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!settings.ok) throw new Error(`Auth respondió HTTP ${settings.status}`);
    const authSettings = await settings.json();
    const [categories, cities, products, privateMessages, privateSchema] =
      await Promise.all([
        client
          .from("categories")
          .select("id,name,sort_order")
          .order("sort_order"),
        client.from("cities").select("id,name,country_code"),
        client
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("status", "activa")
          .is("deleted_at", null)
          .is("hidden_at", null),
        client.from("messages").select("id").limit(1),
        client
          .schema("tradenet_private")
          .from("admins")
          .select("user_id")
          .limit(1),
      ]);
    for (const result of [categories, cities, products])
      if (result.error)
        throw new Error(`${result.error.code}: ${result.error.message}`);
    if (categories.data.length !== 6 || cities.data.length !== 10)
      throw new Error(
        "La estructura inicial no coincide: revisa las migraciones.",
      );
    if (!privateMessages.error || privateMessages.error.code !== "42501")
      throw new Error(
        "El acceso anónimo a mensajes no fue rechazado como se esperaba.",
      );
    if (!privateSchema.error || privateSchema.error.code !== "PGRST106")
      throw new Error(
        "El esquema privado debe quedar fuera de la API pública.",
      );
    const searched = await createProductService(client).catalog(
      new URLSearchParams({
        q: "comprobación catálogo",
        orden: "precio-asc",
        min: "0",
        pagina: "1",
      }),
    );
    const anonymousSave = await client.rpc("save_product_details", {
      p_product_id: "00000000-0000-4000-8000-000000000000",
      p_title: "Comprobación de permisos",
      p_description:
        "Solicitud que debe ser rechazada por los permisos antes de escribir.",
      p_category_id: "otros",
      p_city_id: "la-paz",
      p_price: 1,
      p_condition: "Usado",
      p_paths: [],
      p_status: "borrador",
      p_expected_updated_at: new Date(0).toISOString(),
    });
    if (anonymousSave.error?.code !== "42501")
      throw new Error(
        "La operación de guardado no rechazó al visitante como se esperaba.",
      );
    const [anonymousFavorites, anonymousHistory] = await Promise.all([
      client.from("favorites").select("product_id").limit(1),
      client.rpc("list_conversation_messages", {
        p_conversation_id: "00000000-0000-4000-8000-000000000000",
      }),
    ]);
    if (
      anonymousFavorites.error?.code !== "42501" ||
      anonymousHistory.error?.code !== "42501"
    )
      throw new Error(
        "Los favoritos y el historial deben rechazar el acceso anónimo.",
      );
    const report = {
      checkedAt: new Date().toISOString(),
      projectUrl: configuration.url,
      auth: "ok",
      authSettings: {
        emailEnabled: authSettings.external?.email === true,
        confirmationRequired: authSettings.mailer_autoconfirm === false,
        signupEnabled: authSettings.disable_signup === false,
      },
      categories: categories.data.length,
      cities: cities.data.length,
      activeProducts: products.count,
      anonymousMessages: "denied",
      privateSchema: "not-exposed",
      credentialsPrinted: false,
      catalogSearch: "ok",
      searchResults: searched.count,
      anonymousProductSave: "denied",
      anonymousFavorites: "denied",
      anonymousMessageHistory: "denied",
    };
    console.log(JSON.stringify(report, null, 2));
    if (process.argv.includes("--report"))
      await writeFile(
        new URL("../docs/fase-4-verificacion.json", import.meta.url),
        JSON.stringify(report, null, 2) + "\n",
      );
    if (process.argv.includes("--report-phase6"))
      await writeFile(
        new URL("../docs/fase-6-verificacion.json", import.meta.url),
        JSON.stringify(report, null, 2) + "\n",
      );
    if (process.argv.includes("--report-phase7"))
      await writeFile(
        new URL("../docs/fase-7-verificacion.json", import.meta.url),
        JSON.stringify(report, null, 2) + "\n",
      );
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "No se pudo comprobar Supabase.",
    );
    process.exitCode = 1;
  }
}
