/**
 * scripts/helpers/safety-fixture.mjs
 * Extensión del entorno local con reportes, bloqueos y administración sintética. Solo sirve para QA; no otorga privilegios en producción.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
// UI-only synthetic state. PostgreSQL authorization is tested separately.
import { createSocialFixture } from "./social-fixture.mjs";
/** Extiende el chat local con bloqueos, reportes y estado administrativo de prueba. */
export function createSafetyFixture() {
  const base = createSocialFixture();
  const blocks = new Map();
  const reports = new Map();
  const restrictions = new Map();
  const events = [];
  /** Serializa una respuesta HTTP del fixture con estado y cabeceras que espera el SDK real. */
  const reply = (data, status = 200, count) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        "content-type": "application/json",
        ...(count === undefined ? {} : { "content-range": `0-19/${count}` }),
      },
    });
  /** Devuelve el rechazo de acceso del transporte simulado. */
  const deny = () => reply({ code: "42501", message: "Fixture denial" }, 403);
  /** Enruta la petición del SDK a los endpoints sintéticos del fixture y aplica sus fallos de prueba. */
  const fetch = async (input, options = {}) => {
    const url = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
    );
    const method = options.method ?? "GET";
    let body = options.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {}
    }
    let user;
    try {
      user = JSON.parse(
        Buffer.from(
          new Headers(options.headers).get("authorization").split(".")[1],
          "base64url",
        ).toString(),
      ).sub;
    } catch {}
    const admin = user === base.firstUserId;
    /** Consulta si el usuario actual tiene un bloqueo visible para ese objetivo. */
    const blocked = (a, b) =>
      blocks.has(`${a}:${b}`) ||
      blocks.has(`${b}:${a}`) ||
      restrictions.has(a) ||
      restrictions.has(b);
    if (url.pathname === "/rest/v1/rpc/account_safety_status") {
      return user
        ? reply({ suspended: restrictions.has(user), admin })
        : deny();
    }
    if (url.pathname === "/rest/v1/rpc/image_usage") {
      return reply({
        files: base.files.size,
        bytes: base.files.size * 100,
        max_files: 100,
        max_bytes: 104857600,
      });
    }
    if (url.pathname === "/rest/v1/rpc/contact_status") {
      return reply(!!user && !blocked(user, body.p_other));
    }
    if (url.pathname === "/rest/v1/user_blocks") {
      if (!user) return deny();
      const target = url.searchParams.get("blocked_id")?.replace(/^eq\./, "");
      if (method === "POST") {
        blocks.set(`${user}:${body.blocked_id}`, {
          blocker_id: user,
          blocked_id: body.blocked_id,
          created_at: new Date().toISOString(),
        });
        return reply(null);
      }
      if (method === "DELETE") {
        blocks.delete(`${user}:${target}`);
        return reply(null);
      }
      return reply(
        [...blocks.values()].filter(
          (row) =>
            row.blocker_id === user && (!target || row.blocked_id === target),
        ),
      );
    }
    if (
      url.pathname === "/rest/v1/profiles" &&
      url.searchParams.get("id")?.startsWith("in.")
    )
      return reply([...base.profiles.values()]);
    if (url.pathname === "/rest/v1/rpc/submit_safety_report") {
      const target =
        body.p_type === "product"
          ? base.products.get(body.p_target)
          : base.messages.get(body.p_target);
      if (!user || !target) return deny();
      const id = crypto.randomUUID();
      reports.set(id, {
        id,
        reporter_id: user,
        target_type: body.p_type,
        target_id: body.p_target,
        subject_id: target.seller_id ?? target.sender_id,
        reason: body.p_reason,
        detail: body.p_detail,
        evidence:
          body.p_type === "product"
            ? { title: target.title, description: target.description }
            : { body: target.body },
        status: "pending",
        created_at: new Date().toISOString(),
      });
      return reply(id);
    }
    if (url.pathname === "/rest/v1/safety_reports") {
      const rows = [...reports.values()].filter(
        (r) =>
          (admin || r.reporter_id === user) &&
          (!url.searchParams.has("status") ||
            `eq.${r.status}` === url.searchParams.get("status")),
      );
      return reply(
        rows.slice(
          Number(url.searchParams.get("offset") ?? 0),
          Number(url.searchParams.get("offset") ?? 0) + 20,
        ),
        200,
        rows.length,
      );
    }
    if (url.pathname === "/rest/v1/rpc/safety_admin_overview") {
      return admin
        ? reply({
            accounts: [...restrictions].map(([user_id, reason]) => ({
              user_id,
              reason,
              display_name: base.profiles.get(user_id)?.display_name,
            })),
            products: [...base.products.values()].filter((p) => p.hidden_at),
            events,
          })
        : deny();
    }
    if (url.pathname === "/rest/v1/rpc/resolve_safety_report") {
      if (!admin) return deny();
      const report = reports.get(body.p_report);
      if (!report) return deny();
      report.status = body.p_action;
      if (body.p_action === "suspended") {
        restrictions.set(report.subject_id, body.p_reason);
      }
      if (body.p_action === "hidden") {
        const p = base.products.get(report.target_id);
        p.hidden_at = new Date().toISOString();
        p.hidden_reason = body.p_reason;
      }
      events.push({
        action: body.p_action,
        reason: body.p_reason,
        created_at: new Date().toISOString(),
      });
      return reply(null);
    }
    if (url.pathname === "/rest/v1/rpc/restrict_account") {
      if (!admin) return deny();
      if (body.p_suspend) restrictions.set(body.p_user, body.p_reason);
      else restrictions.delete(body.p_user);
      return reply(null);
    }
    if (url.pathname === "/rest/v1/rpc/restore_product") {
      if (!admin) return deny();
      base.products.get(body.p_product_id).hidden_at = null;
      return reply(null);
    }
    if (url.pathname === "/rest/v1/messages" && method === "POST") {
      const thread = base.conversations.get(body.conversation_id);
      if (thread && blocked(thread.buyer_id, thread.seller_id)) return deny();
    }
    return base.fetch(input, options);
  };
  return { ...base, fetch, blocks, reports, restrictions, events };
}
