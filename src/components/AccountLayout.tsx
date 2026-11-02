import { NavLink } from "react-router";
import type { ReactNode } from "react";
import { usePreview } from "../app/usePreview";
import { useAuth } from "../app/useAuth";
import { useAvatarUrl, useRemoteProfile } from "../app/useRemoteProfile";
import { Avatar } from "./Ui";

export function AccountLayout({
  children,
  real = false,
}: {
  children: ReactNode;
  real?: boolean;
}) {
  const { profile } = usePreview();
  const { session } = useAuth();
  const remote = useRemoteProfile(real ? session?.user.id : undefined);
  const avatar = useAvatarUrl(remote.profile?.avatar_path);
  const name = real
    ? (remote.profile?.display_name ?? "Tu cuenta")
    : profile.name;
  return (
    <div className="container account-layout">
      <aside className="account-sidebar">
        <div className="account-identity">
          <Avatar name={name} src={real ? avatar : profile.avatar} />
          <div>
            <strong>{name}</strong>
            <span>
              {real ? "Tu cuenta TradeNet" : "Cuenta de demostración"}
            </span>
          </div>
        </div>
        <nav aria-label="Espacio personal">
          <NavLink to="/mi-perfil">Mi perfil</NavLink>
          <NavLink to="/mis-publicaciones">Publicaciones de ejemplo</NavLink>
          <NavLink to="/favoritos">Favoritos de ejemplo</NavLink>
          <NavLink to="/mensajes">Mensajes de ejemplo</NavLink>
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
