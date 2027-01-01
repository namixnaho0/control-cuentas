"use client";
import { useActionState } from "react";
import { authenticate } from "@/server/auth/actions";
import { Button } from "@/components/ui/button";

export function AuthForm({ mode }: { mode: "login" | "recuperar" | "nueva" }) {
  const [message, action, pending] = useActionState(authenticate, "");
  return <form action={action} className="form-stack">
    <input type="hidden" name="modo" value={mode} />
    {mode !== "nueva" && <label>Correo electrónico<input name="email" type="email" autoComplete="email" required /></label>}
    {mode !== "recuperar" && <label>Contraseña<input name="password" type="password" autoComplete={mode === "nueva" ? "new-password" : "current-password"} minLength={mode === "nueva" ? 12 : 1} required /></label>}
    {message && <p className="message" role="status">{message}</p>}
    <Button disabled={pending}>{pending ? "Procesando…" : { login: "Iniciar sesión", recuperar: "Enviar enlace", nueva: "Guardar contraseña" }[mode]}</Button>
  </form>;
}
