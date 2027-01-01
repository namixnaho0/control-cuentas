"use client";

import { useState } from "react";
import { ClipboardCheck, Send } from "lucide-react";
import { Empty, Failure, Pending } from "@/components/shared/states";
import { useApi } from "@/hooks/api";
import { number } from "@/lib/utils/format";
import type { TeamRanking as Ranking } from "@/types/data";

const periods = [
  ["hoy", "Hoy"],
  ["semana", "Últimos 7 días"],
  ["mes", "Este mes"],
] as const;

export function TeamRanking() {
  const [period, setPeriod] = useState<string>("semana");
  const result = useApi<Ranking>(`dashboard/ranking?periodo=${period}`);
  return <section className="form-stack" aria-labelledby="team-ranking">
    <div className="section-head">
      <div><h2 id="team-ranking">Actividad del equipo</h2><p>Revisiones terminadas y entregas confirmadas por persona.</p></div>
      <label>Periodo del ranking<select value={period} onChange={(event) => setPeriod(event.target.value)}>
        {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    {result.error ? <Failure error={result.error} retry={() => void result.refetch()} /> : !result.data ? <Pending /> : <div className="chart-grid">
      <div className="panel form-stack">
        <h3 className="actions"><ClipboardCheck size={18} /> Más revisiones</h3>
        {result.data.revisiones.length ? <ol className="ranking-list">{result.data.revisiones.map((row) => <li key={row.id}>
          <div><strong>{row.nombre}</strong><p>{row.rol === "ADMIN" ? "Administrador" : "Asistente"} · {number(row.aprobadas)} aprobadas · {number(row.reportadas)} reportadas</p></div>
          <div className="ranking-total"><b>{number(row.total)}</b><span>revisiones</span></div>
        </li>)}</ol> : <Empty text="No hay revisiones terminadas en este periodo." />}
      </div>
      <div className="panel form-stack">
        <h3 className="actions"><Send size={18} /> Más entregas</h3>
        {result.data.entregas.length ? <ol className="ranking-list">{result.data.entregas.map((row) => <li key={row.id}>
          <div><strong>{row.nombre}</strong><p>{row.rol === "ADMIN" ? "Administrador" : "Asistente"} · {number(row.completas)} completas · {number(row.perfiles)} perfiles</p></div>
          <div className="ranking-total"><b>{number(row.total)}</b><span>entregas</span></div>
        </li>)}</ol> : <Empty text="No hay entregas confirmadas en este periodo." />}
      </div>
    </div>}
  </section>;
}
