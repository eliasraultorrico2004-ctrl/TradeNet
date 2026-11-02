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
import { isProfileId } from "../lib/supabase/profiles";
import { Notice } from "./Ui";

export function Layout() {
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const auth = useAuth();
  const remote = useRemoteProfile(auth.session?.user.id);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const previousPath = useRef(pathname);
  const realPage =
    [
      "/ingresar",
      "/registro",
      "/recuperar-acceso",
      "/actualizar-contrasena",
      "/confirmar-correo",
      "/mi-perfil",
    ].includes(pathname) ||
    (pathname.startsWith("/usuarios/") &&
      isProfileId(pathname.split("/")[2] ?? ""));
  const showStates = !realPage;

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
        <span>Un nuevo lugar para comprar y vender.</span>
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
          <nav className="main-nav" aria-label="Navegación principal">
            <NavLink to="/" end>
              Inicio
            </NavLink>
            <NavLink to="/explorar">Explorar</NavLink>
          </nav>
          <div className="header-actions">
            {!auth.session && (
              <Link className="login-link" to="/ingresar">
                Ingresar
              </Link>
            )}
            <details className="account-menu" key={pathname}>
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
                <span className="menu-caption">DEMOSTRACIÓN LOCAL</span>
                <Link to="/mis-publicaciones">Publicaciones de ejemplo</Link>
                <Link to="/favoritos">Favoritos de ejemplo</Link>
                <Link to="/mensajes">Mensajes de ejemplo</Link>
                <Link to="/admin/reportes">Moderación de ejemplo</Link>
              </nav>
            </details>
            <Link className="button button-dark button-small" to="/publicar">
              <Icon name="plus" size={18} /> Publicar
            </Link>
          </div>
        </div>
      </header>
      <div className="preview-banner">
        <div className="container preview-inner">
          <p>
            <strong>
              {realPage
                ? "Cuentas y perfiles conectados"
                : "Catálogo de demostración"}
            </strong>
            <span>
              {" "}
              {realPage
                ? " · El nombre y la imagen de tu cuenta se guardan en TradeNet."
                : " · Productos y mensajes ficticios. Sus cambios se reinician al recargar."}
            </span>
          </p>
          {showStates && (
            <label>
              <span className="sr-only">Estado de demostración</span>
              <select
                aria-label="Estado de demostración"
                value={params.get("vista") ?? ""}
                onChange={(event) => {
                  const next = new URLSearchParams(params);
                  event.target.value
                    ? next.set("vista", event.target.value)
                    : next.delete("vista");
                  setParams(next);
                }}
              >
                <option value="">Vista normal</option>
                <option value="cargando">Probar carga</option>
                <option value="vacio">Probar vacío</option>
                <option value="error">Probar error</option>
              </select>
            </label>
          )}
        </div>
      </div>
      <main id="contenido" tabIndex={-1}>
        {signOutError && (
          <div className="container">
            <Notice error>{signOutError}</Notice>
          </div>
        )}
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container footer-inner">
          <Link className="footer-brand" to="/">
            TradeNet.
          </Link>
          <span>Más oportunidades. Más cerca de ti.</span>
          <span>
            Hecho para {market.country} · Precios en {market.currencySymbol}
          </span>
        </div>
      </footer>
    </>
  );
}
