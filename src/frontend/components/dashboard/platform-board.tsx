"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowUpRight, CircleAlert, Crown, LayoutGrid, List, Plus, Search, Send, ShoppingCart, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/shared/states";
import { PlatformLogo, platformAccent } from "@/components/shared/platform-logo";
import { number } from "@/lib/utils/format";
import type { Stock } from "@/types/data";

const filters = ["Todas", "Con stock", "Bajo stock", "Sin stock"] as const;
type Filter = typeof filters[number];

function key(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-MX");
}

function platformStatus(item: Stock): Exclude<Filter, "Todas"> {
  if (!item.perfiles_disponibles && !item.disponibles) return "Sin stock";
  return item.disponibles <= item.stock_minimo ? "Bajo stock" : "Con stock";
}

export function PlatformBoard({ stock, admin }: { stock: Stock[]; admin: boolean }) {
  const [filter, setFilter] = useState<Filter>("Todas");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const search = key(query.trim());
  const platforms = stock.filter((item) =>
    (filter === "Todas" || platformStatus(item) === filter) && (key(item.nombre).includes(search) || key(item.slug).includes(search)),
  );
  return <section className="platform-board" aria-label="Plataformas">
    <div className="platform-toolbar">
      <div className="overview-segment" role="group" aria-label="Filtrar por estado de stock">
        {filters.map((item) => <button key={item} type="button" aria-pressed={item === filter} onClick={() => setFilter(item)}>{item}</button>)}
      </div>
      <label className="platform-search">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Buscar plataforma</span>
        <input type="search" placeholder="Buscar plataforma…" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="overview-segment view-options" role="group" aria-label="Vista de plataformas">
        <button type="button" aria-label="Vista de tarjetas" aria-pressed={view === "grid"} onClick={() => setView("grid")}><LayoutGrid size={18} /></button>
        <button type="button" aria-label="Vista de lista" aria-pressed={view === "list"} onClick={() => setView("list")}><List size={20} /></button>
      </div>
    </div>
    <span className="sr-only" role="status">{platforms.length} plataformas</span>
    {platforms.length ? <div className="platform-grid" data-view={view}>
      {platforms.map((item) => <PlatformCard key={item.id} item={item} admin={admin} />)}
    </div> : <Empty text={stock.length ? "No hay plataformas que coincidan con tu búsqueda." : "No hay plataformas activas."} />}
  </section>;
}

function PlatformCard({ item, admin }: { item: Stock; admin: boolean }) {
  const path = `/inventario/${item.slug}`;
  const stockStatus = platformStatus(item);
  const label = stockStatus === "Con stock" ? "Disponible" : stockStatus === "Bajo stock" && item.disponibles === 0 ? "Solo perfiles" : stockStatus;
  const percent = item.total ? Math.round((item.disponibles / item.total) * 100) : 0;
  const stats = [
    ["Completas", item.disponibles, Crown],
    ["Perfiles", item.perfiles_disponibles, UserRound],
    ["Vendidas", item.vendidas, ShoppingCart],
    ["Reportadas", item.reportadas, CircleAlert],
  ] as const;
  return <article className="platform-card" style={{ "--platform": platformAccent(item.slug, item.color) } as CSSProperties}>
    <header className="platform-card-head">
      <h3><Link className="platform-name" href={path}>
        <PlatformLogo slug={item.slug} icon={item.icono} />
        <span>{item.nombre}</span>
      </Link></h3>
      <span className="platform-status" data-status={stockStatus}>{label}</span>
    </header>
    <div className="platform-card-body">
      <div className="stock-dial" style={{ "--progress": `${percent}%` } as CSSProperties} role="img" aria-label={`${percent}% de las cuentas registradas están disponibles completas`}>
        <span>{percent}%</span><small>Stock completo</small>
      </div>
      <dl className="platform-stats">
        {stats.map(([name, value, Icon]) => <div key={name} className={name === "Completas" ? "stock-line" : undefined}>
          <dt><Icon size={14} aria-hidden="true" />{name}</dt>
          <dd><strong>{number(value)}</strong></dd>
        </div>)}
      </dl>
    </div>
    <div className="platform-actions">
      {admin && <Button variant="outline" asChild><Link href={`${path}?agregar=1`} aria-label={`Agregar cuenta de ${item.nombre}`}><Plus size={15} />Agregar</Link></Button>}
      <Button variant="outline" asChild><Link href={path} aria-label={`Ver inventario de ${item.nombre}`}>Inventario<ArrowUpRight size={14} /></Link></Button>
      {stockStatus !== "Sin stock" && <Button variant="outline" asChild><Link href={`/entregas?nueva=1&plataforma=${item.id}`} aria-label={`Entregar ${item.nombre}`}><Send size={14} />Entregar</Link></Button>}
    </div>
  </article>;
}
