"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserClient } from "@supabase/ssr";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react";
import { Toaster } from "sonner";
import { navigation } from "@/frontend/config/navigation";
import { logout } from "@/server/auth/actions";
import type { Profile } from "@/types/profile";

export function Shell({ profile, children }: { profile: Profile; children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: false } } }));
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [dark, setDark] = useState(true);
  const pathname = usePathname();
  useEffect(() => {
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const refresh = () => void client.invalidateQueries({ predicate: (query) => /^(dashboard|cuentas|inventario)/.test(String(query.queryKey[0])) });
    const channel = sb.channel("stock-eventos").on("postgres_changes", {
      event: "*", schema: "public", table: "stock_eventos",
    }, refresh);
    channel.subscribe((status) => { if (status === "SUBSCRIBED") refresh(); });
    return () => { void sb.removeChannel(channel); };
  }, [client]);
  const active = navigation.find((item) => pathname.startsWith(item.href));
  return <QueryClientProvider client={client}><div className={`app-shell ${collapsed ? "collapsed" : ""} ${mobile ? "mobile-open" : ""}`} data-theme={dark ? "dark" : "light"}>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <aside className="sidebar" id="navegacion">
      <Link className="brand" href="/dashboard" onClick={() => setMobile(false)}><Image src="/control.svg" width={36} height={36} alt="" /><span>Control de cuentas</span></Link>
      <nav aria-label="Navegación principal">
        {navigation.filter((item) => !item.admin || profile.rol === "ADMIN").map(({ href, label, icon: Icon }) =>
          <Link key={href} title={label} href={href} aria-current={active?.href === href ? "page" : undefined} onClick={() => setMobile(false)}><Icon size={19} /><span>{label}</span></Link>)}
      </nav>
      <div className="sidebar-footer"><form action={logout}><button className="nav-button" title="Cerrar sesión"><LogOut size={19} /><span>Cerrar sesión</span></button></form></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <button className="icon-button mobile-toggle" aria-label="Menú" aria-expanded={mobile} aria-controls="navegacion" onClick={() => setMobile(!mobile)}><Menu size={21} /></button>
        <button className="icon-button desktop-toggle" aria-label={collapsed ? "Expandir menú" : "Plegar menú"} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}</button>
        <span className="top-location">{active?.label}</span>
        <div className="top-actions"><button className="icon-button" aria-label={dark ? "Modo claro" : "Modo oscuro"} onClick={() => setDark(!dark)}>{dark ? <Sun size={20} /> : <Moon size={20} />}</button>
          <Link href="/perfil" className="avatar" aria-label={`Perfil de ${profile.nombre}`}>{profile.nombre.slice(0, 2).toUpperCase()}</Link></div>
      </header>
      <main id="contenido" className="workspace-content">{children}</main>
    </div>
    <Toaster richColors theme={dark ? "dark" : "light"} />
  </div></QueryClientProvider>;
}
