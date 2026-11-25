// In-memory HTTP contract only; actual PostgreSQL policies run in test-database.mjs.
import { createProductFixture } from "./product-fixture.mjs";

export function createSocialFixture() {
  const base = createProductFixture();
  const favorites = new Map();
  const conversations = new Map();
  const messages = new Map();
  const requests = [];
  const failure = Object.assign(base.failure, {
    socialRead: false,
    messageWrite: false,
    lostResponse: false,
    recoverRead: false,
    conversationRace: false,
  });
  let clock = Date.now();
  const now = () => new Date(++clock).toISOString();
  const reply = (data, status = 200, count) =>
    new Response(data === undefined ? null : JSON.stringify(data), {
      status,
      headers: {
        "content-type": "application/json",
        "x-supabase-api-version": "2024-01-01",
        ...(count === undefined
          ? {}
          : { "content-range": `0-${Math.max(0, count - 1)}/${count}` }),
      },
    });
  const error = (code = "42501", status = 403) =>
    reply({ code, message: "isolated social fixture rejection" }, status);
  const confirmed = (id) => !!base.users.get(id)?.email_confirmed_at;
  const participant = (conversation, id) =>
    conversation &&
    confirmed(id) &&
    [conversation.buyer_id, conversation.seller_id].includes(id);
  const available = (p) =>
    p && p.status === "activa" && !p.hidden_at && !p.deleted_at;
  const joinProduct = (p, id) =>
    !p || (!available(p) && p.status !== "vendida" && p.seller_id !== id)
      ? null
      : {
          ...p,
          product_images: [...base.images.values()].filter(
            (i) => i.product_id === p.id,
          ),
          cities: base.cities.find((c) => c.id === p.city_id),
          categories: base.categories.find((c) => c.id === p.category_id),
          profiles: base.profiles.get(p.seller_id),
        };
  const joinConversation = (c, id) => ({
    ...c,
    buyer: base.profiles.get(c.buyer_id),
    seller: base.profiles.get(c.seller_id),
    products: joinProduct(base.products.get(c.product_id), id),
  });
  const compare = (a, b) =>
    a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
  const addConversation = (product, buyerId = base.firstUserId) => {
    const c = {
      id: crypto.randomUUID(),
      product_id: product.id,
      buyer_id: buyerId,
      seller_id: product.seller_id,
      product_title_snapshot: product.title,
      created_at: now(),
      updated_at: now(),
    };
    conversations.set(c.id, c);
    return c;
  };
  const addMessage = (c, fields = {}) => {
    const m = {
      id: crypto.randomUUID(),
      conversation_id: c.id,
      sender_id: c.buyer_id,
      body: "Mensaje de prueba",
      client_nonce: crypto.randomUUID(),
      created_at: now(),
      ...fields,
    };
    messages.set(m.id, m);
    c.updated_at = m.created_at;
    return m;
  };
  function filter(rows, params) {
    return rows.filter((row) =>
      [...params].every(([key, value]) => {
        if (value.startsWith("eq.")) return String(row[key]) === value.slice(3);
        if (value.startsWith("in.("))
          return value.slice(4, -1).split(",").includes(row[key]);
        return true;
      }),
    );
  }
  function collection(rows, url, headers) {
    const params = url.searchParams;
    const orders = (params.get("order") ?? "").split(",").filter(Boolean);
    rows.sort((a, b) => {
      for (const order of orders) {
        const [key, dir] = order.split(".");
        const delta = String(a[key]).localeCompare(String(b[key]));
        if (delta) return dir === "desc" ? -delta : delta;
      }
      return 0;
    });
    const count = rows.length;
    const offset = Number(params.get("offset") ?? 0);
    rows = rows.slice(offset, offset + Number(params.get("limit") ?? 1000));
    if (headers.get("accept")?.includes("vnd.pgrst.object"))
      return rows.length === 1 ? reply(rows[0]) : error("PGRST116", 406);
    return reply(rows, 200, count);
  }
  async function fetchFixture(input, options = {}) {
    const url = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
    );
    if (
      ![
        "/rest/v1/favorites",
        "/rest/v1/conversations",
        "/rest/v1/messages",
        "/rest/v1/rpc/list_conversation_messages",
      ].includes(url.pathname)
    )
      return base.fetch(input, options);
    const headers = new Headers(options.headers);
    const method = options.method ?? "GET";
    const body =
      typeof options.body === "string"
        ? JSON.parse(options.body)
        : options.body;
    let id;
    try {
      id = JSON.parse(
        Buffer.from(
          headers.get("authorization").split(".")[1],
          "base64url",
        ).toString(),
      ).sub;
    } catch {}
    requests.push({ url, headers, method, body });
    if (!confirmed(id)) return error();
    if (
      failure.socialRead &&
      (method === "GET" || url.pathname.includes("/rpc/"))
    )
      return error("offline", 503);
    if (url.pathname.endsWith("/favorites")) {
      if (method === "POST") {
        if (!available(base.products.get(body.product_id))) return error();
        const key = `${id}:${body.product_id}`;
        if (favorites.has(key)) return error("23505", 409);
        favorites.set(key, {
          user_id: id,
          product_id: body.product_id,
          created_at: now(),
        });
        return reply(undefined, 201);
      }
      let rows = filter(
        [...favorites.values()].filter((f) => f.user_id === id),
        url.searchParams,
      );
      if (method === "DELETE") {
        for (const row of rows) favorites.delete(`${id}:${row.product_id}`);
        return reply(undefined, 204);
      }
      rows = rows.map((row) => ({
        ...row,
        products: joinProduct(base.products.get(row.product_id), id),
      }));
      return collection(rows, url, headers);
    }
    if (url.pathname.endsWith("/conversations")) {
      if (method === "POST") {
        const p = base.products.get(body.product_id);
        if (!available(p) || p.seller_id === id) return error();
        if (failure.conversationRace) {
          failure.conversationRace = false;
          addConversation(p, id);
          return error("23505", 409);
        }
        if (
          [...conversations.values()].some(
            (c) => c.product_id === p.id && c.buyer_id === id,
          )
        )
          return error("23505", 409);
        return reply({ id: addConversation(p, id).id }, 201);
      }
      const rows = filter(
        [...conversations.values()].filter((c) => participant(c, id)),
        url.searchParams,
      ).map((c) => joinConversation(c, id));
      return collection(rows, url, headers);
    }
    if (url.pathname.endsWith("/list_conversation_messages")) {
      const c = conversations.get(body.p_conversation_id);
      if (!participant(c, id)) return reply([]);
      let rows = [...messages.values()].filter(
        (m) => m.conversation_id === c.id,
      );
      if (body.p_cursor_at && body.p_cursor_id) {
        const cursor = { created_at: body.p_cursor_at, id: body.p_cursor_id };
        rows = rows.filter((m) =>
          body.p_direction === "newer"
            ? compare(m, cursor) > 0
            : compare(m, cursor) < 0,
        );
      }
      rows.sort(compare);
      if (body.p_direction !== "newer") rows.reverse();
      return reply(rows.slice(0, body.p_limit ?? 51));
    }
    if (method === "POST") {
      if (failure.messageWrite) return error("offline", 503);
      const c = conversations.get(body.conversation_id);
      if (!participant(c, id)) return error();
      if (!body.body.trim() || [...body.body.trim()].length > 2000)
        return error("23514", 400);
      if (
        [...messages.values()].some(
          (m) => m.sender_id === id && m.client_nonce === body.client_nonce,
        )
      )
        return error("23505", 409);
      const m = addMessage(c, {
        body: body.body,
        sender_id: id,
        client_nonce: body.client_nonce,
      });
      if (failure.lostResponse) {
        failure.lostResponse = false;
        return error("lost_response", 503);
      }
      return reply(m, 201);
    }
    if (failure.recoverRead) return error("offline", 503);
    return collection(
      filter(
        [...messages.values()].filter((m) =>
          participant(conversations.get(m.conversation_id), id),
        ),
        url.searchParams,
      ),
      url,
      headers,
    );
  }
  return {
    ...base,
    fetch: fetchFixture,
    favorites,
    conversations,
    messages,
    requests,
    failure,
    addConversation,
    addMessage,
  };
}
