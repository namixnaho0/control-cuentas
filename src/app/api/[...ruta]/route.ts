import { ZodError } from "zod";
import { currentProfile } from "@/server/auth/profile";
import { HttpError } from "@/server/repositories/inventory";
import { operation } from "@/server/services/operations";

type Context = { params: Promise<{ ruta: string[] }> };
const headers = { "Cache-Control": "no-store" };

async function handler(request: Request, context: Context) {
  try {
    const actor = await currentProfile();
    if (!actor) throw new HttpError(401, "Inicia sesión para continuar.");
    if (request.method !== "GET") {
      const expected = new URL(process.env.NEXT_PUBLIC_APP_URL ?? request.url).origin;
      if (request.headers.get("origin") !== expected) throw new HttpError(403, "Origen no autorizado.");
    }
    const result = await operation(request, (await context.params).ruta, actor);
    return result instanceof Response ? result : Response.json(result, { headers });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : error instanceof ZodError ? 400 : 500;
    const message = error instanceof HttpError ? error.message : error instanceof ZodError
      ? `Verifica los campos: ${error.issues.map((issue) => issue.path.join(".") || "datos").join(", ")}.`
      : "No se pudo completar la operación.";
    return Response.json({ error: message }, { status, headers: { ...headers, ...(status === 429 ? { "Retry-After": "60" } : {}) } });
  }
}

export { handler as GET, handler as POST, handler as PATCH, handler as DELETE };
