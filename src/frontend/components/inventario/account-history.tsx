"use client";

import { useState } from "react";
import { Empty, Failure, Pagination, Pending } from "@/components/shared/states";
import { useApi } from "@/hooks/api";
import { date, stateLabel } from "@/lib/utils/format";
import type { Movement, Page } from "@/types/data";

export function AccountHistory({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const history = useApi<Page<Movement>>(`cuentas/${id}/historial?page=${page}&limit=12`);
  if (history.error) return <Failure error={history.error} retry={() => void history.refetch()} />;
  if (!history.data) return <Pending />;
  return <div className="form-stack">
    {!history.data.items.length ? <Empty text="Esta cuenta todavía no tiene movimientos registrados." /> :
      <ol className="list">{history.data.items.map((item) => <li className="list-row" key={item.id}>
        <div>
          <strong>{stateLabel(item.tipo_movimiento)}</strong>
          <p>{date(item.created_at)}{item.profiles?.nombre && ` · ${item.profiles.nombre}`}</p>
          {item.correo_anterior && <p>Correo anterior: {item.correo_anterior}</p>}
          {item.correo_nuevo && <p>Correo nuevo: {item.correo_nuevo}</p>}
          {item.descripcion && <p>{item.descripcion}</p>}
          {(item.estado_anterior || item.estado_nuevo) && item.estado_anterior !== item.estado_nuevo && <p>{[item.estado_anterior, item.estado_nuevo].flatMap((state) => state ? [stateLabel(state)] : []).join(" → ")}</p>}
        </div>
      </li>)}</ol>}
    {history.data.total > history.data.limit && <Pagination {...history.data} change={setPage} />}
  </div>;
}
