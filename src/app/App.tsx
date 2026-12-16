/**
 * src/app/App.tsx
 * Mapa de rutas y títulos del documento. AuthProvider envuelve toda la aplicación; RequireAuth y AccountLayout delimitan las pantallas privadas.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useEffect } from "react";
import { Route, Routes, useLocation, matchPath } from "react-router";
import { AuthProvider } from "./AuthProvider";
import { RequireAuth } from "../components/RequireAuth";
import { Layout } from "../components/Layout";
import { AccountLayout } from "../components/AccountLayout";
import { HomePage } from "../pages/HomePage";
import { ExplorePage } from "../pages/ExplorePage";
import { ProductPage } from "../pages/ProductPage";
import { AuthPage, ConfirmationPage } from "../pages/AuthPage";
import { PublicProfilePage, MyProfilePage } from "../pages/ProfilePage";
import { PublishPage } from "../pages/PublishPage";
import { ListingsPage } from "../pages/AccountPages";
import { FavoritesPage } from "../pages/FavoritesPage";
import { MessagesPage } from "../pages/MessagesPage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { BlocksPage, SafetyAdminPage } from "../pages/SafetyPages";

/** Resuelve la ruta activa, actualiza el título del documento y monta los proveedores y límites de acceso. */
export function App() {
  const { pathname } = useLocation();
  const pages = [
    {
      path: "/seguridad",
      title: "Seguridad",
      element: (
        <RequireAuth>
          <AccountLayout>
            <BlocksPage />
          </AccountLayout>
        </RequireAuth>
      ),
    },
    {
      path: "/admin/reportes",
      title: "Moderación",
      element: (
        <RequireAuth>
          <SafetyAdminPage />
        </RequireAuth>
      ),
    },
    {
      path: "/confirmar-correo",
      title: "Confirmar correo",
      element: <ConfirmationPage />,
    },
    { path: "/", title: "Compra y vende en Bolivia", element: <HomePage /> },
    { path: "/explorar", title: "Explorar", element: <ExplorePage /> },
    {
      path: "/productos/:id",
      title: "Detalle del producto",
      element: <ProductPage key={pathname} />,
    },
    {
      path: "/registro",
      title: "Crear cuenta",
      element: <AuthPage kind="register" key="register" />,
    },
    {
      path: "/ingresar",
      title: "Ingresar",
      element: <AuthPage kind="login" key="login" />,
    },
    {
      path: "/recuperar-acceso",
      title: "Recuperar acceso",
      element: <AuthPage kind="recover" key="recover" />,
    },
    {
      path: "/actualizar-contrasena",
      title: "Actualizar contraseña",
      element: <AuthPage kind="password" key="password" />,
    },
    {
      path: "/usuarios/:id",
      title: "Perfil del vendedor",
      element: <PublicProfilePage />,
    },
    {
      path: "/mi-perfil",
      title: "Mi perfil",
      element: (
        <RequireAuth>
          <AccountLayout>
            <MyProfilePage />
          </AccountLayout>
        </RequireAuth>
      ),
    },
    {
      path: "/mis-publicaciones",
      title: "Mis publicaciones",
      element: (
        <RequireAuth>
          <AccountLayout>
            <ListingsPage />
          </AccountLayout>
        </RequireAuth>
      ),
    },
    {
      path: "/publicar",
      title: "Publicar producto",
      element: (
        <RequireAuth>
          <PublishPage key={pathname} />
        </RequireAuth>
      ),
    },
    {
      path: "/productos/:id/editar",
      title: "Editar publicación",
      element: (
        <RequireAuth>
          <PublishPage key={pathname} />
        </RequireAuth>
      ),
    },
    {
      path: "/favoritos",
      title: "Favoritos",
      element: (
        <RequireAuth>
          <AccountLayout>
            <FavoritesPage />
          </AccountLayout>
        </RequireAuth>
      ),
    },
    {
      path: "/mensajes",
      title: "Mensajes",
      element: (
        <RequireAuth>
          <AccountLayout>
            <MessagesPage />
          </AccountLayout>
        </RequireAuth>
      ),
    },
    {
      path: "/mensajes/:id",
      title: "Conversación",
      element: (
        <RequireAuth>
          <AccountLayout>
            <MessagesPage />
          </AccountLayout>
        </RequireAuth>
      ),
    },
  ];
  const title =
    pages.find((page) => matchPath({ path: page.path, end: true }, pathname))
      ?.title ?? "Página no encontrada";
  useEffect(() => {
    document.title = `${title} · TradeNet`;
  }, [title]);
  return (
    <AuthProvider>
      <Routes>
        <Route element={<Layout />}>
          {pages.map((page) => (
            <Route key={page.path} path={page.path} element={page.element} />
          ))}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
