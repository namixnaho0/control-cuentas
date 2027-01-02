"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Failure, Pending } from "@/components/shared/states";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { canLoad, decisionSchema, type Decision, type LoadPreview } from "@/features/inventario/revision";
import { calendarDate } from "@/lib/utils/format";
import type { Page, Platform } from "@/types/data";

function DecisionSelect({ value, change, label }: { value?: Decision; change: (value?: Decision) => void; label: string }) {
  return <label>{label}<select value={value ?? ""} onChange={(event) => change(decisionSchema.safeParse(event.target.value).data)}>
    <option value="">Elige una opción</option>
    <option value="MANTENER">Mantener en stock hasta aprobar</option>
    <option value="RETIRAR">Retirar del stock ahora</option>
  </select></label>;
}

export function LoadAccounts({ initialPlatform = "", initiallyOpen = false }: { initialPlatform?: string; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return <>
    <Button variant="outline" onClick={() => setOpen(true)}><Upload size={16} />Cargar cuentas</Button>
    <Modal title="Cargar cuentas" open={open} onClose={() => setOpen(false)}>
      {open && <LoadForm initialPlatform={initialPlatform} close={() => setOpen(false)} />}
    </Modal>
  </>;
}

function LoadForm({ initialPlatform, close }: { initialPlatform: string; close: () => void }) {
  const [platform, setPlatform] = useState(initialPlatform);
  const [preview, setPreview] = useState<LoadPreview[] | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision | undefined>>({});
  const { run, busy } = useAction();
  const providers = useApi<string[]>("proveedores");
  const platforms = useApi<Page<Platform>>("plataformas?limit=100");
  const options = platforms.data?.items.filter((item) => item.activa) ?? [];
  const selected = options.find((item) => item.id === platform);
  const affected = preview?.filter((row) => canLoad(row) && row.anterior?.estado === "DISPONIBLE") ?? [];
  const allDecision = affected.length && affected.every((row) => decisions[row.correo] === decisions[affected[0].correo])
    ? decisions[affected[0].correo] : undefined;
  const rows = preview?.filter(canLoad) ?? [];
  const reset = () => { setPreview(null); setDecisions({}); };
  if (platforms.error) return <Failure error={platforms.error} retry={() => void platforms.refetch()} />;
  if (!platforms.data) return <Pending />;
  return <form className="form-stack" onSubmit={async (event) => {
    event.preventDefault();
    if (busy || !selected) return;
    const data = new FormData(event.currentTarget);
    data.set("plataforma_id", selected.id);
    if (!preview) {
      const result = await run<LoadPreview[]>("importaciones", "POST", data, "Vista previa lista");
      if (result) setPreview(result);
      return;
    }
    const confirmation = Object.fromEntries(rows.map((row) => [row.correo, {
      anterior_id: row.anterior?.id ?? null, decision: decisions[row.correo],
    }]));
    data.set("confirmar", "true");
    data.set("decisiones", JSON.stringify(confirmation));
    if (await run("importaciones", "POST", data, "Cuentas enviadas a revisión")) close();
  }}>
    <label>Plataforma<select required disabled={busy} value={selected?.id ?? ""} onChange={(event) => { setPlatform(event.target.value); reset(); }}>
      <option value="">Selecciona una plataforma</option>
      {options.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
    </select></label>
    <label>Listado de cuentas<textarea rows={4} name="texto" disabled={busy} onChange={reset} placeholder="usuario@ejemplo.com:contraseña" /></label>
    <label>O elige un archivo CSV o XLSX<input type="file" name="archivo" disabled={busy} accept=".csv,.xlsx" onChange={reset} /></label>
    <label>Proveedor (opcional)<input name="proveedor" maxLength={120} list="proveedores-carga" /></label>
    <label>Panel (opcional)<input name="panel" maxLength={120} /></label>
    <datalist id="proveedores-carga">{providers.data?.map((name) => <option key={name} value={name} />)}</datalist>
    <label>Duración<select name="duracion"><option value="1">30 días</option><option value="3">3 meses</option><option value="6">6 meses</option></select></label>
    {preview && <div className="preview" aria-live="polite">
      {preview.map((row) => <div key={row.index}><span>{row.correo || "Sin correo"}</span><b>{row.estado}</b></div>)}
    </div>}
    {affected.length > 0 && <section className="panel form-stack" aria-label="Decisiones de renovación">
      <h2>Renovaciones con stock disponible · {selected?.nombre}</h2>
      <p>Decide qué hacer con el ciclo anterior. El ciclo nuevo requiere revisión en ambos casos.</p>
      {affected.length > 1 && <DecisionSelect label="Aplicar a todas" value={allDecision} change={(value) => setDecisions(Object.fromEntries(affected.map((row) => [row.correo, value])))} />}
      {affected.map((row) => <div className="form-stack" key={row.correo}>
        <p>{row.anterior?.proveedor || "Sin proveedor"} · {row.anterior?.fecha_vencimiento ? `vence el ${calendarDate(row.anterior.fecha_vencimiento)}` : "sin vencimiento registrado"}</p>
        <DecisionSelect label={row.correo} value={decisions[row.correo]} change={(value) => setDecisions((old) => ({ ...old, [row.correo]: value }))} />
      </div>)}
    </section>}
    <div className="actions">
      {preview && <Button type="button" variant="outline" onClick={reset}>Volver a verificar</Button>}
      <Button disabled={!selected || busy || Boolean(preview && (!rows.length || affected.some((row) => !decisions[row.correo])))}>{preview ? "Enviar a revisión" : "Ver vista previa"}</Button>
    </div>
  </form>;
}
