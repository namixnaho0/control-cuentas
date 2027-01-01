"use client";

import { useState } from "react";
import { Heading } from "@/components/shared/heading";
import { Empty, Failure, Pagination, Pending } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/api";
import { calendarDate, date, mexicoDay, stateLabel } from "@/lib/utils/format";
import type { Page, Platform } from "@/types/data";

type Expiration = { id: string; plataforma: string; correo: string; proveedor: string | null; cargado_at: string; fecha_vencimiento: string; estado: string };
const dayMillis = 86_400_000;

export function Expirations() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Record<string, string>>({ fin: new Date(Date.parse(mexicoDay()) + 30 * dayMillis).toISOString().slice(0, 10) });
  const platforms = useApi<Page<Platform>>("plataformas?limit=100");
  const providers = useApi<string[]>("proveedores");
  const result = useApi<Page<Expiration>>(`vencimientos?${new URLSearchParams({ ...filters, page: String(page) })}`);
  return <>
    <Heading title="Vencimientos" description="Consulta por plataforma, proveedor y fecha. La etiqueta VENCIDA no cambia el estado de la cuenta." />
    <form className="panel filters" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      setFilters(Object.fromEntries([...fields].filter(([, value]) => value !== "").map(([name, value]) => [name, String(value)])));
      setPage(1);
    }}>
      <label>Plataforma<select name="plataforma_id"><option value="">Todas</option>
        {platforms.data?.items.map((platform) => <option key={platform.id} value={platform.id}>{platform.nombre}</option>)}</select></label>
      <label>Proveedor<input name="proveedor" maxLength={120} list="proveedores-vencimiento" /></label>
      <datalist id="proveedores-vencimiento">{providers.data?.map((name) => <option key={name} value={name} />)}</datalist>
      <label className="check"><input type="checkbox" name="sin_proveedor" value="1" />Solo sin proveedor</label>
      <label>Desde<input type="date" name="inicio" /></label><label>Hasta<input type="date" name="fin" defaultValue={filters.fin} /></label>
      <Button variant="outline">Aplicar filtros</Button>
    </form>
    {result.error ? <Failure error={result.error} retry={() => void result.refetch()} /> : !result.data ? <Pending /> : <>
      {result.data.items.length ? <div className="list">
        {result.data.items.map((row) => {
          const days = (Date.parse(row.fecha_vencimiento) - Date.parse(mexicoDay())) / dayMillis;
          return <article className="list-row review-lot" key={row.id}>
            <div><strong>{row.correo}</strong><p>{row.plataforma} · {row.proveedor || "Sin proveedor"}</p><p>Cargada el {date(row.cargado_at)}</p></div>
            <div><strong>{calendarDate(row.fecha_vencimiento)}</strong><p>{days > 0 ? `${days} días restantes` : days === 0 ? "Vence hoy" : `Venció hace ${-days} días`}</p>
              <span className="badge">{stateLabel(row.estado)}</span>{" "}
              {days <= 0 && <span className="badge" data-state="Sin stock">VENCIDA</span>}</div>
          </article>;
        })}
      </div> : <Empty text="No hay cuentas con vencimiento en este rango." />}
      <Pagination {...result.data} change={setPage} />
    </>}
  </>;
}
