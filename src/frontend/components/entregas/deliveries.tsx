"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Heading } from "@/components/shared/heading";
import { Empty, Failure, Pagination, Pending } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Secrets } from "@/components/shared/secret";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { date } from "@/lib/utils/format";
import type { Delivery, DeliveryWithAccounts, Page, Stock } from "@/types/data";
import styles from "./deliveries.module.css";

function deliveryUnits(item: Delivery) {
  return `${item.cantidad} ${item.modalidad === "PERFIL" ? (item.cantidad === 1 ? "perfil" : "perfiles") : (item.cantidad === 1 ? "cuenta completa" : "cuentas completas")}`;
}

function deliveredAccounts(item: DeliveryWithAccounts) {
  if (item.modalidad === "COMPLETA") return item.entrega_detalles.map(({ cuentas }) => ({
    correo: cuentas?.correo, units: "Cuenta completa",
  }));
  const profiles = new Map<string | undefined, number[]>();
  for (const detail of item.entrega_perfiles) {
    const email = detail.cuentas?.correo;
    const numbers = profiles.get(email) ?? [];
    numbers.push(detail.numero);
    profiles.set(email, numbers);
  }
  return Array.from(profiles, ([correo, numbers]) => ({
    correo, units: `${numbers.length === 1 ? "Perfil" : "Perfiles"} ${numbers.sort((a, b) => a - b).join(", ")}`,
  }));
}

export function Deliveries({ create, platform }: { create: boolean; platform?: string }) {
  const [open, setOpen] = useState(create);
  const [page, setPage] = useState(1);
  const data = useApi<Page<DeliveryWithAccounts>>(`entregas?page=${page}`);
  return <>
    <Heading title="Entregas" description="Entrega cuentas completas o perfiles disponibles."><Button onClick={() => setOpen(true)}><Plus size={17} />Nueva entrega</Button></Heading>
    {data.error ? <Failure error={data.error} retry={() => void data.refetch()} /> : !data.data ? <Pending /> : <>
      {data.data.items.length ? <div className={styles.scroll} tabIndex={0} role="region" aria-label="Historial de entregas">
        <table className={styles.table}>
          <thead><tr>
            <th scope="col">Correo</th><th scope="col">Entregó</th><th scope="col">Fecha y hora</th>
            <th scope="col">Dato</th><th scope="col">Folio</th>
          </tr></thead>
          <tbody>{data.data.items.flatMap((item) => {
            const accounts = deliveredAccounts(item);
            const rows = accounts.length ? accounts : [{ correo: undefined, units: deliveryUnits(item) }];
            return rows.map(({ correo, units }, index) => <tr key={`${item.id}:${index}`}>
              <td><strong>{correo ?? "Correo no disponible"}</strong></td>
              <td>{item.profiles.nombre}{item.cliente && <small>Cliente: {item.cliente}</small>}</td>
              <td><time dateTime={item.fecha_entrega}>{date(item.fecha_entrega)}</time></td>
              <td>{units}<small>{item.plataformas.nombre}</small></td>
              <td><Link className="text-link" href={`/entregas/${item.id}`} aria-label={`Ver entrega ${item.folio}`}>#{item.folio}</Link></td>
            </tr>);
          })}</tbody>
        </table>
      </div> : <Empty text="Todavía no hay entregas registradas." />}
      <Pagination {...data.data} change={setPage} />
    </>}
    <Modal title="Nueva entrega" open={open} onClose={() => setOpen(false)}>{open && <DeliveryForm platform={platform} />}</Modal>
  </>;
}

function DeliveryForm({ platform }: { platform?: string }) {
  const stock = useApi<Stock[]>("dashboard/stock");
  const router = useRouter();
  const [platformId, setPlatform] = useState(platform ?? "");
  const [quantity, setQuantity] = useState("1");
  const [modeChoice, setModeChoice] = useState<Delivery["modalidad"] | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const inFlight = useRef(false);
  const { run, busy } = useAction();
  const selected = stock.data?.find((item) => item.id === platformId);
  const mode = modeChoice ?? (selected?.disponibles === 0 && selected.perfiles_disponibles > 0 ? "PERFIL" : "COMPLETA");
  const available = mode === "PERFIL" ? Math.min(selected?.perfiles_disponibles ?? 0, 500) : selected?.disponibles ?? 0;
  if (stock.error) return <Failure error={stock.error} retry={() => void stock.refetch()} />;
  if (!stock.data) return <Pending />;
  return <form className="form-stack" onSubmit={async (event) => {
    event.preventDefault();
    if (inFlight.current) return;
    const form = new FormData(event.currentTarget);
    const payload = { plataforma_id: platformId, cantidad: Number(quantity), modalidad: mode, cliente: String(form.get("cliente") ?? ""), observaciones: String(form.get("observaciones") ?? "") };
    const fingerprint = JSON.stringify(payload);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() };
    inFlight.current = true;
    setSubmitted(true);
    try {
      const result = await run<Delivery>("entregas", "POST", { ...payload, idempotency_key: attempt.current.key }, "Entrega confirmada");
      if (result) router.push(`/entregas/${result.id}`);
    } finally { inFlight.current = false; }
  }}>
    <label>Plataforma<select value={platformId} onChange={(event) => { setPlatform(event.target.value); setSubmitted(false); }} disabled={busy} required><option value="">Elige una plataforma</option>
      {stock.data.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
    <label>Tipo de entrega<select value={mode} disabled={busy} onChange={(event) => {
      setModeChoice(event.target.value === "PERFIL" ? "PERFIL" : "COMPLETA"); setSubmitted(false); setQuantity("1");
    }}><option value="COMPLETA">Cuenta completa</option><option value="PERFIL">Por perfil</option></select></label>
    {selected && <p>{selected.disponibles} cuentas completas · {selected.perfiles_disponibles} perfiles disponibles</p>}
    <div className="actions">{[1, 5, 10, 20, 50].map((value) => <Button type="button" key={value} variant={Number(quantity) === value ? "default" : "outline"} aria-pressed={Number(quantity) === value} disabled={busy || available < value} onClick={() => { setQuantity(String(value)); setSubmitted(false); }}>{value}</Button>)}</div>
    <label>Cantidad<input type="number" min={1} max={submitted ? undefined : available} required disabled={busy} value={quantity} onChange={(event) => { setQuantity(event.target.value); setSubmitted(false); }} /></label>
    {(mode === "COMPLETA" || Number(quantity) > 1) && <label>Cliente (opcional)<input name="cliente" maxLength={150} /></label>}
    <label>Observaciones<textarea name="observaciones" maxLength={1000} /></label>
    <Button disabled={busy || !selected || (!submitted && Number(quantity) > available)}>Confirmar entrega</Button>
  </form>;
}

export function DeliveryDetail({ id, reveal }: { id: string; reveal: boolean }) {
  const result = useApi<Delivery>(`entregas/${id}`);
  if (result.error) return <Failure error={result.error} retry={() => void result.refetch()} />;
  if (!result.data) return <Pending />;
  const item = result.data;
  return <><Link href="/entregas" className="text-link">‹ Entregas</Link>
    <Heading title={`Entrega #${item.folio}`} description={`${item.plataformas.nombre} · ${date(item.fecha_entrega)}`} />
    <div className="panel form-stack"><h2>{deliveryUnits(item)}</h2><p>Entregó: {item.profiles.nombre}</p>{item.cliente && <p>Cliente: {item.cliente}</p>}{item.observaciones && <p>{item.observaciones}</p>}
      {reveal ? <Secrets endpoint={`entregas/${id}/copiar`} /> : <p>Solicita permiso a un administrador para consultar las credenciales.</p>}</div>
  </>;
}
