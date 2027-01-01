import { z } from "zod";

export const id = z.uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
export const note = z.string().trim().max(1000).nullable().optional();
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const password = z.string().min(1).max(1024);
export const account = z.object({ correo: email, contrasena: password, observaciones: note });
export const batch = z.object({ plataforma_id: id, cuentas: z.array(account).min(1).max(500) });
export const platform = z.object({
  nombre: text(80), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/), icono: text(32).default("tv"),
  stock_minimo: z.number().int().min(0).max(1_000_000).default(5),
  orden: z.number().int().min(0).max(1_000_000).default(0), activa: z.boolean().default(true),
  perfiles_por_cuenta: z.number().int().min(1).max(100).optional(),
});
export const delivery = z.object({
  plataforma_id: id, cantidad: z.number().int().positive().max(2147483647), modalidad: z.enum(["COMPLETA", "PERFIL"]).default("COMPLETA"),
  cliente: z.string().trim().max(150).optional(), idempotency_key: id, observaciones: note,
});
export const rankingPeriod = z.enum(["hoy", "semana", "mes"]).default("semana");
export const user = z.object({
  nombre: text(100), email, rol: z.enum(["ADMIN", "OPERADOR"]), activo: z.boolean().default(true),
  puede_revelar: z.boolean().default(false),
});
export const report = z.object({ cuenta_id: id, motivo: text(160), descripcion: note });
export const states = ["DISPONIBLE", "VENDIDA", "REPORTADA", "EN_REVISION", "REEMPLAZADA", "ARCHIVADA"] as const;
export const paging = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  plataforma_id: id.optional(), usuario_id: id.optional(), cuenta_id: id.optional(),
  q: z.string().trim().max(254).optional(), estado: z.enum(states).optional(),
  tipo: z.string().regex(/^[A-Z_]{1,32}$/).optional(),
  desde: z.iso.datetime({ offset: true }).optional(), hasta: z.iso.datetime({ offset: true }).optional(),
});
