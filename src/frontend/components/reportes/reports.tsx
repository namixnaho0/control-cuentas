"use client";
import { useState } from "react";
import Link from "next/link";
import { Heading } from "@/components/shared/heading";
import { Empty, Failure, Pagination, Pending } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Secrets } from "@/components/shared/secret";
import { AccountHistory } from "@/components/inventario/account-history";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { date, stateLabel } from "@/lib/utils/format";
import type { Account, Page, Report } from "@/types/data";

export function Reports() {
  const [page, setPage] = useState(1);
  const data = useApi<Page<Report>>(`reportes?page=${page}`);
  return <>
    <Heading title="Reportes" description="Consulta incidencias de revisión y cuentas vendidas." />
    {data.error ? <Failure error={data.error} retry={() => void data.refetch()} /> : !data.data ? <Pending /> : <>
      {data.data.items.length ? <div className="list">{data.data.items.map((item) => <Link className="list-row" key={item.id} href={`/reportes/${item.id}`}>
        <div><strong>{item.motivo}</strong><p>{item.correo_reportado ? `${item.correo_reportado} · ` : ""}{item.ciclo ? `${item.ciclo.plataformas.nombre} · ` : ""}{date(item.fecha_reporte)}</p></div><span className="badge" data-state={item.estado}>{stateLabel(item.estado)}</span>
      </Link>)}</div> : <Empty text="Todavía no hay cuentas reportadas." />}
      <Pagination {...data.data} change={setPage} />
    </>}
  </>;
}

export function ReportDetail({ id, admin }: { id: string; admin: boolean }) {
  const [mode, setMode] = useState<"revisar" | "resolver" | "reemplazar" | "identidad" | "historial" | null>(null);
  const result = useApi<Report>(`reportes/${id}`);
  const identity = result.data?.cuenta_reemplazo_id ?? result.data?.cuenta_id ?? result.data?.ciclo?.cuenta_id;
  const account = useApi<Account>(`cuentas/${identity}`, Boolean(identity));
  const { run, busy } = useAction();
  if (result.error) return <Failure error={result.error} retry={() => void result.refetch()} />;
  if (!result.data) return <Pending />;
  const item = result.data;
  return <><Link href="/reportes" className="text-link">‹ Reportes</Link>
    <Heading title={item.motivo} description={`Reportado el ${date(item.fecha_reporte)}`} />
    <div className="panel form-stack"><span className="badge" data-state={item.estado}>{stateLabel(item.estado)}</span>
      <p>Correo reportado: <strong>{item.correo_reportado ?? item.ciclo?.correo ?? account.data?.correo ?? "Cuenta asociada"}</strong></p>
      {account.data && <p>Correo vigente: <strong>{account.data.correo}</strong></p>}
      {item.perfil!==null && <p>Perfil {String(item.perfil).padStart(2,"0")}</p>}
      <p>{item.descripcion || "Sin observaciones"}</p>
      {item.ciclo && <p>{item.ciclo.plataformas.nombre} · {item.ciclo.proveedor || "Sin proveedor"}{item.ciclo.renovacion && " · Renovación"}</p>}
      {item.fecha_resolucion && <p>Resuelto el {date(item.fecha_resolucion)}</p>}
      {admin && item.estado !== "RESUELTO" && <div className="actions">
        <Button variant="outline" onClick={() => setMode("revisar")}>Marcar en revisión</Button>
        <Button variant="outline" onClick={() => setMode("resolver")}>Resolver sin reemplazo</Button>
        {item.perfil===null && <Button onClick={() => setMode(item.admite_cambio_correo ? "identidad" : "reemplazar")}>Reemplazar</Button>}
        {item.perfil===null && !item.ciclo && item.admite_cambio_correo && <Button variant="outline" onClick={() => setMode("reemplazar")}>Usar cuenta de stock</Button>}
      </div>}
      {identity && <div className="actions"><Button variant="outline" onClick={() => setMode("historial")}>Ver historial de la cuenta</Button></div>}
      {admin && item.cuenta_reemplazo_id && <Secrets endpoint={`reportes/${id}/copiar`} label="Ver credenciales del reemplazo" />}
    </div>
    <Modal title={mode === "historial" ? "Historial de la cuenta" : mode === "identidad" || mode === "reemplazar" ? "Reemplazar cuenta" : mode === "resolver" ? "Resolver reporte" : "Marcar en revisión"} open={Boolean(mode)} onClose={() => setMode(null)}>
      {mode === "historial" && identity ? <AccountHistory id={identity} /> : <form className="form-stack" key={mode} onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const saved = mode === "revisar" ? await run(`reportes/${id}`, "PATCH", { descripcion: form.get("descripcion") })
          : mode === "identidad" ? await run(`reportes/${id}/reemplazar-credenciales`, "POST", { correo: form.get("correo"), contrasena: form.get("contrasena") }, "Correo vigente actualizado")
            : await run(`reportes/${id}/${mode}`, "POST");
        if (saved) setMode(null);
      }}>
        {mode === "identidad" ? <>
          <p>Usa credenciales que ya hayas verificado. El correo nuevo quedará vigente en este registro y el anterior se conservará en el historial.</p>
          <label>Correo nuevo<input type="email" name="correo" maxLength={254} required /></label>
          <label>Contraseña nueva<input type="password" name="contrasena" maxLength={1024} autoComplete="new-password" required /></label>
        </> : mode === "revisar" ? <label>Observaciones<textarea defaultValue={item.descripcion ?? ""} name="descripcion" maxLength={1000} /></label>
          : <p>{mode === "reemplazar" ? "Se asignará la cuenta disponible más antigua de la misma plataforma." : item.ciclo ? "El reporte se cerrará sin agregar la cuenta a stock." : item.perfil!==null?"Se quitará el bloqueo de este reporte. Si el perfil ya se vendió, seguirá vendido.":"Se cerrará el reporte de la cuenta."}</p>}
        <Button disabled={busy}>Confirmar</Button>
      </form>}
    </Modal>
  </>;
}
