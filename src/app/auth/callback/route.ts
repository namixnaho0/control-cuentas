import { NextResponse } from "next/server";
import { session } from "@/server/supabase/client";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const token_hash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? url.origin;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.redirect(new URL("/recuperar-contrasena?error=enlace", origin));
  }
  const supabase = await session();
  if (token_hash && (type === "invite" || type === "recovery")) {
    const { error } = await supabase.auth.verifyOtp({ token_hash, type });
    if (!error) return NextResponse.redirect(new URL("/recuperar-contrasena?modo=nueva", origin));
  }
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/recuperar-contrasena?modo=nueva", origin));
  }
  return NextResponse.redirect(new URL("/recuperar-contrasena?error=enlace", origin));
}
