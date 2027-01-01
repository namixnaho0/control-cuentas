import "server-only";
import { timingSafeEqual } from "node:crypto";
import { database } from "@/server/supabase/client";

const noStore = { "Cache-Control": "no-store" };

export async function dispatchReviewNotices(request: Request) {
  const secret = process.env.CRON_SECRET;
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return Response.json({ error: "No autorizado." }, { status: 401, headers: noStore });
  }
  const db = database();
  const deadlines = await db.rpc("actualizar_plazos_revision");
  if (deadlines.error) return Response.json({ error: "No se pudieron procesar los plazos." }, { status: 503, headers: noStore });

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.REVIEW_EMAIL_FROM;
  if (!apiKey || !from) return Response.json({ error: "Falta configurar el envío de correo." }, { status: 503, headers: noStore });

  const jobs = await db.rpc("reservar_avisos_revision");
  if (jobs.error) return Response.json({ error: "No se pudo leer la cola de notificaciones." }, { status: 503, headers: noStore });
  const sent = await Promise.all((jobs.data ?? []).map(async (job: { id: string; destinatario: string; tipo: 24 | 48; plataforma: string; pendientes: number }) => {
    try {
      const result = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `review/${job.id}` },
        body: JSON.stringify({
          from, to: [job.destinatario],
          subject: job.tipo === 48 ? `Cuentas liberadas · ${job.plataforma}` : `Revisión pendiente · ${job.plataforma}`,
          text: job.tipo === 48
            ? `Pasaron 48 horas. Las ${job.pendientes} cuentas sin resultado de ${job.plataforma} regresaron a la cola como CUENTA ATRASADA.`
            : `La asignación de ${job.plataforma} lleva 24 horas y tiene ${job.pendientes} cuentas sin resultado.`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!result.ok) return false;
      const saved = await db.from("avisos_revision").update({ enviado_at: new Date().toISOString() }).eq("id", job.id);
      return !saved.error;
    } catch { return false; }
  }));
  return Response.json({ enviados: sent.filter(Boolean).length, pendientes: sent.filter((value) => !value).length }, {
    status: sent.some((value) => !value) ? 503 : 200, headers: noStore,
  });
}
