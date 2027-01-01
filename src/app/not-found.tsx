import Link from "next/link";

export default function NotFound() {
  return <main className="workspace-content"><h1>Página no encontrada</h1>
    <p>Verifica la dirección o vuelve al inventario.</p>
    <Link href="/" className="text-link">Volver al inicio</Link>
  </main>;
}
