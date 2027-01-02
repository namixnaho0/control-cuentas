export type Platform = {
  id: string; nombre: string; slug: string; color: string; icono: string;
  stock_minimo: number; activa: boolean; orden: number; perfiles_por_cuenta: number;
};
export type Stock = Pick<Platform, "id" | "nombre" | "slug" | "color" | "icono" | "stock_minimo"> & {
  disponibles: number; vendidas: number; reportadas: number; total: number; perfiles_disponibles: number; perfiles_sueltos: number;
};
export type Series = { dia: string; cantidad: number; perfiles: number }[];
export type Kpi = { total: number; disponibles: number; perfiles_disponibles: number; vendidas: number; reportadas: number; bajo: number; agotado: number; serie: Series };
export type Page<T> = { items: T[]; total: number; page: number; limit: number };
export type Account = { id: string; correo: string; estado: string; observaciones: string | null; proveedor: string | null; fecha_vencimiento: string | null; fecha_ingreso: string; perfiles_entregados: number; perfiles_capacidad: number | null };
export type Delivery = { id: string; folio: number; cantidad: number; modalidad: "COMPLETA" | "PERFIL"; cliente: string | null; fecha_entrega: string; observaciones: string | null; plataformas: { nombre: string }; profiles: { nombre: string } };
export type DeliveryWithAccounts = Delivery & {
  entrega_detalles: { cuentas: { correo: string } | null }[];
  entrega_perfiles: { numero: number; cuentas: { correo: string } | null }[];
};
export type ReportState = "ABIERTO" | "EN_REVISION" | "RESUELTO";
type ReportPlatform = Pick<Platform, "nombre" | "slug" | "icono">;
export type Report = { id: string; folio: number; cuenta_id: string | null; perfil: number | null; ciclo_revision_id: string | null; ciclo: { correo: string; proveedor: string | null; renovacion: boolean; cuenta_id: string | null; plataformas: ReportPlatform } | null; cuenta: { correo: string; plataformas: ReportPlatform } | null; revisor_id: string | null; revisor: { nombre: string } | null; correo_reportado: string | null; admite_cambio_correo?: boolean; motivo: string; descripcion: string | null; estado: ReportState; fecha_reporte: string; fecha_resolucion: string | null; cuenta_reemplazo_id: string | null };
export type Movement = { id: string; cuenta_id: string; tipo_movimiento: string; estado_anterior: string | null; estado_nuevo: string | null; descripcion: string | null; correo_anterior: string | null; correo_nuevo: string | null; created_at: string; plataformas: { nombre: string }; profiles: { nombre: string } };
export type Secret = { correo: string; contrasena: string; plataforma: string; perfil?: number | null };
type RankedMember = { id: string; nombre: string; rol: "ADMIN" | "OPERADOR"; total: number };
export type TeamRanking = {
  revisiones: (RankedMember & { aprobadas: number; reportadas: number })[];
  entregas: (RankedMember & { completas: number; perfiles: number })[];
};
