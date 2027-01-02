"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/hooks/api";
import { calendarDate, mexicoDay } from "@/lib/utils/format";
import type { Secret } from "@/types/data";

const divider = "· · ─ ·𖥸· ─ ·  • ·· · ─ ·𖥸· ─ · ·";
const bullet = "• ⁠⁠⁠⁠⁠⁠⁠₊⊹";

export function SaleTemplate({ delivery, expires, seller }: {
  delivery: string; expires: string | null; seller: string;
}) {
  const [busy, setBusy] = useState(false);
  async function copyTemplate() {
    setBusy(true);
    try {
      const [credential] = await api<Secret[]>(`entregas/${delivery}/copiar`, "POST");
      if (!credential) throw new Error("No se encontraron las credenciales de esta venta.");
      const today = mexicoDay();
      const remaining = expires ? Math.max(0, (Date.parse(expires) - Date.parse(today)) / 86_400_000) : null;
      const duration = remaining === null ? "Sin duración registrada" : `${remaining} ${remaining === 1 ? "día" : "días"}`;
      const profile = credential.perfil;
      await navigator.clipboard.writeText([
        "❄️❤️LUNALI STREAM❤️❄️",
        divider,
        `❤️✨¡${credential.plataforma.toLocaleUpperCase("es-MX")}!✨❤️ — ${duration}`,
        "",
        `📅 Entrega: ${calendarDate(today)}`,
        "🛡️ Garantía: 25 días",
        "",
        `💌 ${credential.correo}`,
        `🔐 ${credential.contrasena}`,
        profile == null ? "☃️ Completa" : `☃️ Perfil ${profile}`,
        divider,
        `${bullet} Confirma tu acceso en 10 minutos`,
        `${bullet} No modificar datos, facturacion ni hacer compras dentro de la app.`,
        ...(profile == null ? [] : [`${bullet} Máximo 1 dispositivo`]),
        divider,
        "🌸 DUDAS 🌸",
        "* por privado con el admin en turno",
        divider,
        "🎬 Códigos",
        "https://chat.whatsapp.com/KZEJfWL6votEMAC6E1nF8k?s=cl&p=a&mlu=2",
        divider,
        "📝 Página de reportes",
        "https://lunali-reportscare.jdiegu.online/login",
        `${bullet} Respuesta de reportes de *24 a 72 hrs*`,
        divider,
        `Atendió: ${seller}`,
      ].join("\n"));
      toast.success("Plantilla copiada");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo copiar la plantilla.");
    } finally {
      setBusy(false);
    }
  }
  return <Button type="button" variant="outline" disabled={busy} onClick={() => void copyTemplate()}>
    <Copy size={16} />{busy ? "Copiando…" : "Copiar plantilla"}
  </Button>;
}
