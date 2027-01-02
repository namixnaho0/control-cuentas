"use client";

import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ChevronRight, ClipboardCheck, FolderOpen, Layers3, ListChecks, Search, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { Heading } from "@/components/shared/heading";
import { Empty, Failure, Pending } from "@/components/shared/states";
import { PlatformLogo, platformAccent } from "@/components/shared/platform-logo";
import { Button } from "@/components/ui/button";
import { LoadAccounts } from "@/components/inventario/load-form";
import { date, number } from "@/lib/utils/format";
import type { ReviewSummary } from "@/features/inventario/revision";
import type { Profile } from "@/types/profile";
import type { Page } from "@/types/data";
import "./overview.css";
import "./revision-board.css";

type ReviewPlatform = ReviewSummary["platforms"][number];

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-MX").trim();
}

export function RevisionBoard({ profile }: { profile: Profile }) {
  const summary = useApi<ReviewSummary>("revision", true, 30_000);
  const admin = profile.rol === "ADMIN";
  const users = useApi<Page<Profile>>("usuarios?limit=100", admin);
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const reserving = useRef(false);
  const platformDrag = useRef<{ pointer: number; start: number; scroll: number; moved: boolean } | null>(null);
  const { run, busy } = useAction();

  if (summary.error) return <Failure error={summary.error} retry={() => void summary.refetch()} />;
  if (!summary.data) return <Pending />;
  const { platforms, lots } = summary.data;
  const queue = platforms.filter((platform) => platform.disponibles > 0);
  const choices = [...queue, ...platforms.filter((platform) => platform.disponibles === 0)];
  const searchTerm = normalize(search);
  const matching = platforms.filter((platform) => (!filter || platform.id === filter)
    && normalize(`${platform.nombre} ${platform.slug}`).includes(searchTerm));
  const visible = matching.filter((platform) => platform.disponibles > 0);
  const visibleLotPlatforms = new Map(matching.map((platform) => [platform.id, platform]));
  const reviewing = lots.flatMap((lot) => {
    const platform = visibleLotPlatforms.get(lot.plataforma_id);
    return platform ? [{ lot, platform }] : [];
  });
  const active = visible.find((item) => item.id === selectedId) ?? visible[0];
  const sizes = [
    { label: "Pendientes", total: queue.reduce((value, item) => value + item.disponibles, 0), note: "Cuentas por apartar", Icon: Layers3, tone: "violet" },
    { label: "Colas disponibles", total: queue.length, note: "Plataformas con pendientes", Icon: ListChecks, tone: "blue" },
    { label: "Mis Tareas activas", total: lots.filter((lot) => lot.revisor_id === profile.id).length, note: "Ver en Mis Tareas", Icon: FolderOpen, tone: "violet" },
    { label: "Personas revisando", total: new Set(lots.map((lot) => lot.revisor_id)).size, note: "Con un lote asignado", Icon: UsersRound, tone: "pink" },
  ];

  async function reserve(platform: ReviewPlatform, quantity: number, reviewer: string) {
    if (reserving.current) return;
    reserving.current = true;
    try {
      const assigned = await run<string>("revision/asignar", "POST", {
        plataforma_id: platform.id, cantidad: quantity, revisor_id: reviewer,
      }, "Lote asignado");
      if (assigned && reviewer === profile.id) router.push(`/mis-lotes?lote=${assigned}`);
    } finally { reserving.current = false; }
  }

  return <div className="overview review-workspace">
    <Heading title="Mesa de revisión" description="Aparta cuentas por plataforma. Los resultados se registran en Mis Tareas.">
      <div className="actions">
        {admin && <LoadAccounts initialPlatform={filter} />}
        <Button asChild><Link href="/mis-lotes"><FolderOpen size={17} />Mis Tareas</Link></Button>
      </div>
    </Heading>
    <section className="overview-metrics review-metrics" aria-label="Indicadores de revisión">
      {sizes.map(({ label, total, note, Icon, tone }) => <article key={label} className="overview-metric" data-tone={tone}>
        <span className="overview-metric-icon"><Icon size={23} aria-hidden="true" /></span>
        <div><h2>{label}</h2><strong>{number(total)}</strong><p>{note}</p></div>
      </article>)}
    </section>
    <div className="review-controls">
      <div className="overview-segment review-platform-filter" role="group" tabIndex={0} aria-label="Plataformas para revisar"
        onPointerDown={(event) => {
          platformDrag.current = null;
          if (event.pointerType !== "mouse" || event.button !== 0 || event.currentTarget.scrollWidth <= event.currentTarget.clientWidth) return;
          platformDrag.current = { pointer: event.pointerId, start: event.clientX, scroll: event.currentTarget.scrollLeft, moved: false };
        }}
        onPointerMove={(event) => {
          const drag = platformDrag.current;
          if (!drag || event.pointerId !== drag.pointer || !(event.buttons & 1)) return;
          const distance = event.clientX - drag.start;
          if (!drag.moved && Math.abs(distance) < 5) return;
          if (!drag.moved) event.currentTarget.setPointerCapture(event.pointerId);
          drag.moved = true;
          event.currentTarget.scrollLeft = drag.scroll - distance;
        }}
        onPointerCancel={() => { platformDrag.current = null; }}
        onClickCapture={(event) => {
          if (event.detail && platformDrag.current?.moved) {
            event.preventDefault();
            event.stopPropagation();
          }
          platformDrag.current = null;
        }}>
        <button type="button" aria-pressed={!filter} onClick={() => setFilter("")}>Todas</button>
        {choices.map((platform) => <button key={platform.id} type="button" aria-pressed={filter === platform.id} onClick={() => setFilter(platform.id)}>
          <PlatformLogo slug={platform.slug} icon={platform.icono} />{platform.nombre}
        </button>)}
      </div>
      <label className="platform-search">
        <Search size={18} aria-hidden="true" /><span className="sr-only">Buscar plataforma</span>
        <input type="search" placeholder="Buscar plataforma…" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
    </div>
    <section className="panel review-queue review-active-lots" aria-labelledby="review-active-lots-title">
      <div className="section-head"><h2 id="review-active-lots-title">Lotes en revisión</h2><span className="review-counter">{number(reviewing.length)}</span></div>
      {reviewing.length ? <ul tabIndex={0} aria-label="Tarjetas de lotes en revisión">{reviewing.map(({ lot, platform }) => <li key={lot.id} className="review-queue-row review-active-lot"
        style={{ "--platform": platformAccent(platform.slug, platform.color) } as CSSProperties}>
        <span className="review-brand"><PlatformLogo slug={platform.slug} icon={platform.icono} /></span>
        <div className="review-row-label">
          <strong>{platform.nombre} · Lote #{lot.id.slice(0, 8)}</strong>
          <small>Revisor: {lot.revisor}{lot.revisor_id === profile.id ? " (tú)" : ""}</small>
        </div>
        <span className="badge" data-state="EN_REVISION">En revisión</span>
        <div className="review-active-lot-meta">
          <span>{number(lot.pendientes)} de {number(lot.cantidad)} pendientes</span>
          <span>{date(lot.asignado_at)}</span>
        </div>
      </li>)}</ul> : <Empty text={lots.length ? "No hay lotes en revisión con estos filtros." : "No hay lotes en revisión."} />}
    </section>
    <div className="review-workbench">
      <section className="panel review-queue" aria-labelledby="review-queue-title">
        <div className="section-head"><h2 id="review-queue-title">Colas disponibles</h2><span className="review-counter">{number(visible.length)}</span></div>
        {visible.length ? <ul>{visible.map((platform) => <li key={platform.id}>
          <button type="button" className="review-queue-row" aria-pressed={platform.id === active?.id} aria-controls="detalle-revision" onClick={() => {
            setSelectedId(platform.id);
            if (window.matchMedia("(max-width: 690px)").matches) document.getElementById("detalle-revision")?.scrollIntoView({ block: "start" });
          }} style={{ "--platform": platformAccent(platform.slug, platform.color) } as CSSProperties}>
            <span className="review-brand"><PlatformLogo slug={platform.slug} icon={platform.icono} /></span>
            <span className="review-row-label"><strong>{platform.nombre}</strong><small>Cola disponible</small></span>
            <span className="badge" data-state="DISPONIBLE">{number(platform.disponibles)} {platform.disponibles === 1 ? "cuenta" : "cuentas"}</span>
            <ChevronRight className="review-row-arrow" size={15} aria-hidden="true" />
          </button>
        </li>)}</ul> : <Empty text={queue.length ? "No hay colas que coincidan con tu búsqueda." : "No hay cuentas disponibles para apartar."} />}
      </section>
      {active ? <section id="detalle-revision" className="panel review-detail" aria-label={`Revisión de ${active.nombre}`}
        style={{ "--platform": platformAccent(active.slug, active.color) } as CSSProperties}>
        <div className="review-detail-head">
          <span className="review-brand"><PlatformLogo slug={active.slug} icon={active.icono} /></span>
          <div><h2>{active.nombre}</h2><span className="badge" data-state="PENDIENTE">Pendiente</span></div>
        </div>
        <AvailableReview key={active.id} platform={active} profile={profile}
          users={users.data?.items ?? []} userError={Boolean(users.error)} busy={busy} reserve={reserve} />
      </section> : <div className="panel review-detail review-no-selection"><ListChecks size={32} aria-hidden="true" /><h2>Elige una plataforma</h2><p>Aquí podrás apartar cuentas para revisión.</p></div>}
    </div>
  </div>;
}

function AvailableReview({ platform, profile, users, userError, busy, reserve }: {
  platform: ReviewPlatform; profile: Profile; users: Profile[]; userError: boolean; busy: boolean;
  reserve: (platform: ReviewPlatform, quantity: number, reviewer: string) => Promise<void>;
}) {
  const [quantity, setQuantity] = useState("1");
  const [reviewer, setReviewer] = useState(profile.id);
  const limit = Math.min(platform.disponibles, 500);
  const amount = Number(quantity);
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= limit;
  const own = reviewer === profile.id;
  return <form className="form-stack review-reserve" onSubmit={(event) => {
    event.preventDefault();
    if (valid && !busy) void reserve(platform, amount, reviewer);
  }}>
    <div className="review-quantity">
      <strong>{number(platform.disponibles)}</strong>
      <div><h3>Cuentas disponibles</h3><p> La cantidad de cuentas seleccionadas quedaran en Mis Tareas para que las proceses.</p></div>
    </div>
    {profile.rol === "ADMIN" && <label>Revisor<select value={reviewer} disabled={busy} onChange={(event) => setReviewer(event.target.value)}>
      <option value={profile.id}>Yo</option>
      {users.filter((user) => user.activo && user.id !== profile.id).map((user) => <option value={user.id} key={user.id}>{user.nombre} · {user.email}</option>)}
    </select></label>}
    {profile.rol === "ADMIN" && userError && <p role="alert">No se pudieron cargar los revisores. Puedes apartar el lote para ti.</p>}
    <div className="review-quantity-controls">
      <label>Cantidad a revisar<input type="number" value={quantity} min={1} max={limit} required disabled={busy} onChange={(event) => setQuantity(event.target.value)} /></label>
      <Button className="review-primary" disabled={busy || !valid}>{own ? "Revisar" : "Asignar"} {valid ? `${number(amount)} ${amount === 1 ? "cuenta" : "cuentas"}` : "cantidad elegida"}</Button>
      <Button type="button" variant="outline" disabled={busy || !limit} onClick={() => void reserve(platform, limit, reviewer)}>
        <ClipboardCheck size={17} />{own ? "Revisar lote" : "Asignar lote"}
      </Button>
    </div>
    <p>{platform.disponibles > limit ? `El botón de lote aparta hasta ${number(limit)} cuentas por vez.` : `Hay ${number(limit)} ${limit === 1 ? "cuenta" : "cuentas"} seleccionadas para revisar.`}</p>
  </form>;
}
