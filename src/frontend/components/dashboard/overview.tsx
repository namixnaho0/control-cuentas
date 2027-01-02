"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ClipboardCheck, Crown, Layers3, Send, ShoppingCart, TriangleAlert, UsersRound } from "lucide-react";
import { useApi } from "@/hooks/api";
import type { Kpi, Stock } from "@/types/data";
import { Failure, Pending } from "@/components/shared/states";
import { Heading } from "@/components/shared/heading";
import { Button } from "@/components/ui/button";
import { LoadAccounts } from "@/components/inventario/load-form";
import { number } from "@/lib/utils/format";
import type { ReviewSummary } from "@/features/inventario/revision";
import { PlatformBoard } from "./platform-board";
import { StockSidebar } from "./stock-sidebar";
import { TeamRanking } from "./team-ranking";
import "./overview.css";

const Charts = dynamic(() => import("./charts"), { loading: () => <Pending />, ssr: false });

export function Overview({ catalog = false, admin = false }: { catalog?: boolean; admin?: boolean }) {
  const stock = useApi<Stock[]>("dashboard/stock");
  const kpi = useApi<Kpi>("dashboard/kpi", !catalog);
  const review = useApi<ReviewSummary>("revision", !catalog, 30_000);
  const error = stock.error || kpi.error;
  const platforms = stock.data ?? [];
  const distribution = platforms.reduce((totals, item) => ({
    complete: totals.complete + item.disponibles,
    individual: totals.individual + item.perfiles_sueltos,
  }), { complete: 0, individual: 0 });
  const data = kpi.data;
  const delivered = data?.serie.reduce((total, item) => total + item.cantidad + item.perfiles, 0) ?? 0;
  const metrics = [
    { label: "Stock total", value: distribution.complete + distribution.individual, note: "Completas y perfiles sueltos", Icon: Layers3, tone: "violet" },
    { label: "Perfiles disponibles", value: data?.perfiles_disponibles ?? 0, note: "Incluye cuentas completas", Icon: UsersRound, tone: "blue" },
    { label: "Cuentas completas", value: distribution.complete, note: "Listas para entregar", Icon: Crown, tone: "gold" },
    { label: "Unidades entregadas", value: delivered, note: "Últimos 30 días", Icon: ShoppingCart, tone: "pink" },
    { label: "Cuentas reportadas", value: data?.reportadas ?? 0, note: "En reporte o revisión", Icon: TriangleAlert, tone: "coral" },
  ];
  return <div className="overview">
    <Heading title={catalog ? "Inventario por plataforma" : "Resumen de inventario"} description={catalog ? "Busca una plataforma y consulta su disponibilidad." : "Stock, entregas y actividad del equipo."}>
      {!catalog && <Button asChild><Link href="/entregas?nueva=1"><Send size={17} />Nueva entrega</Link></Button>}
      {catalog && admin && <LoadAccounts />}
    </Heading>
    {error ? <Failure error={error} retry={() => { void stock.refetch(); if (!catalog) void kpi.refetch(); }} /> : stock.isPending || (!catalog && !data) ? <Pending /> : <>
      {!catalog && <section className="overview-metrics" aria-label="Indicadores de inventario">
        {metrics.map(({ label, value, note, Icon, tone }) => <article className="overview-metric" data-tone={tone} key={label}>
          <span className="overview-metric-icon"><Icon size={24} aria-hidden="true" /></span>
          <div><h2>{label}</h2><strong>{number(value)}</strong><p>{note}</p></div>
        </article>)}
      </section>}
      <div className="overview-workbench" data-catalog={catalog}>
        <PlatformBoard stock={platforms} admin={admin && !catalog} />
        {!catalog && <StockSidebar complete={distribution.complete} individual={distribution.individual} admin={admin} />}
      </div>
      {!catalog && data && <>
        <section className="panel section-head overview-review">
          <div><h2>Mesa de revisión</h2><p>{review.data ? `${number(review.data.platforms.reduce((total, item) => total + item.disponibles, 0))} disponibles para revisar · ${number(review.data.platforms.reduce((total, item) => total + item.apartadas, 0))} apartadas` : "Consulta las cuentas pendientes y las asignaciones."}</p></div>
          <Button variant="outline" asChild><Link href="/revision"><ClipboardCheck size={17} />Abrir revisión</Link></Button>
        </section>
        <TeamRanking />
        <Charts stock={platforms} serie={data.serie} />
      </>}
    </>}
  </div>;
}
