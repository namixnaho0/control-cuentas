import { LayoutDashboard, TvMinimal, Send, Flag, History, UsersRound, Settings, CircleUserRound, ClipboardCheck, CalendarClock, FolderOpen } from "lucide-react";
export const navigation = [
  { href: "/dashboard", label: "Resumen", icon: LayoutDashboard },
  { href: "/revision", label: "Revisión", icon: ClipboardCheck },
  { href: "/mis-lotes", label: "Mis Tareas", icon: FolderOpen },
  { href: "/inventario", label: "Inventario", icon: TvMinimal },
  { href: "/entregas", label: "Entregas", icon: Send },
  { href: "/reportes", label: "Reportes", icon: Flag },
  { href: "/historial", label: "Historial", icon: History },
  { href: "/usuarios", label: "Usuarios", icon: UsersRound, admin: true },
  { href: "/vencimientos", label: "Vencimientos", icon: CalendarClock, admin: true },
  { href: "/configuracion", label: "Configuración", icon: Settings, admin: true },
  { href: "/perfil", label: "Perfil", icon: CircleUserRound },
];
