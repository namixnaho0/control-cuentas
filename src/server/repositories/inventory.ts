import "server-only";
import { database } from "@/server/supabase/client";
import type { Platform } from "@/types/data";

export const columns = {
  cuentas: "id,plataforma_id,correo,estado,observaciones,proveedor,fecha_vencimiento,fecha_ingreso,fecha_venta,fecha_archivado,created_by,updated_at,perfiles_entregados,perfiles_capacidad",
  entregas: "id,folio,plataforma_id,cantidad,cliente,usuario_id,fecha_entrega,estado,observaciones,modalidad,plataformas(nombre,slug),profiles(nombre),entrega_detalles(cuentas(correo)),entrega_perfiles(numero,cuentas(correo))",
  reportes: "id,folio,cuenta_id,perfil,ciclo_revision_id,ciclo:ciclos_revision(correo,proveedor,renovacion,cuenta_id,plataformas(nombre,slug,icono)),cuenta:cuentas!reportes_cuenta_id_fkey(correo,plataformas(nombre,slug,icono)),revisor:profiles!reportes_revisor_id_fkey(nombre),revisor_id,correo_reportado,motivo,descripcion,estado,cuenta_reemplazo_id,usuario_id,fecha_reporte,fecha_resolucion",
  movimientos: "*,cuenta_correo,plataformas(nombre),profiles(nombre)",
  plataformas: "*",
  profiles: "id,nombre,email,rol,activo,puede_revelar,created_at,updated_at",
};

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function findPlatform(slug: string, includeInactive: boolean): Promise<Platform | null> {
  let query = database().from("plataformas").select("*").eq("slug", slug);
  if (!includeInactive) query = query.eq("activa", true);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error("No se pudo cargar la plataforma.");
  return data as Platform | null;
}

export function checked<T>({ data, error }: { data: T; error: { code?: string; message: string } | null }): NonNullable<T> {
  if (error) {
    if (error.code === "23505") throw new HttpError(409, "Ya existe un registro con esos datos.");
    if (error.code === "42501") throw new HttpError(403, "Operación no autorizada.");
    if (error.code === "P0002" || error.code === "PGRST116") throw new HttpError(404, "Registro no encontrado.");
    if (error.code === "P0001") throw new HttpError(409, error.message);
    if (error.code === "23503") throw new HttpError(409, "El registro tiene referencias activas.");
    throw new HttpError(500, "No se pudo completar la operación.");
  }
  if (data == null) throw new HttpError(404, "Registro no encontrado.");
  return data;
}

export async function limit(user: string, action: string, max = 20) {
  if (!checked(await database().rpc("limitar", { p_usuario: user, p_operacion: action, p_maximo: max }))) {
    throw new HttpError(429, "Demasiadas solicitudes. Intenta en un minuto.");
  }
}
