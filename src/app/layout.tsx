import type { Metadata } from "next";
import "@/frontend/styles/globals.css";
export const metadata: Metadata = { title: "Control de cuentas", description: "Inventario privado de streaming", robots: { index: false, follow: false }, icons: "/control.svg" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="es-MX"><body>{children}</body></html>;
}
