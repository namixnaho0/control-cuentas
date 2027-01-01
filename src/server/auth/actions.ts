"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { session } from "@/server/supabase/client";
import { email } from "@/lib/validations/schemas";

export async function authenticate(_: string, form: FormData) {
  const mode = form.get("modo");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return "Configura la conexión con Supabase para continuar.";
  }
  const supabase = await session();
  if (mode === "nueva") {
    const password = z.string().min(12).max(128).safeParse(form.get("password"));
    if (!password.success) return "Escribe una contraseña de al menos 12 caracteres.";
    const { error } = await supabase.auth.updateUser({ password: password.data });
    if (error) return "No se pudo cambiar la contraseña. Solicita un enlace nuevo.";
    redirect("/");
  }
  const address = email.safeParse(form.get("email"));
  if (!address.success) return "Escribe un correo electrónico válido.";
  if (mode === "recuperar") {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) return "La URL de la aplicación todavía no está configurada.";
    const { error } = await supabase.auth.resetPasswordForEmail(address.data, {
      redirectTo: new URL("/auth/callback", appUrl).toString(),
    });
    if (error?.status === 429) return "Espera un momento antes de volver a solicitar el enlace.";
    return "Si el correo está registrado, recibirás un enlace de recuperación.";
  }
  const password = z.string().min(1).max(128).safeParse(form.get("password"));
  if (!password.success) return "Escribe tu contraseña.";
  const { error } = await supabase.auth.signInWithPassword({ email: address.data, password: password.data });
  if (error) return "No se pudo iniciar sesión. Verifica los datos o inténtalo más tarde.";
  const { data } = await supabase.from("profiles").select("activo").maybeSingle();
  if (!data?.activo) {
    await supabase.auth.signOut();
    return "Tu acceso no está habilitado.";
  }
  redirect("/dashboard");
}

export async function logout() {
  const supabase = await session();
  await supabase.auth.signOut();
  redirect("/login");
}
