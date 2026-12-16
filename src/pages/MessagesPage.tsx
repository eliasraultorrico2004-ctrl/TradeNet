/**
 * src/pages/MessagesPage.tsx
 * Bandeja y conversación privada. Separa la selección del hilo, historial y formulario; conserva el texto al fallar y evita duplicar un reintento.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, NavLink, useParams } from "react-router";
import { useAuth } from "../app/useAuth";
import { socialService, useSocialQuery } from "../app/useSocial";
import { useMessages } from "../app/useMessages";
import { useAvatarUrl } from "../app/useRemoteProfile";
import { availableProduct, socialError } from "../lib/supabase/social";
import type { Conversation } from "../lib/supabase/social";
import { Avatar, EmptyState, Notice, PageHeading } from "../components/Ui";
import { Pagination, ResourceState } from "../components/Listing";
import { Icon } from "../components/Icon";
import { BlockControl, ReportControl } from "../components/Safety";
import { safetyService } from "../app/useSafety";
import { SafeText } from "../components/SafeText";

/** Formatea fecha y hora del mensaje con el idioma de Bolivia. */
const dateTime = (value: string) =>
  new Intl.DateTimeFormat("es-BO", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
/** Elige al otro participante del hilo respecto de la sesión y presenta su nombre y avatar público. */
function Participant({ conversation }: { conversation: Conversation }) {
  const { session } = useAuth();
  const other =
    conversation.buyer_id === session?.user.id
      ? conversation.seller
      : conversation.buyer;
  const avatar = useAvatarUrl(other?.avatar_path);
  return (
    <>
      <Avatar
        name={other?.display_name ?? "Usuario de TradeNet"}
        src={avatar}
      />
      <div>
        <strong>{other?.display_name ?? "Usuario de TradeNet"}</strong>
        <span>{conversation.product_title_snapshot}</span>
      </div>
    </>
  );
}
/** Carga la bandeja paginada y monta el hilo seleccionado con una clave que incluye cuenta e ID. */
export function MessagesPage() {
  const { id } = useParams();
  const { session } = useAuth();
  const [page, setPage] = useState(1);
  const inbox = useSocialQuery(
    `inbox:${page}`,
    () => socialService().inbox(page),
    5000,
  );
  return (
    <>
      <PageHeading
        title="Las buenas compras empiezan conversando."
        description="Pregunta, conoce los detalles y acuerda tu próximo hallazgo."
      />
      <div className={`inbox ${id ? "inbox-selected" : ""}`}>
        <nav className="conversation-list" aria-label="Conversaciones">
          <p className="eyebrow">TU BANDEJA</p>
          <ResourceState {...inbox} />
          {inbox.data?.items.map((conversation) => (
            <NavLink to={`/mensajes/${conversation.id}`} key={conversation.id}>
              <Participant conversation={conversation} />
            </NavLink>
          ))}
          {inbox.data && !inbox.data.items.length && (
            <p className="helper-text">
              {page > 1
                ? "Esta página quedó vacía."
                : "Todavía no tienes conversaciones."}
            </p>
          )}
          {inbox.data && (
            <Pagination page={page} count={inbox.data.count} change={setPage} />
          )}
          {page > 1 && (
            <button className="subtle-button" onClick={() => setPage(1)}>
              Primera página
            </button>
          )}
        </nav>
        <section
          className="conversation-panel"
          aria-label="Conversación seleccionada"
        >
          {id ? (
            <SelectedConversation key={`${session?.user.id}:${id}`} id={id} />
          ) : (
            <EmptyState
              title="Cada hallazgo tiene una historia"
              description="Elige una conversación de tu bandeja o abre un producto y contacta al vendedor."
              action={
                <Link className="text-link" to="/explorar">
                  Explorar productos <Icon name="arrow" size={16} />
                </Link>
              }
            />
          )}
        </section>
      </div>
    </>
  );
}

/** Comprueba acceso al hilo antes de montar el chat y muestra un estado genérico si no está disponible. */
function SelectedConversation({ id }: { id: string }) {
  const resource = useSocialQuery(`conversation:${id}`, () =>
    socialService().conversation(id),
  );
  return (
    <>
      <Link className="text-link mobile-back" to="/mensajes">
        ← Bandeja
      </Link>
      <ResourceState {...resource} />
      {resource.data ? (
        <Chat conversation={resource.data} />
      ) : (
        !resource.loading &&
        !resource.error && (
          <EmptyState
            title="No encontramos esta conversación"
            description="El enlace no está disponible para tu cuenta. Revisa tu bandeja."
          />
        )
      )}
    </>
  );
}

/** Combina historial y formulario, conserva el nonce del intento y controla desplazamiento sin interrumpir la lectura de mensajes anteriores. */
function Chat({ conversation }: { conversation: Conversation }) {
  const { session } = useAuth();
  const history = useMessages(conversation.id);
  const otherId =
    conversation.buyer_id === session?.user.id
      ? conversation.seller_id
      : conversation.buyer_id;
  const contact = useSocialQuery(
    `chat-contact:${otherId}`,
    () => safetyService().contact(otherId),
    5000,
  );
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<{ text: string; nonce: string } | null>(null);
  // El nonce sobrevive al render y al error de red, para reconocer la escritura ya confirmada.
  const lock = useRef(false);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const list = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  // Solo desplazar al final cuando se estaba leyendo allí; al cargar anteriores se compensa la altura.
  const prepend = useRef<{ height: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (prepend.current && history.busy) return;
    if (prepend.current) {
      el.scrollTop =
        prepend.current.top + el.scrollHeight - prepend.current.height;
      prepend.current = null;
    } else if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [
    history.items[0]?.id,
    history.items.at(-1)?.id,
    history.items.length,
    history.busy,
  ]);
  /** Recorta texto, reutiliza el nonce si se reintenta el mismo envío y limpia el formulario únicamente después de confirmar su persistencia. */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !draft.trim() || contact.data !== true) return;
    const text = draft.trim();
    if (!pending.current || pending.current.text !== text)
      pending.current = { text, nonce: crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const message = await socialService().send(
        conversation.id,
        text,
        pending.current.nonce,
      );
      if (mounted.current) {
        atBottom.current = true;
        history.add(message);
        setDraft("");
        pending.current = null;
      }
    } catch (cause) {
      if (mounted.current) setError(socialError(cause));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const product = conversation.products;
  return (
    <>
      <header className="conversation-heading">
        <div className="seller-card">
          <Participant conversation={conversation} />
        </div>
        <p className="helper-text">
          Se actualiza cada 5 segundos mientras esta pestaña esté visible.
        </p>
      </header>
      <div className="conversation-product">
        {availableProduct(product) && product ? (
          <Link to={`/productos/${product.id}`}>
            {product.title}
            <Icon name="arrow" size={14} />
          </Link>
        ) : (
          <span>Publicación no disponible · Puedes seguir conversando.</span>
        )}
      </div>
      <p className="chat-security-tip">
        Cuida tu cuenta: no compartas contraseñas ni códigos. Revisa el dominio
        antes de abrir un enlace y reporta solicitudes sospechosas.
      </p>
      <ResourceState
        loading={history.loading}
        error={history.error}
        reload={history.reload}
      />
      <div
        className="message-history"
        ref={list}
        role="log"
        aria-label="Historial de mensajes"
        aria-live="polite"
        aria-relevant="additions text"
        onScroll={() => {
          const el = list.current;
          if (el)
            atBottom.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 65;
        }}
      >
        {history.older && (
          <button
            className="subtle-button"
            type="button"
            disabled={history.busy}
            onClick={() => {
              if (list.current)
                prepend.current = {
                  height: list.current.scrollHeight,
                  top: list.current.scrollTop,
                };
              history.loadOlder();
            }}
          >
            Cargar mensajes anteriores
          </button>
        )}
        {history.items.map((message) => (
          <div
            className={`message-bubble ${message.sender_id === session?.user.id ? "mine" : ""}`}
            key={message.id}
          >
            <p>
              <SafeText>{message.body}</SafeText>
            </p>
            {message.sender_id !== session?.user.id && (
              <ReportControl type="message" id={message.id} />
            )}
            <time dateTime={message.created_at}>
              {dateTime(message.created_at)}
            </time>
          </div>
        ))}
        {!history.loading && !history.error && !history.items.length && (
          <p className="message-invitation">
            Saluda y pregunta lo que necesitas saber sobre el producto.
          </p>
        )}
      </div>
      {error && (
        <Notice error>
          {error} Vuelve a enviar el mismo texto para reintentar.
        </Notice>
      )}
      <BlockControl id={otherId} onChange={contact.reload} />
      {contact.data === false && (
        <Notice>
          El contacto no está disponible. Puedes consultar el historial y
          reportar mensajes.
        </Notice>
      )}
      {contact.error && (
        <Notice error>
          No pudimos verificar el contacto.{" "}
          <button className="subtle-button" onClick={contact.reload}>
            Reintentar
          </button>
        </Notice>
      )}
      <form className="message-composer" onSubmit={submit}>
        <label className="sr-only" htmlFor="message-draft">
          Escribe un mensaje
        </label>
        <textarea
          id="message-draft"
          value={draft}
          disabled={busy || contact.data !== true}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={2000}
          rows={2}
          placeholder="Escribe un mensaje…"
          required
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              if (draft.trim()) event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div>
          <span>
            {[...draft].length}/2.000 · Enter envía; Mayús + Enter añade una
            línea
          </span>
          <button
            className="button button-dark button-small"
            disabled={busy || !draft.trim() || contact.data !== true}
            type="submit"
          >
            {busy ? "Enviando…" : "Enviar"}
            <Icon name="arrow" size={16} />
          </button>
        </div>
      </form>
    </>
  );
}
