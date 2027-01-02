import { z } from "zod";
import { account, id, note } from "@/lib/validations/schemas";

export const decisions = ["MANTENER", "RETIRAR"] as const;
export type Decision = typeof decisions[number];
export const decisionSchema = z.enum(decisions);
export const durations = [1, 3, 6] as const;
export const durationSchema = z.coerce.number().pipe(z.union([z.literal(1), z.literal(3), z.literal(6)]));
export const reasons = ["SIN SUSCRIPCION", "NO ASIGNADA", "CONTRASEÑA INCORRECTA", "OTRO"] as const;
export const reviewStates = ["PENDIENTE", "APROBADA", "REPORTADA"] as const;
export const provider = z.string().trim().max(120).optional();
export const loadAccount = account.pick({ correo: true, contrasena: true }).extend({
  proveedor: provider,
  panel: provider,
  decision: decisionSchema.optional(),
  anterior_id: id.nullable().optional(),
});
export const reviewBatch = z.object({ plataforma_id: id, duracion: durationSchema.default(1), cuentas: z.array(loadAccount).min(1).max(500) });
export const outcome = z.discriminatedUnion("resultado", [
  z.object({ lote_id: id, resultado: z.literal("APROBADA") }),
  z.object({ lote_id: id, resultado: z.literal("REPORTADA"), motivo: z.enum(reasons), detalle: note }),
]).refine((value) => value.resultado !== "REPORTADA" || value.motivo !== "OTRO" || Boolean(value.detalle), {
  path: ["detalle"], message: "Describe el motivo.",
});
export const reviewSelection = z.intersection(outcome, z.object({ cuentas: z.array(id).min(1).max(500) }));

export type PreviousAccount = { id: string; estado: string; proveedor: string | null; fecha_vencimiento: string | null };
export type LoadPreview = {
  index: number; correo: string; estado: "Válida" | "Renovación" | "Inválida" | "Duplicada" | "En revisión";
  anterior: PreviousAccount | null;
};
export type ReviewItem = {
  cargado_at: string;
  panel: string | null;
  id: string; correo: string; plataforma_id: string; proveedor: string | null; fecha_vencimiento: string;
  estado: "PENDIENTE" | "APROBADA" | "REPORTADA"; atrasada: boolean; renovacion: boolean; lote_id: string | null;
};
export type ReviewSummary = {
  platforms: { id: string; nombre: string; slug: string; icono: string; color: string; disponibles: number; apartadas: number; aprobadas: number; reportadas: number }[];
  lots: { id: string; plataforma_id: string; revisor_id: string; revisor: string; cantidad: number; pendientes: number; asignado_at: string }[];
};
export type AssignedLot = {
  id: string; revisor_id: string; cantidad: number; asignado_at: string; cerrado_at: string | null;
  revisor: { nombre: string }; plataforma: { id: string; nombre: string; slug: string; color: string; icono: string };
  pendientes: number;
  procesadas: number;
};
export const canLoad = (row: LoadPreview) => row.estado === "Válida" || row.estado === "Renovación";
