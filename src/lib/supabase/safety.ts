import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type SafetyReport =
  Database["public"]["Tables"]["safety_reports"]["Row"];
export type SafetyStatus = { suspended: boolean; admin: boolean };
export type SafetyOverview = {
  accounts: { user_id: string; display_name: string; reason: string }[];
  products: { id: string; title: string; hidden_reason: string }[];
  events: {
    actor_id: string;
    target_id: string;
    action: string;
    reason: string;
    created_at: string;
  }[];
};
export function createSafetyService(client: SupabaseClient<Database>) {
  return {
    async status(): Promise<SafetyStatus> {
      const { data, error } = await client.rpc("account_safety_status");
      if (error) throw error;
      const status = data as unknown as SafetyStatus;
      if (
        typeof status?.suspended !== "boolean" ||
        typeof status.admin !== "boolean"
      ) throw new Error("Estado no disponible");
      return status;
    },
    async report(
      type: "product" | "message",
      id: string,
      reason: string,
      detail: string,
    ) {
      const { data, error } = await client.rpc("submit_safety_report", {
        p_type: type,
        p_target: id,
        p_reason: reason,
        p_detail: detail.trim(),
      });
      if (error) throw error;
      return data;
    },
    async block(id: string, blocked: boolean) {
      const { data, error } = await client.auth.getUser();
      if (error || !data.user) {
        throw error ?? new Error("Ingresa para continuar");
      }
      const result = blocked
        ? await client.from("user_blocks").insert({ blocked_id: id })
        : await client.from("user_blocks").delete().eq(
          "blocker_id",
          data.user.id,
        ).eq("blocked_id", id);
      if (result.error && !(blocked && result.error.code === "23505")) {
        throw result.error;
      }
    },
    async blocked(id: string) {
      const { data, error } = await client.from("user_blocks").select(
        "blocked_id",
      ).eq("blocked_id", id).maybeSingle();
      if (error) throw error;
      return !!data;
    },
    async contact(id: string) {
      const { data, error } = await client.rpc("contact_status", {
        p_other: id,
      });
      if (error) throw error;
      return data;
    },
    async blocks() {
      const { data, error } = await client.from("user_blocks").select(
        "blocked_id,created_at",
      ).order("created_at", { ascending: false });
      if (error) throw error;
      if (!data.length) return [];
      const profiles = await client.from("profiles").select("id,display_name")
        .in("id", data.map((row) => row.blocked_id));
      if (profiles.error) throw profiles.error;
      return data.map((row) => ({
        ...row,
        name:
          profiles.data.find((p) => p.id === row.blocked_id)?.display_name ??
            "Usuario de TradeNet",
      }));
    },
    async reports(page: number, status: string) {
      let query = client.from("safety_reports").select("*", { count: "exact" });
      if (status !== "all") query = query.eq("status", status);
      const { data, error, count } = await query.order("created_at", {
        ascending: false,
      }).order("id").range((page - 1) * 20, page * 20 - 1);
      if (error) throw error;
      const profiles = data.length
        ? await client.from("profiles").select("id,display_name").in("id", [
          ...new Set(data.map((r) => r.subject_id)),
        ])
        : { data: [], error: null };
      if (profiles.error) throw profiles.error;
      return {
        items: data.map((r) => ({
          ...r,
          subjectName:
            profiles.data.find((p) => p.id === r.subject_id)?.display_name ??
              "Usuario de TradeNet",
        })),
        count: count ?? 0,
      };
    },
    async resolve(id: string, action: string, reason: string) {
      const { error } = await client.rpc("resolve_safety_report", {
        p_report: id,
        p_action: action,
        p_reason: reason,
      });
      if (error) throw error;
    },
    async restrict(id: string, suspend: boolean, reason: string) {
      const { error } = await client.rpc("restrict_account", {
        p_user: id,
        p_suspend: suspend,
        p_reason: reason,
      });
      if (error) throw error;
    },
    async restore(id: string, reason: string) {
      const { error } = await client.rpc("restore_product", {
        p_product_id: id,
        p_reason: reason,
      });
      if (error) throw error;
    },
    async overview(): Promise<SafetyOverview> {
      const { data, error } = await client.rpc("safety_admin_overview");
      if (error) throw error;
      return data as unknown as SafetyOverview;
    },
    async usage() {
      const { data, error } = await client.rpc("image_usage");
      if (error) throw error;
      return data as {
        files: number;
        bytes: number;
        max_files: number;
        max_bytes: number;
      };
    },
  };
}
