import { useCallback, useEffect, useRef, useState } from "react";
import { compareMessages, socialError } from "../lib/supabase/social";
import type { Message } from "../lib/supabase/social";
import { socialService } from "./useSocial";

// Mount this hook in a component keyed by account and conversation.
export function useMessages(id: string) {
  const [state, setState] = useState({
    items: [] as Message[],
    loading: true,
    older: false,
    busy: false,
    error: "",
  });
  const actions = useRef({
    refresh: () => {},
    older: () => {},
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
    const merge = (rows: Message[]) => {
      const entries = new Map(items.map((row) => [row.id, row]));
      rows.forEach((row) => entries.set(row.id, row));
      items = [...entries.values()].sort(compareMessages);
    };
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
      refresh: () => void load(),
      older: () => void load(true),
      add: (message) => {
        if (active) {
          merge([message]);
          publish();
        }
      },
    };
    void load();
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
      actions.current = { refresh: () => {}, older: () => {}, add: () => {} };
    };
  }, [id]);
  return {
    ...state,
    reload: useCallback(() => actions.current.refresh(), []),
    loadOlder: useCallback(() => actions.current.older(), []),
    add: useCallback((message: Message) => actions.current.add(message), []),
  };
}
