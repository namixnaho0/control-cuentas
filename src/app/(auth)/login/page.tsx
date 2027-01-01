import Link from "next/link";
import { AuthForm } from "@/components/auth/form";
export default function Login() {
  return <div className="auth-content"><h1>Inicia sesión</h1><p>Accede a tu espacio de trabajo privado.</p><AuthForm mode="login" />
    <Link className="text-link" href="/recuperar-contrasena">¿Olvidaste tu contraseña?</Link></div>;
}
