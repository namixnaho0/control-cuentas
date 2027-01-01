import Link from "next/link";
import { AuthForm } from "@/components/auth/form";
import { currentProfile } from "@/server/auth/profile";
export default async function Recovery({ searchParams }: { searchParams: Promise<{ modo?: string; error?: string }> }) {
  const { modo, error } = await searchParams;
  const reset = modo === "nueva" && Boolean(await currentProfile());
  return <div className="auth-content"><h1>{reset ? "Nueva contraseña" : "Recupera tu acceso"}</h1>
    {error && <p className="message" role="alert">El enlace venció o no es válido. Solicita uno nuevo.</p>}
    <p>{reset ? "Usa al menos 12 caracteres." : "Te enviaremos un enlace a tu correo."}</p>
    <AuthForm mode={reset ? "nueva" : "recuperar"} /><Link className="text-link" href="/login">Volver al inicio de sesión</Link></div>;
}
