/**
 * src/app/usePreviewState.ts
 * Modelo histórico de demostración con productos y mensajes locales. Sus operaciones simulan los recorridos, no aplican seguridad ni escriben en Supabase.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useState } from "react";

import {
  initialProducts,
  initialConversations,
  initialReports,
  profiles,
  myId,
} from "../data/demo";
import type { Product, ProductStatus, Profile, Report } from "../data/demo";
import { isAvailable, isVisible } from "../lib/catalog";

// Only fictional, in-memory data: replace this layer with Supabase in later phases.
/** Implementa acciones de la demostración sobre estado React; los cambios se pierden al reiniciar. */
export function usePreviewState() {
  const [products, setProducts] = useState(initialProducts);
  const [profile, setProfile] = useState<Profile>(profiles[0]);
  const [favorites, setFavorites] = useState(["camara", "sillon"]);
  const [conversations, setConversations] = useState(initialConversations);
  const [reports, setReports] = useState(initialReports);
  const [accountOpen, setAccountOpen] = useState(false);
  /** Alterna un favorito exclusivamente en el estado de la demostración histórica. */
  function toggleFavorite(id: string) {
    setFavorites((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id],
    );
  }
  /** Crea o reemplaza el producto de demostración en memoria, sin escribir en una base de datos. */
  function saveProduct(
    draft: Omit<Product, "id" | "sellerId" | "createdAt">,
    id?: string,
  ) {
    const existing = products.find((item) => item.id === id);
    if (id && (!existing || existing.sellerId !== myId || existing.deleted))
      return null;
    const product: Product = existing
      ? { ...existing, ...draft, hidden: existing.hidden }
      : {
          ...draft,
          id: crypto.randomUUID(),
          sellerId: myId,
          createdAt: new Date().toISOString(),
        };
    setProducts((previous) =>
      existing
        ? previous.map((item) => (item.id === id ? product : item))
        : [product, ...previous],
    );
    return product.id;
  }
  /** Actualiza el estado de una publicación en la demostración histórica; no tiene efecto en Supabase. */
  function changeStatus(id: string, status: ProductStatus) {
    setProducts((previous) =>
      previous.map((item) =>
        item.id === id &&
        item.sellerId === myId &&
        !item.hidden &&
        !item.deleted
          ? { ...item, status }
          : item,
      ),
    );
  }
  /** Marca el producto de demostración como retirado del catálogo local. */
  function deleteProduct(id: string) {
    setProducts((previous) =>
      previous.map((item) =>
        item.id === id && item.sellerId === myId
          ? { ...item, deleted: true }
          : item,
      ),
    );
  }
  /** Crea o reutiliza un hilo únicamente dentro del modelo temporal de demostración. */
  function startConversation(productId: string) {
    const product = products.find((item) => item.id === productId);
    if (!product || !isAvailable(product) || product.sellerId === myId)
      return null;
    const existing = conversations.find(
      (item) => item.productId === productId && item.buyerId === myId,
    );
    if (existing) return existing.id;
    const id = crypto.randomUUID();
    setConversations((previous) => [
      ...previous,
      {
        id,
        productId,
        buyerId: myId,
        sellerId: product.sellerId,
        messages: [],
      },
    ]);
    return id;
  }
  /** Añade un mensaje al hilo simulado de la demostración. */
  function sendMessage(id: string, text: string) {
    if (!text.trim() || text.trim().length > 2000) return;
    setConversations((previous) =>
      previous.map((item) =>
        item.id === id && [item.buyerId, item.sellerId].includes(myId)
          ? {
              ...item,
              messages: [
                ...item.messages,
                {
                  id: crypto.randomUUID(),
                  senderId: myId,
                  text: text.trim(),
                  time: new Intl.DateTimeFormat("es-BO", {
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date()),
                },
              ],
            }
          : item,
      ),
    );
  }
  /** Registra un reporte en memoria para ilustrar el recorrido de la demostración. */
  function reportProduct(productId: string, reason: string, detail: string) {
    const product = products.find((item) => item.id === productId);
    if (!product || product.sellerId === myId || !isAvailable(product))
      return false;
    if (
      reports.some(
        (item) =>
          item.productId === productId &&
          item.reporterId === myId &&
          item.status === "pendiente",
      )
    )
      return false;
    setReports((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        productId,
        reason,
        detail: detail.trim(),
        reporterId: myId,
        status: "pendiente",
      },
    ]);
    return true;
  }
  /** Cambia el estado del reporte de demostración y aplica el efecto local correspondiente. */
  function resolveReport(id: string, status: Report["status"]) {
    const report = reports.find((item) => item.id === id);
    if (!report || status === "pendiente") return;
    setReports((previous) =>
      previous.map((item) =>
        item.productId === report.productId && item.status === "pendiente"
          ? { ...item, status }
          : item,
      ),
    );
    if (status === "oculto")
      setProducts((previous) =>
        previous.map((item) =>
          item.id === report.productId
            ? { ...item, hidden: true, moderationReason: report.reason }
            : item,
        ),
      );
  }
  /** Restaura la visibilidad del producto solo dentro de la demostración local. */
  function restoreProduct(id: string) {
    setProducts((previous) =>
      previous.map((item) =>
        item.id === id
          ? { ...item, hidden: false, moderationReason: undefined }
          : item,
      ),
    );
  }
  /** Busca un perfil dentro de la colección sintética de la demostración. */
  function getProfile(id: string) {
    return id === myId ? profile : profiles.find((item) => item.id === id);
  }
  return {
    products,
    profile,
    setProfile,
    favorites,
    toggleFavorite,
    conversations,
    reports,
    accountOpen,
    setAccountOpen,
    saveProduct,
    changeStatus,
    deleteProduct,
    startConversation,
    sendMessage,
    reportProduct,
    resolveReport,
    restoreProduct,
    getProfile,
    availableProducts: products.filter(isAvailable),
    ownProducts: products.filter(
      (item) => item.sellerId === myId && !item.deleted,
    ),
    visibleProducts: products.filter(isVisible),
  };
}
export type PreviewState = ReturnType<typeof usePreviewState>;
