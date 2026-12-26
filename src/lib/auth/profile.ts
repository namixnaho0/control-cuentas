import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { session } from "@/lib/supabase/server";

export type Profile = { id: string; nombre: string; email: string; rol: "ADMIN" | "OPERADOR"; activo: boolean; puede_revelar: boolean };

export const currentProfile = cache(async (): Promise<Profile | null> => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
  const supabase = await session();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("id,nombre,email,rol,activo,puede_revelar").eq("id", user.id).eq("activo", true).maybeSingle();
  return data;
});

export async function requireProfile(admin = false) {
  const profile = await currentProfile();
  if (!profile) redirect("/login");
  if (admin && profile.rol !== "ADMIN") redirect("/dashboard");
  return profile;
}
