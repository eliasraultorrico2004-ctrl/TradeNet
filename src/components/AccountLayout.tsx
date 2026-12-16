/**
 * src/components/AccountLayout.tsx
 * Contenedor del espacio personal. Presenta identidad, navegación y acceso a moderación cuando el estado autorizado del servidor lo permite.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { NavLink } from "react-router";
import type { ReactNode } from "react";
import { useAuth } from "../app/useAuth";
import { useAvatarUrl, useRemoteProfile } from "../app/useRemoteProfile";
import { Avatar } from "./Ui";
import { useSocialQuery } from "../app/useSocial";
import { safetyService } from "../app/useSafety";

/** Monta el menú del espacio personal y el contenido recibido; el acceso administrativo procede del estado del servidor. */
export function AccountLayout({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const safety = useSocialQuery("account-navigation", () =>
    safetyService().status(),
  );
  const remote = useRemoteProfile(session?.user.id);
  const avatar = useAvatarUrl(remote.profile?.avatar_path);
  const name = remote.profile?.display_name ?? "Tu cuenta";
  return (
    <div className="container account-layout">
      <aside className="account-sidebar">
        <div className="account-identity">
          <Avatar name={name} src={avatar} />
          <div>
            <strong>{name}</strong>
            <span>Tu cuenta TradeNet</span>
          </div>
        </div>
        <nav aria-label="Espacio personal">
          <NavLink to="/mi-perfil">Mi perfil</NavLink>
          <NavLink to="/mis-publicaciones">Mis publicaciones</NavLink>
          <NavLink to="/favoritos">Favoritos</NavLink>
          <NavLink to="/mensajes">Mensajes</NavLink>
          <NavLink to="/seguridad">Seguridad</NavLink>
          {safety.data?.admin && (
            <NavLink to="/admin/reportes">Moderación</NavLink>
          )}
        </nav>
        <div className="sidebar-tip">
          <strong>Dale una nueva historia.</strong>
          <p>Lo que ya no usas puede ser justo lo que alguien busca.</p>
          <NavLink className="text-link" to="/publicar">
            Publicar un producto ↗
          </NavLink>
        </div>
      </aside>
      <div className="account-content">{children}</div>
    </div>
  );
}
