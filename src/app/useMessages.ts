/**
 * src/app/useMessages.ts
 * Sincronización del historial privado. Combina páginas por ID, usa cursores de fecha/UUID y descarta respuestas después de desmontar el chat.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { compareMessages, socialError } from "../lib/supabase/social";
import type { Message } from "../lib/supabase/social";
import { socialService } from "./useSocial";

// Mount this hook in a component keyed by account and conversation.
/** Mantiene mensajes y paginación del hilo activo; limpia refrescos y descarta resultados después del desmontaje. */
export function useMessages(id: string) {
  const [state, setState] = useState({
    items: [] as Message[],
    loading: true,
    older: false,
    busy: false,
    error: "",
  });
  const actions = useRef({
    /** Consulta mensajes al recuperar foco o en el intervalo, únicamente mientras la pestaña esté visible. */
    refresh: () => {},
    /** Delega la carga de la página anterior al controlador activo del historial. */
    older: () => {},
    /** Incorpora al historial un mensaje confirmado; el cursor de sincronización se conserva separado para no omitir mensajes recibidos. */
    add: (_message: Message) => {},
  });
  useEffect(() => {
    let active = true;
    let busy = false;
    let again = false;
    let initialized = false;
    let older = false;
    let items: Message[] = [];
    let syncCursor: Message | undefined;
    // Un envío propio puede llegar antes del siguiente sondeo: no adelantar con él este cursor.
    /** Combina mensajes por UUID y los ordena por fecha e ID, sin repetir filas entre páginas o reintentos. */
    const merge = (rows: Message[]) => {
      const entries = new Map(items.map((row) => [row.id, row]));
      rows.forEach((row) => entries.set(row.id, row));
      items = [...entries.values()].sort(compareMessages);
    };
    /** Refleja el historial acumulado y los estados de carga/error en React únicamente si el componente sigue activo. */
    const publish = (error = "") => {
      if (active)
        setState({
          items: [...items],
          loading: !initialized && busy,
          older,
          busy,
          error,
        });
    };
    /** Carga la página inicial, páginas anteriores o mensajes nuevos. Conserva un cursor de sincronización independiente de los envíos optimistas. */
    const load = async (history = false) => {
      if (busy) {
        if (!history) again = true;
        return;
      }
      busy = true;
      publish();
      try {
        if (!initialized || !syncCursor) {
          const page = await socialService().messages(id);
          if (!active) return;
          merge(page.items);
          older = page.more;
          initialized = true;
          syncCursor = page.items.at(-1);
        } else if (history) {
          const page = await socialService().messages(id, items[0]);
          if (!active) return;
          merge(page.items);
          older = page.more;
        } else {
          // Fetch forward in ascending pages, so bursts larger than 50 never create a gap.
          let cursor = syncCursor;
          let more = false;
          for (let pages = 0; pages < 10; pages++) {
            const page = await socialService().messages(id, cursor, "newer");
            if (!active) return;
            merge(page.items);
            more = page.more;
            if (page.items.length) syncCursor = page.items.at(-1)!;
            if (!page.items.length || !more) break;
            cursor = page.items.at(-1)!;
          }
          if (!more) {
            // Overlap also catches transactions committed late with an earlier timestamp.
            const recent = await socialService().messages(id);
            if (!active) return;
            merge(recent.items);
          } else again = true;
        }
        busy = false;
        publish();
      } catch (cause) {
        busy = false;
        publish(socialError(cause));
      } finally {
        if (active && again) {
          again = false;
          void load();
        }
      }
    };
    actions.current = {
      /** Consulta mensajes al recuperar foco o en el intervalo, únicamente mientras la pestaña esté visible. */
      refresh: () => void load(),
      /** Delega la carga de la página anterior al controlador activo del historial. */
      older: () => void load(true),
      /** Incorpora al historial un mensaje confirmado; el cursor de sincronización se conserva separado para no omitir mensajes recibidos. */
      add: (message) => {
        if (active) {
          merge([message]);
          publish();
        }
      },
    };
    void load();
    /** Consulta mensajes al recuperar foco o en el intervalo, únicamente mientras la pestaña esté visible. */
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      actions.current = {
        /** Consulta mensajes al recuperar foco o en el intervalo, únicamente mientras la pestaña esté visible. */
        refresh:
          () => {} /** Delega la carga de la página anterior al controlador activo del historial. */,
        older:
          () => {} /** Incorpora al historial un mensaje confirmado; el cursor de sincronización se conserva separado para no omitir mensajes recibidos. */,
        add: () => {},
      };
    };
  }, [id]);
  return {
    ...state,
    reload: useCallback(() => actions.current.refresh(), []),
    loadOlder: useCallback(() => actions.current.older(), []),
    add: useCallback((message: Message) => actions.current.add(message), []),
  };
}
