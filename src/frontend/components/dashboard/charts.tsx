"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Series, Stock } from "@/types/data";

export default function Charts({ stock, serie }: { stock: Stock[]; serie: Series }) {
  return <div className="chart-grid">
    <section className="panel"><h2>Stock por plataforma</h2><p>Cuentas listas para entregar</p>
      <div className="chart" role="img" aria-label="Gráfica de stock disponible por plataforma"><ResponsiveContainer width="100%" height="100%">
        <BarChart data={stock} layout="vertical" margin={{ left: 0, right: 15, top: 6 }}>
          <CartesianGrid horizontal={false} stroke="var(--line)" /><XAxis type="number" allowDecimals={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          <YAxis type="category" dataKey="nombre" width={86} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          <Tooltip contentStyle={{ background: "var(--surface)", color: "var(--ink)" }} />
          <Bar dataKey="disponibles" name="Disponibles" radius={[0, 4, 4, 0]}>{stock.map((item) => <Cell key={item.id} fill={item.color} />)}</Bar>
        </BarChart>
      </ResponsiveContainer></div>
    </section>
    <section className="panel"><h2>Cuentas y perfiles entregados</h2><p>Actividad de los últimos 30 días</p>
      <div className="chart" role="img" aria-label="Gráfica de cuentas completas y perfiles entregados por día"><ResponsiveContainer width="100%" height="100%">
        <AreaChart data={serie} margin={{ left: 0, right: 12, top: 12 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="dia" tickFormatter={(day: string) => day.slice(5).replace("-", "/")} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          <YAxis width={30} allowDecimals={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          <Tooltip contentStyle={{ background: "var(--surface)", color: "var(--ink)" }} />
          <Area dataKey="cantidad" name="Cuentas entregadas" stroke="#4879fc" fill="#4879fc" fillOpacity={0.16} />
          <Area dataKey="perfiles" name="Perfiles entregados" stroke="#1c9b81" fill="#1c9b81" fillOpacity={0.16} />
        </AreaChart>
      </ResponsiveContainer></div>
    </section>
  </div>;
}
