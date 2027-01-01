import { createClient } from "@supabase/supabase-js";

const endpoint = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
if (!["localhost", "127.0.0.1"].includes(endpoint.hostname) || process.env.E2E_SUPABASE_TEST !== "1") {
  throw new Error("La carga de usuarios de prueba requiere un Supabase local desechable.");
}
const client = createClient(endpoint.toString(), process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

for (const kind of ["ADMIN", "OPERATOR"]) {
  const email = process.env[`E2E_${kind}_EMAIL`];
  const password = process.env[`E2E_${kind}_PASSWORD`];
  if (!email || !password) throw new Error(`Faltan las variables para el usuario ${kind}.`);
  const { data, error } = await client.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`No se pudo crear el usuario ${kind}: ${error.code}`);
  const { error: profile } = await client.from("profiles").insert({
    id: data.user.id, nombre: kind, email, rol: kind === "ADMIN" ? "ADMIN" : "OPERADOR",
    activo: true, puede_revelar: false,
  });
  if (profile) throw new Error(`No se pudo crear el perfil ${kind}: ${profile.code}`);
}
