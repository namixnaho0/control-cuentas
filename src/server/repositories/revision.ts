import "server-only";
import { database } from "@/server/supabase/client";
import { checked } from "./inventory";
import type { PreviousAccount } from "@/features/inventario/revision";

export async function findPrevious(platform: string, emails: string[]) {
  const db = database();
  const accounts = new Map<string, PreviousAccount>();
  const pending = new Set<string>();
  const historical = new Set<string>();
  for (let index = 0; index < emails.length; index += 30) {
    const chunk = emails.slice(index, index + 30);
    const [current, reviews] = await Promise.all([
      db.from("cuentas").select("id,estado,correo_normalizado,proveedor,fecha_vencimiento").eq("plataforma_id", platform).in("correo_normalizado", chunk),
      db.rpc("identificar_ciclos_revision", { p_plataforma: platform, p_correos: chunk }),
    ]);
    for (const { correo_normalizado, ...account } of checked(current)) accounts.set(correo_normalizado, account);
    for (const { correo, pendiente } of checked(reviews) as { correo: string; pendiente: boolean }[]) {
      historical.add(correo);
      if (pendiente) pending.add(correo);
    }
  }
  return { accounts, pending, historical };
}
