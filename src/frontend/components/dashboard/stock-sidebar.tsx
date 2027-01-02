"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowUpRight, CircleAlert, Crown, History, Pencil, Plus, ShoppingCart, Undo2, UserRound } from "lucide-react";
import { useApi } from "@/hooks/api";
import { Empty, Failure, Pending } from "@/components/shared/states";
import { date, number, stateLabel } from "@/lib/utils/format";
import type { Movement, Page } from "@/types/data";

function movementStyle(kind: string) {
  if (kind.startsWith("ENTREGA")) return { label: kind === "ENTREGA_PERFIL" ? "Entrega de perfil" : "Entrega completa", tone: "sale", Icon: ShoppingCart };
  if (kind.startsWith("VENTA_")) return { label: stateLabel(kind), tone: "sale", Icon: kind === "VENTA_CANCELADA" ? Undo2 : Pencil };
  if (kind.startsWith("REPORT")) return { label: "Reporte", tone: "report", Icon: CircleAlert };
  if (kind === "ALTA" || kind === "CARGA_REVISION") return { label: "Ingreso", tone: "entry", Icon: Plus };
  return { label: stateLabel(kind), tone: "entry", Icon: History };
}

export function StockSidebar({ complete, individual, admin }: { complete: number; individual: number; admin: boolean }) {
  const activity = useApi<Page<Movement>>("historial?limit=4", true, 30_000);
  const total = complete + individual;
  const share = total ? Math.round((complete / total) * 100) : 0;
  return <aside className="stock-sidebar" aria-label="Datos y actividad del stock">
    <section className="panel stock-distribution">
      <h2>Distribución del stock</h2>
      <div className="distribution-body">
        <div className="distribution-ring" data-empty={!total} style={{ "--share": `${share}%` } as CSSProperties} aria-hidden="true">
          <strong>{number(total)}</strong><span>Total</span>
        </div>
        <dl className="distribution-legend">
          <div><dt><Crown size={16} aria-hidden="true" /> Completas</dt><dd>{number(complete)} <small>({share}%)</small></dd></div>
          <div><dt><UserRound size={16} aria-hidden="true" /> Perfiles sueltos</dt><dd>{number(individual)} <small>({total ? 100 - share : 0}%)</small></dd></div>
        </dl>
      </div>
      <p>Cada cuenta completa se cuenta una vez, sin sumar sus perfiles por separado.</p>
    </section>
    <section className="panel stock-activity">
      <div className="section-head">
        <h2>{admin ? "Movimiento reciente" : "Tus movimientos"}</h2>
        <Link className="text-link" href="/historial">Ver todo <ArrowUpRight size={13} /></Link>
      </div>
      {activity.error ? <Failure error={activity.error} retry={() => void activity.refetch()} /> : !activity.data ? <Pending /> :
        activity.data.items.length ? <ul className="activity-list">{activity.data.items.map((item) => {
          const { label, tone, Icon } = movementStyle(item.tipo_movimiento);
          return <li key={item.id}>
            <span className="activity-icon" data-tone={tone}><Icon size={18} aria-hidden="true" /></span>
            <div><strong>{label} · {item.plataformas.nombre}</strong><time dateTime={item.created_at}>{date(item.created_at)}</time></div>
          </li>;
        })}</ul> : <Empty text="Todavía no hay movimientos." />}
    </section>
  </aside>;
}
