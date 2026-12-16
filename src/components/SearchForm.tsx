/**
 * src/components/SearchForm.tsx
 * Formulario de búsqueda compartido. Valida el rango de precios, conserva solo parámetros admitidos y navega a una URL de catálogo compartible.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { FormEvent, ReactNode } from "react";
import { useNavigate } from "react-router";

/** Envuelve campos de búsqueda con validación de precios y navegación interna compartible. */
export function SearchForm({
  children,
  className,
  onSearch,
}: {
  children: ReactNode;
  className: string;
  onSearch?: () => void;
}) {
  const navigate = useNavigate();

  /** Lee FormData, valida mínimo/máximo y construye únicamente los parámetros de catálogo admitidos. */
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const min = fields.get("min")?.toString();
    const max = fields.get("max")?.toString();
    if (min && max && Number(min) > Number(max)) {
      const input = event.currentTarget.elements.namedItem(
        "max",
      ) as HTMLInputElement;
      input.setCustomValidity(
        "El precio máximo debe ser mayor o igual al mínimo.",
      );
      input.reportValidity();
      return;
    }
    const params = new URLSearchParams();
    for (const key of [
      "q",
      "categoria",
      "ciudad",
      "condicion",
      "min",
      "max",
      "orden",
    ]) {
      const value = fields.get(key)?.toString().trim();
      if (value) params.set(key, value);
    }
    onSearch?.();
    navigate({ pathname: "/explorar", search: params.toString() });
  }

  return (
    <form
      action="/explorar"
      method="get"
      role="search"
      className={className}
      onSubmit={submitSearch}
      onInput={(event) => {
        const max = event.currentTarget.elements.namedItem("max");
        if (max instanceof HTMLInputElement) max.setCustomValidity("");
      }}
    >
      {children}
    </form>
  );
}
