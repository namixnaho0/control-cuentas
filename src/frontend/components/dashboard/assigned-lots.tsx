"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { Check, ChevronRight, Eye, FolderOpen, Search, TriangleAlert } from "lucide-react";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { Heading } from "@/components/shared/heading";
import { PlatformLogo, platformAccent } from "@/components/shared/platform-logo";
import { Empty, Failure, Pagination, Pending } from "@/components/shared/states";
import { Secrets } from "@/components/shared/secret";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { calendarDate, date, number, stateLabel } from "@/lib/utils/format";
import { reasons, reviewStates, type AssignedLot, type ReviewItem } from "@/features/inventario/revision";
import type { Profile } from "@/types/profile";
import type { Page } from "@/types/data";
import "./overview.css";
import "./revision-board.css";

export function AssignedLots({ profile, initialLot }: { profile: Profile; initialLot?: string }) {
  const [current, setCurrent] = useState(initialLot ?? "");
  const [lotPage, setLotPage] = useState(1);
  const [all, setAll] = useState(false);
  const admin = profile.rol === "ADMIN";
  const lots = useApi<Page<AssignedLot>>(`revision/lotes?page=${lotPage}${admin && all ? "&todos=1" : ""}`, true, 30_000);
  const active = lots.data?.items.find((lot) => lot.id === current) ?? lots.data?.items[0];
  return <div className="overview review-workspace">
    <Heading title="Mis Tareas" description="Marca las cuentas una por una y aplica el resultado a las seleccionadas.">
      <Button variant="outline" asChild><Link href="/revision"><FolderOpen size={17} />Apartar cuentas</Link></Button>
    </Heading>
    {admin && <div className="review-scope overview-segment" role="group" aria-label="Asignaciones visibles">
      <button type="button" aria-pressed={!all} onClick={() => { setAll(false); setLotPage(1); }}>Mis Tareas</button>
      <button type="button" aria-pressed={all} onClick={() => { setAll(true); setLotPage(1); }}>Todos los lotes</button>
    </div>}
    {lots.error ? <Failure error={lots.error} retry={() => void lots.refetch()} /> : !lots.data ? <Pending /> :
      <div className="review-workbench">
        <section className="panel review-queue" aria-labelledby="assigned-queue">
          <div className="section-head"><h2 id="assigned-queue">Lotes asignados</h2><span className="review-counter">{number(lots.data.total)}</span></div>
          {lots.data.items.length ? <ul>{lots.data.items.map((lot) => <li key={lot.id}>
            <button type="button" className="review-queue-row" aria-pressed={lot.id === active?.id} aria-controls="detalle-lote"
              style={{ "--platform": platformAccent(lot.plataforma.slug, lot.plataforma.color) } as CSSProperties} onClick={() => {
                setCurrent(lot.id);
                if (window.matchMedia("(max-width: 690px)").matches) document.getElementById("detalle-lote")?.scrollIntoView({ block: "start" });
              }}>
              <span className="review-brand"><PlatformLogo slug={lot.plataforma.slug} icon={lot.plataforma.icono} /></span>
              <span className="review-row-label"><strong>{lot.plataforma.nombre}</strong><small>Lote {lot.id.slice(0, 8)} · {lot.revisor.nombre}</small></span>
              <span className="review-pill" data-assigned={!lot.cerrado_at}>{lot.cerrado_at ? "Cerrado" : `${number(lot.pendientes)} pendientes`}</span>
              <ChevronRight className="review-row-arrow" size={15} aria-hidden="true" />
            </button>
          </li>)}</ul> : <Empty text="Todavía no hay lotes asignados en esta vista." />}
          {lots.data.total > lots.data.limit && <Pagination {...lots.data} change={setLotPage} />}
        </section>
        {active && <LotDetail key={active.id} lot={active} owned={active.revisor_id === profile.id} admin={admin} />}
      </div>}
  </div>;
}

function LotDetail({ lot, owned, admin }: { lot: AssignedLot; owned: boolean; admin: boolean }) {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [visibleSecret, setVisibleSecret] = useState<ReviewItem | null>(null);
  const [mode, setMode] = useState<"report" | "release" | null>(null);
  const [reason, setReason] = useState<string>(reasons[0]);
  const { run, busy } = useAction();
  const params = new URLSearchParams({ lote_id: lot.id, page: String(page), q: query });
  if (filter) params.set("resultado_revision", filter);
  const rows = useApi<Page<ReviewItem>>(`revision/cuentas?${params}`, true, 30_000);
  const canReview = owned && !lot.cerrado_at;
  const selectedCount = canReview ? selected.length : 0;
  const setSearch = (value: string) => { setQuery(value); setPage(1); };
  async function submit(result: "APROBADA" | "REPORTADA", detail?: FormDataEntryValue | null) {
    if (!selectedCount || busy) return;
    const saved = await run<number>(`revision/${lot.id}/resultados`, "POST", {
      lote_id: lot.id, cuentas: selected, resultado: result,
      ...(result === "REPORTADA" && { motivo: reason, detalle: detail }),
    }, result === "APROBADA" ? "Cuentas enviadas a stock" : "Cuentas enviadas a reportes");
    if (saved) { setSelected([]); setMode(null); setPage(1); }
  }
  return <section id="detalle-lote" className="panel review-detail" aria-label={`Lote de ${lot.plataforma.nombre}`}
    style={{ "--platform": platformAccent(lot.plataforma.slug, lot.plataforma.color) } as CSSProperties}>
    <div className="review-detail-head">
      <span className="review-brand"><PlatformLogo slug={lot.plataforma.slug} icon={lot.plataforma.icono} /></span>
      <div><h2>{lot.plataforma.nombre} <span className="review-detail-title">· Lote {lot.id.slice(0, 8)}</span></h2>
        <p>{lot.revisor.nombre} · {date(lot.asignado_at)} · {number(lot.cantidad)} cuentas</p></div>
      <span className="review-pill" data-assigned={!lot.cerrado_at}>{lot.cerrado_at ? "Cerrado" : "En revisión"}</span>
    </div>
    <div className="lot-filters">
      <label className="platform-search"><Search size={18} aria-hidden="true" /><span className="sr-only">Buscar correo del lote</span>
        <input type="search" placeholder="Buscar correo…" value={query} onChange={(event) => setSearch(event.target.value)} />
      </label>
      <label className="lot-state-filter"><span className="sr-only">Estado de la cuenta</span><select value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}>
        <option value="">Todos los resultados</option>{reviewStates.map((state) => <option key={state} value={state}>{stateLabel(state)}</option>)}
      </select></label>
    </div>
    {rows.error ? <Failure error={rows.error} retry={() => void rows.refetch()} /> : !rows.data ? <Pending /> : <>
      {rows.data.items.length ? <div className="lot-accounts">
        <div className="lot-account-head" aria-hidden="true"><span /><span>Correo / usuario</span><span>Estado</span><span /></div>
        <ul aria-label="Cuentas del lote">
          {rows.data.items.map((item) => {
            const pending = item.estado === "PENDIENTE";
            return <li className="lot-account-row" key={item.id} data-selected={canReview && pending && selected.includes(item.id)}>
              {canReview && pending ? <input type="checkbox" aria-label={`Seleccionar ${item.correo}`} disabled={busy}
                checked={selected.includes(item.id)} onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((ids) => checked ? [...ids, item.id] : ids.filter((id) => id !== item.id));
                }} /> : <span aria-hidden="true" />}
              <div className="lot-email"><strong>{item.correo}</strong>{item.renovacion && <small>Renovación</small>}{item.atrasada && <small>Cuenta atrasada</small>}</div>
              <span className="badge" data-state={item.estado === "APROBADA" ? "DISPONIBLE" : pending ? "Stock bajo" : "REPORTADA"}>{stateLabel(item.estado)}</span>
              {canReview && pending ? <Button variant="outline" aria-label={`Ver credenciales de ${item.correo}`} onClick={() => setVisibleSecret(item)}><Eye size={16} /></Button> : <span />}
            </li>;
          })}
        </ul>
      </div> : <Empty text="No hay cuentas con este filtro." />}
      {rows.data.total > rows.data.limit && <Pagination {...rows.data} change={setPage} />}
    </>}
    <div className="lot-actions">
      <span className="review-pill" role="status">{number(selectedCount)} {selectedCount === 1 ? "seleccionada" : "seleccionadas"}</span>
      {canReview && <>
        <Button className="lot-approve" variant="outline" disabled={!selectedCount || busy} onClick={() => void submit("APROBADA")}><Check size={18} />Aprobar cuentas</Button>
        <Button className="lot-report" variant="outline" disabled={!selectedCount || busy} onClick={() => setMode("report")}><TriangleAlert size={17} />Reportar cuentas</Button>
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
        void submit("REPORTADA", new FormData(event.currentTarget).get("detalle"));
      }}>
        <p>Se aplicará este motivo a {number(selectedCount)} {selectedCount === 1 ? "cuenta seleccionada" : "cuentas seleccionadas"}.</p>
        <label>Motivo<select value={reason} onChange={(event) => setReason(event.target.value)}>{reasons.map((value) => <option key={value}>{value}</option>)}</select></label>
        {reason === "OTRO" && <label>Describe el motivo<input name="detalle" required maxLength={1000} /></label>}
        <Button className="lot-report" variant="outline" disabled={busy || !selectedCount}>Enviar a reportes</Button>
      </form>}
      {mode === "release" && <div className="form-stack"><p>Las cuentas pendientes vuelven a la cola. Los resultados guardados se conservan.</p>
        <Button disabled={busy} onClick={async () => {
          if (await run(`revision/${lot.id}/liberar`, "POST", undefined, "Cuentas liberadas")) { setSelected([]); setMode(null); }
        }}>Liberar pendientes</Button>
      </div>}
    </Modal>
  </section>;
}
