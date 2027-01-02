"use client";
import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, CircleCheck, Copy, Mail, RefreshCw, TriangleAlert, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Heading } from "@/components/shared/heading";
import { Empty, Failure, Pagination, Pending } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { PlatformLogo } from "@/components/shared/platform-logo";
import { Secrets } from "@/components/shared/secret";
import { AccountHistory } from "@/components/inventario/account-history";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { date, stateLabel } from "@/lib/utils/format";
import type { Account, Page, Report, ReportState } from "@/types/data";
import styles from "./reports.module.css";

const filters = [
  { state: "", label: "Todos", Icon: null },
  { state: "ABIERTO", label: "Abiertos", Icon: TriangleAlert },
  { state: "EN_REVISION", label: "En revisión", Icon: RefreshCw },
  { state: "RESUELTO", label: "Resueltos", Icon: CircleCheck },
] as const;

function ReportStatus({ state }: { state: ReportState }) {
  const Icon = state === "ABIERTO" ? TriangleAlert : state === "EN_REVISION" ? RefreshCw : CircleCheck;
  return <span className={`badge ${styles.status}`} data-state={state}><Icon size={14} aria-hidden="true" />{stateLabel(state)}</span>;
}

function ReviewToggle({ item }: { item: Report }) {
  const { run, busy } = useAction();
  return <input type="checkbox" checked={item.estado === "EN_REVISION"} disabled={busy}
    aria-label={`Marcar reporte ${item.folio} en revisión`}
    onChange={(event) => {
      const checked = event.target.checked;
      void run(`reportes/${item.id}`, "PATCH", { en_revision: checked }, checked ? "Reporte marcado en revisión" : "Reporte devuelto a abiertos");
    }} />;
}

export function Reports({ admin, actorId }: { admin: boolean; actorId: string }) {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<ReportState | "">("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const data = useApi<Page<Report> & { conteos: Record<ReportState, number> }>(`reportes?page=${page}${filter ? `&estado_reporte=${filter}` : ""}`);
  const counts = data.data?.conteos;
  return <>
    <Heading title="Reportes" description="Consulta incidencias de revisión y cuentas vendidas." />
    <div className={styles.filters} role="group" aria-label="Estado del reporte">
      {filters.map(({ state, label, Icon }) => <Button key={state} type="button" variant={filter === state ? "default" : "outline"}
        aria-pressed={filter === state} onClick={() => { setFilter(state); setPage(1); setExpanded(null); }}>
        {Icon && <Icon size={17} aria-hidden="true" />}{label}
        {counts && <span>({state ? counts[state] : Object.values(counts).reduce((sum, count) => sum + count, 0)})</span>}
      </Button>)}
    </div>
    {data.error ? <Failure error={data.error} retry={() => void data.refetch()} /> : !data.data ? <Pending /> : <>
      {data.data.items.length ? <div className={styles.list}>{data.data.items.map((item) => {
        const platform = item.ciclo?.plataformas ?? item.cuenta?.plataformas;
        const email = item.correo_reportado ?? item.ciclo?.correo ?? item.cuenta?.correo;
        const active = admin && item.estado !== "RESUELTO";
        const open = active && expanded === item.id;
        return <article className={styles.card} key={item.id} data-expanded={open}>
          <div className={styles.row}>
            <div className={styles.toggle}>{active && <ReviewToggle item={item} />}</div>
            <div className={styles.logo}>{platform && <PlatformLogo slug={platform.slug} icon={platform.icono} />}</div>
            <div className={styles.identity}>
              <Link className={styles.title} href={`/reportes/${item.id}`}>#R-{item.folio} · {item.motivo}</Link>
              <span><Mail size={15} aria-hidden="true" />{email ?? "Correo no disponible"}{email && <button type="button"
                aria-label={`Copiar ${email}`} onClick={async () => {
                  try { await navigator.clipboard.writeText(email); toast.success("Correo copiado"); }
                  catch { toast.error("No se pudo copiar el correo."); }
                }}><Copy size={15} /></button>}</span>
            </div>
            <div className={styles.meta}>
              <span><CalendarDays size={15} aria-hidden="true" />Reporte: {date(item.fecha_reporte)}</span>
              <span><UserRound size={15} aria-hidden="true" />Asignado: {item.revisor_id === actorId ? "Yo" : item.revisor?.nombre ?? "—"}</span>
            </div>
            <div className={styles.end}>
              <ReportStatus state={item.estado} />
              {active && <Button type="button" variant="ghost" aria-expanded={open} aria-label={`Acciones del reporte ${item.folio}`}
                onClick={() => setExpanded(open ? null : item.id)}><ChevronDown size={17} aria-hidden="true" /></Button>}
            </div>
          </div>
          {open && <div className={styles.expanded}><ReportActions item={item} done={() => setExpanded(null)} /></div>}
        </article>;
      })}</div> : <Empty text="No hay reportes con este estado." />}
      <Pagination {...data.data} change={setPage} />
    </>}
  </>;
}

export function ReportDetail({ id, admin }: { id: string; admin: boolean }) {
  const result = useApi<Report>(`reportes/${id}`);
  const identity = result.data?.cuenta_reemplazo_id ?? result.data?.cuenta_id ?? result.data?.ciclo?.cuenta_id;
  const account = useApi<Account>(`cuentas/${identity}`, Boolean(identity));
  if (result.error) return <Failure error={result.error} retry={() => void result.refetch()} />;
  if (!result.data) return <Pending />;
  const item = result.data;
  return <><Link href="/reportes" className="text-link">‹ Reportes</Link>
    <Heading title={item.motivo} description={`Reportado el ${date(item.fecha_reporte)}`} />
    <div className="panel form-stack"><ReportStatus state={item.estado} />
      <p>Correo reportado: <strong>{item.correo_reportado ?? item.ciclo?.correo ?? account.data?.correo ?? "Cuenta asociada"}</strong></p>
      {account.data && <p>Correo vigente: <strong>{account.data.correo}</strong></p>}
      {item.perfil!==null && <p>Perfil {String(item.perfil).padStart(2,"0")}</p>}
      <p>{item.descripcion || "Sin observaciones"}</p>
      {item.ciclo && <p>{item.ciclo.plataformas.nombre} · {item.ciclo.proveedor || "Sin proveedor"}{item.ciclo.renovacion && " · Renovación"}</p>}
      {item.fecha_resolucion && <p>Resuelto el {date(item.fecha_resolucion)}</p>}
      {admin && item.estado !== "RESUELTO" && <>
        <label className="check"><ReviewToggle item={item} />Marcar en revisión</label>
        <ReportActions item={item} />
      </>}
      {identity && <details><summary>Ver historial de la cuenta</summary><AccountHistory id={identity} /></details>}
      {admin && item.cuenta_reemplazo_id && <Secrets endpoint={`reportes/${id}/copiar`} label="Ver credenciales del reemplazo" />}
    </div>
  </>;
}

function ReportActions({ item, done }: { item: Report; done?: () => void }) {
  const [replace, setReplace] = useState(false);
  const { run, busy } = useAction();
  return <div className="form-stack">
    <div className="actions">
      {item.perfil === null && <Button type="button" variant="outline" disabled={busy} aria-expanded={replace} onClick={() => setReplace(!replace)}>Reemplazar</Button>}
      {(["REACTIVADA", "REASIGNADA"] as const).map((resultado) => <Button key={resultado} type="button" variant="outline" disabled={busy} onClick={async () => {
        if (await run(`reportes/${item.id}/reenviar`, "POST", { resultado }, "Cuenta enviada a revisión")) done?.();
      }}>{stateLabel(resultado)}</Button>)}
    </div>
    {replace && <form className={styles.replacement} onSubmit={async (event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      if (await run(`reportes/${item.id}/reemplazar-credenciales`, "POST", {
        correo: fields.get("correo"), contrasena: fields.get("contrasena"),
      }, "Cuenta reemplazada")) { setReplace(false); done?.(); }
    }}>
      <label>Correo nuevo<input type="email" name="correo" maxLength={254} required /></label>
      <label>Contraseña nueva<input type="password" name="contrasena" maxLength={1024} autoComplete="new-password" required /></label>
      <Button disabled={busy}>Guardar reemplazo</Button>
    </form>}
  </div>;
}
