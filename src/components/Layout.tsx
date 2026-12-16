/**
 * src/components/Layout.tsx
 * Estructura compartida: cabecera, búsqueda global, contenido, navegación móvil y pie. Gestiona foco por navegación y salida de la cuenta.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useSearchParams,
} from "react-router";
import { Icon } from "./Icon";
import { market } from "../config/market";
import { useAuth } from "../app/useAuth";
import { useRemoteProfile } from "../app/useRemoteProfile";
import { authErrorMessage } from "../lib/supabase/auth-helpers";
import { Notice } from "./Ui";
import { SearchForm } from "./SearchForm";

/** Mantiene la estructura de navegación y el foco del contenido, y muestra errores recuperables al cerrar sesión. */
export function Layout() {
  const { pathname } = useLocation();
  const auth = useAuth();
  const remote = useRemoteProfile(auth.session?.user.id);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const previousPath = useRef(pathname);
  const [params] = useSearchParams();
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    /** Cierra el menú de cuenta cuando el puntero actúa fuera de él, sin interferir con los enlaces internos. */
    const closeOutside = (event: PointerEvent) => {
      if (
        menu.current &&
        event.target instanceof Node &&
        !menu.current.contains(event.target)
      )
        menu.current.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (previousPath.current !== pathname)
      document.getElementById("contenido")?.focus({ preventScroll: true });
    previousPath.current = pathname;
  }, [pathname]);

  return (
    <>
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <div className="market-strip">
        <span>Una nueva historia para lo que ya existe.</span>
        <span>
          <Icon name="pin" size={14} /> {market.country}{" "}
          <span className="strip-divider">/</span> {market.currency}
        </span>
      </div>
      <header className="header">
        <div className="container header-inner">
          <Link className="brand" to="/" aria-label="TradeNet, inicio">
            <span className="brand-mark">
              t<span>↗</span>
            </span>
            TradeNet<span className="brand-dot">.</span>
          </Link>
          <SearchForm
            className="header-search"
            key={`${pathname}:${params.get("q") ?? ""}`}
          >
            <label className="sr-only" htmlFor="global-search">
              Buscar en TradeNet
            </label>
            <input
              id="global-search"
              type="search"
              name="q"
              maxLength={100}
              defaultValue={params.get("q") ?? ""}
              placeholder="Busca una bicicleta, un libro, tu próximo hallazgo…"
            />
            <button type="submit" aria-label="Buscar en TradeNet">
              <Icon name="search" size={21} />
            </button>
          </SearchForm>
          <div className="header-actions">
            <NavLink
              className="header-shortcut"
              to="/favoritos"
              aria-label="Favoritos"
            >
              <Icon name="heart" size={21} />
              <span>Favoritos</span>
            </NavLink>
            <NavLink
              className="header-shortcut"
              to="/mensajes"
              aria-label="Mensajes"
            >
              <Icon name="message" size={21} />
              <span>Mensajes</span>
            </NavLink>
            {!auth.session && (
              <Link className="login-link" to="/ingresar">
                Ingresar
              </Link>
            )}
            <details
              className="account-menu"
              key={pathname}
              ref={menu}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary>
                <Icon name="user" size={18} />
                <span>
                  {auth.session
                    ? (remote.profile?.display_name ?? "Mi cuenta")
                    : "Mi espacio"}
                </span>
              </summary>
              <nav aria-label="Mi cuenta">
                <span className="menu-caption">CUENTA TRADENET</span>
                <Link to="/mi-perfil">Mi perfil</Link>
                <Link to="/mis-publicaciones">Mis publicaciones</Link>
                <Link to="/favoritos">Favoritos</Link>
                <Link to="/mensajes">Mensajes</Link>
                <Link to="/seguridad">Seguridad</Link>
                {auth.session && (
                  <button
                    disabled={signingOut}
                    onClick={async () => {
                      setSigningOut(true);
                      setSignOutError("");
                      try {
                        await auth.signOut();
                      } catch (cause) {
                        setSignOutError(authErrorMessage(cause));
                      } finally {
                        setSigningOut(false);
                      }
                    }}
                  >
                    {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
                  </button>
                )}
              </nav>
            </details>
            <Link className="button button-dark button-small" to="/publicar">
              <Icon name="plus" size={18} /> Vender un producto
            </Link>
          </div>
        </div>
        <div className="container header-secondary">
          <nav className="main-nav" aria-label="Navegación principal">
            <NavLink to="/" end>
              Inicio
            </NavLink>
            <NavLink to="/explorar">Explorar productos</NavLink>
            <NavLink to="/mis-publicaciones">Mis publicaciones</NavLink>
          </nav>
          <Link className="header-safety" to="/seguridad">
            <Icon name="shield" size={16} /> Consejos para comprar y vender
          </Link>
        </div>
      </header>
      <main id="contenido" tabIndex={-1}>
        {signOutError && (
          <div className="container">
            <Notice error>{signOutError}</Notice>
          </div>
        )}
        <Outlet />
      </main>
      <nav className="mobile-navigation" aria-label="Navegación móvil">
        <NavLink to="/" end>
          <Icon name="home" />
          <span>Inicio</span>
        </NavLink>
        <NavLink to="/explorar">
          <Icon name="search" />
          <span>Explorar</span>
        </NavLink>
        <NavLink to="/publicar" className="mobile-sell">
          <Icon name="plus" />
          <span>Vender</span>
        </NavLink>
        <NavLink to="/favoritos">
          <Icon name="heart" />
          <span>Favoritos</span>
        </NavLink>
        <NavLink to="/mensajes">
          <Icon name="message" />
          <span>Mensajes</span>
        </NavLink>
      </nav>
      <footer className="footer">
        <div className="container footer-inner">
          <Link className="footer-brand" to="/">
            TradeNet.
          </Link>
          <span>Más oportunidades. Más cerca de ti.</span>
          <nav className="footer-links" aria-label="Información de TradeNet">
            <Link to="/explorar">Explorar</Link>
            <Link to="/publicar">Vender</Link>
            <Link to="/seguridad">Seguridad</Link>
          </nav>
          <span>
            Hecho para {market.country} · Precios en {market.currencySymbol}
          </span>
        </div>
      </footer>
    </>
  );
}
