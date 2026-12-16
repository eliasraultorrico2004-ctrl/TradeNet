/**
 * src/main.tsx
 * Punto de entrada del navegador. Busca #root, monta React en StrictMode y BrowserRouter y carga las hojas de estilo en orden de precedencia.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./app/App";
import "./styles/global.css";
import "./styles/marketplace.css";
import "./styles/experience.css";

const root = document.getElementById("root");
if (!root)
  throw new Error("No se encontró el contenedor principal de TradeNet.");

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
