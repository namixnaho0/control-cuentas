import Image from "next/image";
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="auth-shell"><section className="auth-panel">
    <div className="brand"><Image src="/control.svg" width={40} height={40} alt="" />Control de cuentas</div>
    {children}
  </section><aside className="auth-aside" aria-hidden="true"><div className="broadcast"><span /><span /><span /><b>▶</b></div>
    <div><h2>Inventario en orden.</h2><p>Stock, entregas y reportes por plataforma.</p></div></aside></main>;
}
