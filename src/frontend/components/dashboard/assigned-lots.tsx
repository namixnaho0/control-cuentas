"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleCheck, ClipboardList, Copy, Eye, FolderOpen, Hourglass, Layers3, Pencil, Search, TriangleAlert, Users } from "lucide-react";
import { toast } from "sonner";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { Heading } from "@/components/shared/heading";
import { PlatformLogo, platformAccent } from "@/components/shared/platform-logo";
import { Empty, Failure, Pagination, Pending } from "@/components/shared/states";
import { Secrets } from "@/components/shared/secret";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { calendarDate, date, mexicoDay, number, stateLabel } from "@/lib/utils/format";
import { reasons, reviewStates, type AssignedLot, type ReviewItem } from "@/features/inventario/revision";
import type { Profile } from "@/types/profile";
import type { Page, Platform } from "@/types/data";
import "./overview.css";
import "./revision-board.css";

async function copyTaskValue(value: string, message: string) {
  try { await navigator.clipboard.writeText(value); toast.success(message); }
  catch { toast.error("No se pudo copiar."); }
}

export function AssignedLots({ profile, initialLot }: { profile: Profile; initialLot?: string }) {
  const [current, setCurrent] = useState(initialLot ?? "");
  const [lotPage, setLotPage] = useState(1);
  const [all, setAll] = useState(false);
  const [platform, setPlatform] = useState("");
  const [view, setView] = useState("tasks");
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [queueOpen, setQueueOpen] = useState(true);
  const admin = profile.rol === "ADMIN";
  const resultView = view === "approved" ? "APROBADA" : view === "reported" ? "REPORTADA" : null;
  const platforms = useApi<Page<Platform>>("plataformas?limit=100");
  const scope = new URLSearchParams({ page: String(lotPage) });
  if (admin && all) scope.set("todos", "1");
  if (platform) scope.set("plataforma_id", platform);
  if (view === "open") scope.set("abiertos", "1");
  const lots = useApi<Page<AssignedLot> & { abiertos: number; lotes: number; resultados: Record<ReviewItem["estado"], number> }>(`revision/lotes?${scope}`, true, 30_000);
  const active = lots.data?.items.find((lot) => lot.id === current) ?? lots.data?.items[0];
  function changeView(next: string, state: string) {
    setView(next); setFilter(state); setLotPage(1);
  }
  const metrics = [
    { label: "Pendientes", count: lots.data?.resultados.PENDIENTE, Icon: ClipboardList, state: "PENDIENTE", view: "tasks" },
    { label: "Revisadas", count: lots.data?.resultados.APROBADA, Icon: CircleCheck, state: "APROBADA", view: "approved" },
    { label: "Reportadas", count: lots.data?.resultados.REPORTADA, Icon: TriangleAlert, state: "REPORTADA", view: "reported" },
    { label: "Mis lotes", count: lots.data?.lotes, Icon: Layers3, state: "", view: "tasks" },
    { label: "En revisión", count: lots.data?.abiertos, Icon: Users, state: "PENDIENTE", view: "open" },
  ];
  return <div className="overview review-workspace assigned-workspace">
    <Heading title="Mis Tareas" description="Marca las cuentas una por una y aplica el resultado a las seleccionadas.">
      <Button variant="outline" asChild><Link href="/revision"><FolderOpen size={17} />Apartar cuentas</Link></Button>
    </Heading>
    <section className="overview-metrics task-metrics" aria-label="Indicadores de mis tareas">
      {metrics.map(({ label, count, Icon, state, view: target }) => <button type="button" key={label} className="overview-metric"
        aria-pressed={view === target && filter === state} onClick={() => changeView(target, state)}>
        <span className="overview-metric-icon"><Icon size={22} aria-hidden="true" /></span>
        <span>{label}<strong>{count === undefined ? "—" : number(count)}</strong></span>
      </button>)}
    </section>
    <div className="task-toolbar">
      <div className="overview-segment task-views" role="group" aria-label="Vista de tareas">
        <button type="button" aria-pressed={view === "tasks"} onClick={() => changeView("tasks", "")}><ClipboardList size={15} />Mis tareas</button>
        <button type="button" aria-pressed={view === "open"} onClick={() => changeView("open", "PENDIENTE")}><Hourglass size={15} />En revisión</button>
        <button type="button" aria-pressed={view === "approved"} onClick={() => changeView("approved", "APROBADA")}><CircleCheck size={15} />Revisadas</button>
        <button type="button" aria-pressed={view === "reported"} onClick={() => changeView("reported", "REPORTADA")}><TriangleAlert size={15} />Reportadas</button>
      </div>
      <select aria-label="Plataforma" value={platform} onChange={(event) => { setPlatform(event.target.value); setLotPage(1); }}>
        <option value="">Plataforma: Todas</option>{platforms.data?.items.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
      </select>
      <select aria-label="Estado de la cuenta" value={filter} onChange={(event) => {
        const state = event.target.value;
        changeView(state === "APROBADA" ? "approved" : state === "REPORTADA" ? "reported" : view === "open" ? "open" : "tasks", state);
      }}>
        <option value="">Estado: Todos</option>{reviewStates.map((state) => <option key={state} value={state}>{stateLabel(state)}</option>)}
      </select>
      <label className="platform-search"><Search size={17} aria-hidden="true" /><span className="sr-only">{resultView ? "Buscar correo en resultados" : "Buscar correo del lote"}</span>
        <input type="search" placeholder="Buscar por correo…" maxLength={254} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {admin && <label className="check task-scope"><input type="checkbox" checked={all} onChange={(event) => { setAll(event.target.checked); setLotPage(1); }} />Todos los lotes</label>}
    </div>
    {resultView ? <TaskResults key={JSON.stringify([resultView, platform, query, all])} state={resultView} platform={platform} query={query} all={admin && all}
      actorId={profile.id} onReopen={(lot) => { setCurrent(lot); changeView("open", "PENDIENTE"); }} /> :
      lots.error ? <Failure error={lots.error} retry={() => void lots.refetch()} /> : !lots.data ? <Pending /> :
      <div className="review-workbench" data-queue-open={queueOpen}>
        <aside className="panel review-queue" aria-label={all ? "Lotes asignados" : "Mis lotes"}>
          <button type="button" className="task-queue-toggle" aria-expanded={queueOpen} aria-controls="task-lot-queue"
            aria-label={queueOpen ? "Cerrar bandeja de lotes" : "Abrir bandeja de lotes"} onClick={() => setQueueOpen(!queueOpen)}>
            {queueOpen ? <>
              <span>{all ? "Lotes asignados" : "Mis lotes"}</span>
              <span className="review-counter">{number(lots.data.total)}</span>
              <ChevronLeft size={16} aria-hidden="true" />
            </> : <ClipboardList size={20} aria-hidden="true" />}
          </button>
          <div id="task-lot-queue" hidden={!queueOpen}>
          {lots.data.items.length ? <ul>{lots.data.items.map((lot) => <li key={lot.id}>
            <button type="button" className="review-queue-row" aria-pressed={lot.id === active?.id} aria-controls="detalle-lote"
              style={{ "--platform": platformAccent(lot.plataforma.slug, lot.plataforma.color) } as CSSProperties} onClick={() => {
                setCurrent(lot.id);
                if (window.matchMedia("(max-width: 690px)").matches) document.getElementById("detalle-lote")?.scrollIntoView({ block: "start" });
              }}>
              <span className="review-brand"><PlatformLogo slug={lot.plataforma.slug} icon={lot.plataforma.icono} /></span>
              <span className="review-row-label">
                <span className="task-lot-title"><strong>Lote #{lot.id.slice(0, 8)}</strong><span className="badge" data-state={lot.cerrado_at ? "CERRADO" : "EN_REVISION"}>{lot.cerrado_at ? "Cerrado" : "En revisión"}</span></span>
                <small>{lot.plataforma.nombre} · {number(lot.cantidad)} cuentas</small>
              </span>
              <ChevronRight className="review-row-arrow" size={15} aria-hidden="true" />
              <span className="task-lot-progress">
                <progress className="review-progress" aria-label="Progreso del lote" max={lot.cantidad} value={lot.procesadas} />
                <small>{number(lot.procesadas)} / {number(lot.cantidad)} ({Math.round(lot.procesadas / lot.cantidad * 100)}%)</small>
              </span>
            </button>
          </li>)}</ul> : <Empty text="Todavía no hay lotes asignados en esta vista." />}
          {lots.data.total > lots.data.limit && <Pagination {...lots.data} change={setLotPage} />}
          </div>
        </aside>
        {active && <LotDetail key={JSON.stringify([active.id, filter, query])} lot={active} query={query} filter={filter} owned={active.revisor_id === profile.id} admin={admin} />}
      </div>}
  </div>;
}

function TaskResults({ state, platform, query, all, actorId, onReopen }: {
  state: "APROBADA" | "REPORTADA"; platform: string; query: string; all: boolean; actorId: string; onReopen: (lot: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<{ id: string; correo: string } | null>(null);
  const params = new URLSearchParams({ resultados: state, page: String(page), limit: "10", q: query, credenciales: "1" });
  if (platform) params.set("plataforma_id", platform);
  if (all) params.set("todos", "1");
  const rows = useApi<Page<Pick<ReviewItem, "id" | "correo" | "panel" | "estado" | "cargado_at" | "fecha_vencimiento"> & {
    plataformas: Pick<Platform, "nombre" | "slug" | "icono">;
    lotes_revision: { revisor_id: string };
    contrasena?: string;
  }>>(`revision/cuentas?${params}`, true, 30_000);
  return <section className="panel review-detail" aria-label={state === "APROBADA" ? "Cuentas revisadas" : "Cuentas reportadas"}>
    <h2>{state === "APROBADA" ? "Cuentas revisadas" : "Cuentas reportadas"}</h2>
    {rows.error ? <Failure error={rows.error} retry={() => void rows.refetch()} /> : !rows.data ? <Pending /> :
      !rows.data.items.length ? <Empty text="No hay cuentas con estos filtros." /> : <>
        <div className="task-table-scroll" tabIndex={0} aria-label="Tabla de resultados">
          <table className="task-table" aria-label="Resultados de revisión">
            <thead><tr><th scope="col">Correo y contraseña</th><th scope="col">Panel</th><th scope="col">Fechas</th><th scope="col">Días restantes</th><th scope="col">Acciones</th></tr></thead>
            <tbody>{rows.data.items.map((item) => <tr className="lot-account-row" key={item.id}>
              <td><div className="lot-email"><strong>{item.correo}</strong><small>{item.plataformas.nombre}</small>
                <div className="task-credentials"><button type="button" aria-label={`Copiar correo de ${item.correo}`} onClick={() => void copyTaskValue(item.correo, "Correo copiado")}><Copy size={14} /></button></div>
                <ResultPassword id={item.id} email={item.correo} value={item.contrasena} canRegister={item.lotes_revision.revisor_id === actorId} />
              </div></td>
              <td>{item.panel || "Sin panel"}</td>
              <td><TaskDates entered={item.cargado_at} expires={item.fecha_vencimiento} /></td>
              <td><TaskDays expiry={item.fecha_vencimiento} /></td>
              <td><div className="task-row-actions">
              <span className="badge" data-state={state === "APROBADA" ? "DISPONIBLE" : "REPORTADA"}>{stateLabel(item.estado)}</span>
              {item.lotes_revision.revisor_id === actorId && <Button variant="outline" onClick={() => setEditing(item)}
                aria-label={`Editar resultado de ${item.correo}`}><Pencil size={14} />Editar</Button>}
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>
        {rows.data.total > rows.data.limit && <Pagination {...rows.data} change={setPage} />}
      </>}
    {editing && <EditTaskResult item={editing} state={state} close={() => setEditing(null)} onSaved={(lot, result) => {
      setEditing(null);
      setPage(1);
      if (result === "PENDIENTE") onReopen(lot);
    }} />}
  </section>;
}

const taskResultLabels = { PENDIENTE: "En revisión", APROBADA: "Buena", REPORTADA: "Reportada" };

function ResultPassword({ id, email, value, canRegister }: { id: string; email: string; value?: string; canRegister: boolean }) {
  const [open, setOpen] = useState(false);
  const { run, busy } = useAction();
  if (value !== undefined) return <div className="task-password"><code>{value}</code>
    <div className="task-credentials"><button type="button" aria-label={`Copiar contraseña de ${email}`}
      onClick={() => void copyTaskValue(value, "Contraseña copiada")}><Copy size={14} /></button></div>
  </div>;
  if (!canRegister) return null;
  return <>
    <Button type="button" variant="outline" className="task-reset-password" onClick={() => setOpen(true)}>Reestablecer</Button>
    {open && <Modal open onClose={() => { if (!busy) setOpen(false); }} title="Registrar contraseña">
      <form className="form-stack" onSubmit={async (event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        if (await run(`revision/${id}/contrasena`, "PATCH", { contrasena: fields.get("contrasena"), resultado: true }, "Contraseña guardada")) setOpen(false);
      }}>
        <p className="break-all">{email}</p>
        <label>Contraseña<input name="contrasena" type="text" autoComplete="off" required maxLength={1024} /></label>
        <Button disabled={busy}>Guardar contraseña</Button>
      </form>
    </Modal>}
  </>;
}

function TaskDays({ expiry }: { expiry: string }) {
  const days = (Date.parse(expiry) - Date.parse(mexicoDay())) / 86_400_000;
  return <span className="badge task-days" data-state={days < 0 ? "REPORTADA" : days <= 7 ? "Stock bajo" : "DISPONIBLE"}><CalendarDays size={13} />{number(days)} días</span>;
}

function TaskDates({ entered, expires }: { entered: string; expires: string }) {
  return <div className="task-date-stack">
    <span><small>Ingreso</small> {calendarDate(entered.slice(0, 10))}</span>
    <span><small>Vencimiento</small> {calendarDate(expires)}</span>
  </div>;
}

function EditTaskResult({ item, state, close, onSaved }: {
  item: { id: string; correo: string }; state: "APROBADA" | "REPORTADA"; close: () => void;
  onSaved: (lot: string, result: ReviewItem["estado"]) => void;
}) {
  const [result, setResult] = useState<ReviewItem["estado"]>("PENDIENTE");
  const [reason, setReason] = useState<string>(reasons[0]);
  const { run, busy } = useAction();
  return <Modal open onClose={() => { if (!busy) close(); }} title="Editar resultado">
    <form className="form-stack" onSubmit={async (event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const saved = await run<string>(`revision/${item.id}/resultado`, "PATCH", {
        anterior: state, resultado: result,
        ...(result === "REPORTADA" && { motivo: reason, detalle: fields.get("detalle") }),
        ...(state === "REPORTADA" && { contrasena: fields.get("contrasena") }),
      }, "Resultado actualizado");
      if (saved) onSaved(saved, result);
    }}>
      <p className="break-all"><strong>{item.correo}</strong> · {taskResultLabels[state]}</p>
      <label>Nuevo resultado<select value={result} onChange={(event) => setResult(event.target.value as ReviewItem["estado"])}>
        {reviewStates.filter((value) => value !== state).map((value) => <option key={value} value={value}>{taskResultLabels[value]}</option>)}
      </select></label>
      {state === "APROBADA" && <p>La cuenta dejará de estar disponible en stock hasta que vuelva a marcarse como Buena.</p>}
      {state === "REPORTADA" && <label>Contraseña de la cuenta<input name="contrasena" type="password" autoComplete="new-password" maxLength={1024} required /></label>}
      {result === "REPORTADA" && <>
        <label>Motivo<select value={reason} onChange={(event) => setReason(event.target.value)}>{reasons.map((value) => <option key={value}>{value}</option>)}</select></label>
        {reason === "OTRO" && <label>Describe el motivo<input name="detalle" required maxLength={1000} /></label>}
      </>}
      <Button disabled={busy}>Guardar resultado</Button>
    </form>
  </Modal>;
}

function LotDetail({ lot, owned, admin, query, filter }: { lot: AssignedLot; owned: boolean; admin: boolean; query: string; filter: string }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [visibleSecret, setVisibleSecret] = useState<ReviewItem | null>(null);
  const [editingPassword, setEditingPassword] = useState<string | null>(null);
  const [mode, setMode] = useState<"report" | "release" | null>(null);
  const [reportItem, setReportItem] = useState<ReviewItem | null>(null);
  const [reason, setReason] = useState<string>(reasons[0]);
  const { run, busy } = useAction();
  const canReview = owned && !lot.cerrado_at;
  const params = new URLSearchParams({ lote_id: lot.id, page: String(page), limit: "10", q: query });
  if (filter) params.set("resultado_revision", filter);
  if (owned) params.set("credenciales", "1");
  const rows = useApi<Page<ReviewItem & { contrasena?: string }>>(`revision/cuentas?${params}`);
  const pageCount = rows.data ? Math.ceil(rows.data.total / rows.data.limit) : 0;
  const firstPage = Math.max(1, Math.min(page - 1, pageCount - 2));
  const selectedCount = canReview ? selected.length : 0;
  const processed = lot.procesadas;
  const reportCount = reportItem ? 1 : selectedCount;
  async function submit(result: "APROBADA" | "REPORTADA", detail?: FormDataEntryValue | null, ids = selected) {
    if (!canReview || !ids.length || busy || editingPassword) return;
    const saved = await run<number>(`revision/${lot.id}/resultados`, "POST", {
      lote_id: lot.id, cuentas: ids, resultado: result,
      ...(result === "REPORTADA" && { motivo: reason, detalle: detail }),
    }, result === "APROBADA" ? "Cuentas enviadas a stock" : "Cuentas enviadas a reportes");
    if (saved) {
      setSelected((previous) => previous.filter((id) => !ids.includes(id)));
      setReportItem(null); setMode(null); setPage(1);
    }
  }
  return <section id="detalle-lote" className="panel review-detail" aria-label={`Lote de ${lot.plataforma.nombre}`}
    style={{ "--platform": platformAccent(lot.plataforma.slug, lot.plataforma.color) } as CSSProperties}>
    <div className="review-detail-head">
      <span className="review-brand"><PlatformLogo slug={lot.plataforma.slug} icon={lot.plataforma.icono} /></span>
      <div>
        <div className="task-heading"><h2>{lot.plataforma.nombre} <span className="review-detail-title">– Lote #{lot.id.slice(0, 8)}</span></h2>
          <span className="badge" data-state={lot.cerrado_at ? "CERRADO" : "EN_REVISION"}>{lot.cerrado_at ? "Cerrado" : "En revisión"}</span></div>
        <div className="task-meta"><span><CalendarDays size={14} />Asignado: {date(lot.asignado_at)}</span>
          <span><Layers3 size={14} />{number(lot.cantidad)} cuentas</span><span><Users size={14} />Asignado a: {owned ? "mí" : lot.revisor.nombre}</span></div>
      </div>
      <div className="task-progress"><div className="task-progress-label"><label htmlFor="task-lot-progress">Progreso del lote</label>
        <strong>{Math.round(processed / lot.cantidad * 100)}%</strong></div>
        <progress id="task-lot-progress" className="review-progress" max={lot.cantidad} value={processed} />
        <span>{number(processed)} de {number(lot.cantidad)} cuentas revisadas</span>
      </div>
    </div>
    {rows.error ? <Failure error={rows.error} retry={() => void rows.refetch()} /> : !rows.data ? <Pending /> : <>
      {rows.data.items.length ? <div className="task-table-scroll" tabIndex={0} aria-label="Tabla de cuentas del lote">
        <table className="task-table" aria-label="Cuentas del lote">
          <thead><tr><th scope="col"><span className="sr-only">Selección</span></th><th scope="col">Correo y contraseña</th>
            <th scope="col">Panel</th><th scope="col">Fechas</th><th scope="col">Días restantes</th><th scope="col">Acciones</th></tr></thead>
          <tbody>
          {rows.data.items.map((item) => {
            const pending = item.estado === "PENDIENTE";
            const secret = item.contrasena;
            return <tr className="lot-account-row" key={item.id} data-selected={canReview && pending && selected.includes(item.id)}>
              <td>{canReview && pending && <input type="checkbox" aria-label={`Seleccionar ${item.correo}`} disabled={busy}
                checked={selected.includes(item.id)} onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((ids) => checked ? [...ids, item.id] : ids.filter((id) => id !== item.id));
                }} />}</td>
              <td><div className="lot-email">
                <div className="task-contact-line"><strong>{item.correo}</strong>
                  <div className="task-credentials"><button type="button" aria-label={`Copiar correo de ${item.correo}`} onClick={() => void copyTaskValue(item.correo, "Correo copiado")}><Copy size={14} /></button></div>
                </div>
                {editingPassword === item.id ? <input className="task-password-input" autoFocus type="text" defaultValue={secret}
                aria-label={`Nueva contraseña de ${item.correo}`} maxLength={1024} autoComplete="off"
                onKeyDown={(event) => {
                  if (event.key === "Escape") event.currentTarget.value = secret ?? "";
                  if (event.key === "Enter" || event.key === "Escape") { event.preventDefault(); event.currentTarget.blur(); }
                }}
                onBlur={async (event) => {
                  const value = event.currentTarget.value;
                  if (value && value !== secret) {
                    const saved = await run<string>(`revision/${item.id}/contrasena`, "PATCH", { contrasena: value }, "Contraseña guardada");
                    if (!saved) return;
                    await rows.refetch();
                  } else if (!value) toast.error("La contraseña no puede estar vacía.");
                  setEditingPassword(null);
                }} /> : !pending ? <ResultPassword id={item.id} email={item.correo} value={secret} canRegister={owned} /> : <div className="task-password">
                <code>{secret ?? "—"}</code>
                {secret !== undefined && <div className="task-credentials">
                  <button type="button" aria-label={`Copiar contraseña de ${item.correo}`} onClick={() => void copyTaskValue(secret, "Contraseña copiada")}><Copy size={14} /></button>
                  <button type="button" disabled={busy || Boolean(editingPassword)} aria-label={`Editar contraseña de ${item.correo}`} onClick={() => setEditingPassword(item.id)}><Pencil size={14} /></button>
                  <button type="button" aria-label={`Ver credenciales de ${item.correo}`} onClick={() => setVisibleSecret(item)}><Eye size={15} /></button>
                </div>}
              </div>}
                {item.renovacion && <small>Renovación</small>}{item.atrasada && <small>Cuenta atrasada</small>}
              </div></td>
              <td>{item.panel || "Sin panel"}</td>
              <td><TaskDates entered={item.cargado_at} expires={item.fecha_vencimiento} /></td>
              <td><TaskDays expiry={item.fecha_vencimiento} /></td>
              <td><div className="task-row-actions">
                {canReview && pending ? <>
                  <Button className="lot-approve" variant="outline" disabled={busy || Boolean(editingPassword)} aria-label={`Buena: ${item.correo}`} onClick={() => void submit("APROBADA", null, [item.id])}><Check size={15} />Buena</Button>
                  <Button className="lot-report" variant="outline" disabled={busy || Boolean(editingPassword)} aria-label={`Reportar ${item.correo}`} onClick={() => { setReportItem(item); setMode("report"); }}><TriangleAlert size={14} />Reportar</Button>
                </> : <span className="badge" data-state={item.estado}>{stateLabel(item.estado)}</span>}
              </div></td>
            </tr>;
          })}
          </tbody>
        </table>
      </div> : <Empty text="No hay cuentas con este filtro." />}
      {rows.data.total > 0 && <div className="task-footer">
        <span>Mostrando {(page - 1) * rows.data.limit + 1} – {Math.min(page * rows.data.limit, rows.data.total)} de {number(rows.data.total)} cuentas</span>
        {pageCount > 1 && <nav className="task-pages" aria-label="Páginas de cuentas del lote">
          <Button variant="outline" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15} /></Button>
          {Array.from({ length: Math.min(3, pageCount) }, (_, index) => firstPage + index).map((value) =>
            <Button key={value} variant={value === page ? "default" : "outline"} aria-label={`Página ${value}`}
              aria-current={value === page ? "page" : undefined} onClick={() => setPage(value)}>{value}</Button>)}
          <Button variant="outline" aria-label="Página siguiente" disabled={page >= pageCount} onClick={() => setPage(page + 1)}><ChevronRight size={15} /></Button>
        </nav>}
      </div>}
    </>}
    <div className="lot-actions">
      <span className="review-pill" role="status">{number(selectedCount)} {selectedCount === 1 ? "seleccionada" : "seleccionadas"}</span>
      {canReview && <>
        <Button className="lot-approve" variant="outline" disabled={!selectedCount || busy || Boolean(editingPassword)} onClick={() => void submit("APROBADA")}><Check size={18} />Aprobar cuentas</Button>
        <Button className="lot-report" variant="outline" disabled={!selectedCount || busy || Boolean(editingPassword)} onClick={() => { setReportItem(null); setMode("report"); }}><TriangleAlert size={17} />Reportar cuentas</Button>
        {selectedCount > 0 && <Button variant="ghost" disabled={busy} onClick={() => setSelected([])}>Limpiar selección</Button>}
      </>}
      {admin && !lot.cerrado_at && <Button variant="outline" onClick={() => setMode("release")}>Liberar pendientes</Button>}
    </div>
    <Modal open={Boolean(visibleSecret && canReview)} onClose={() => setVisibleSecret(null)} title="Credenciales de revisión">
      {visibleSecret && canReview && <div className="form-stack" key={visibleSecret.id}>
        <strong className="break-all">{visibleSecret.correo}</strong>
        <p>{visibleSecret.proveedor || "Sin proveedor"} · Vence el {calendarDate(visibleSecret.fecha_vencimiento)}</p>
        <Secrets endpoint={`revision/${visibleSecret.id}/revelar`} />
      </div>}
    </Modal>
    <Modal open={Boolean(mode)} onClose={() => setMode(null)} title={mode === "release" ? "Liberar pendientes" : "Reportar cuentas seleccionadas"}>
      {mode === "report" && <form className="form-stack" onSubmit={(event) => {
        event.preventDefault();
        void submit("REPORTADA", new FormData(event.currentTarget).get("detalle"), reportItem ? [reportItem.id] : selected);
      }}>
        <p>{reportItem ? `Se reportará ${reportItem.correo}.` : `Se aplicará este motivo a ${number(reportCount)} ${reportCount === 1 ? "cuenta seleccionada" : "cuentas seleccionadas"}.`}</p>
        <label>Motivo<select value={reason} onChange={(event) => setReason(event.target.value)}>{reasons.map((value) => <option key={value}>{value}</option>)}</select></label>
        {reason === "OTRO" && <label>Describe el motivo<input name="detalle" required maxLength={1000} /></label>}
        <Button className="lot-report" variant="outline" disabled={busy || !reportCount}>Enviar a reportes</Button>
      </form>}
      {mode === "release" && <div className="form-stack"><p>Las cuentas pendientes vuelven a la cola. Los resultados guardados se conservan.</p>
        <Button disabled={busy} onClick={async () => {
          if (await run(`revision/${lot.id}/liberar`, "POST", undefined, "Cuentas liberadas")) { setSelected([]); setMode(null); }
        }}>Liberar pendientes</Button>
      </div>}
    </Modal>
  </section>;
}
