"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { canLoad, decisionSchema, type Decision, type LoadPreview, type PreviousAccount } from "@/features/inventario/revision";
import { calendarDate } from "@/lib/utils/format";

function DecisionSelect({ value, change, label }: { value?: Decision; change: (value?: Decision) => void; label: string }) {
  return <label>{label}<select value={value ?? ""} onChange={(event) => change(decisionSchema.safeParse(event.target.value).data)}>
    <option value="">Elige una opción</option>
    <option value="MANTENER">Mantener en stock hasta aprobar</option>
    <option value="RETIRAR">Retirar del stock ahora</option>
  </select></label>;
}

export function LoadForm({ platform, platformName, bulk, close }: { platform: string; platformName: string; bulk: boolean; close: () => void }) {
  const [preview, setPreview] = useState<LoadPreview[] | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision | undefined>>({});
  const { run, busy } = useAction();
  const providers = useApi<string[]>("proveedores");
  const affected = preview?.filter((row) => canLoad(row) && row.anterior?.estado === "DISPONIBLE") ?? [];
  const allDecision = affected.length && affected.every((row) => decisions[row.correo] === decisions[affected[0].correo])
    ? decisions[affected[0].correo] : undefined;
  const rows = preview?.filter(canLoad) ?? [];
  const reset = () => { setPreview(null); setDecisions({}); };
  return <form className="form-stack" onSubmit={async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.set("plataforma_id", platform);
    const correo = String(data.get("correo") ?? "").trim().toLowerCase();
    if (!preview) {
      if (bulk) {
        const result = await run<LoadPreview[]>("importaciones", "POST", data, "Vista previa lista");
        if (result) setPreview(result);
      } else {
        const result = await run<{ anterior: PreviousAccount | null; renovacion: boolean }>("cuentas/vista-previa", "POST", { plataforma_id: platform, correo }, "Vista previa lista");
        if (result) setPreview([{ index: 1, correo, estado: result.renovacion ? "Renovación" : "Válida", anterior: result.anterior }]);
      }
      return;
    }
    const confirmation = Object.fromEntries(rows.map((row) => [row.correo, {
      anterior_id: row.anterior?.id ?? null, decision: decisions[row.correo],
    }]));
    if (bulk) {
      data.set("confirmar", "true");
      data.set("decisiones", JSON.stringify(confirmation));
      if (await run("importaciones", "POST", data, "Cuentas enviadas a revisión")) close();
    } else if (await run("cuentas", "POST", { ...Object.fromEntries(data), ...confirmation[correo] }, "Cuenta enviada a revisión")) close();
  }}>
    {bulk ? <>
      <label>Listado de cuentas<textarea rows={4} name="texto" onChange={reset} placeholder="usuario@ejemplo.com:contraseña" /></label>
      <label>O elige un archivo CSV o XLSX<input type="file" name="archivo" accept=".csv,.xlsx" onChange={reset} /></label>
    </> : <>
      <label>Correo electrónico<input type="email" name="correo" required onChange={reset} /></label>
      <label>Contraseña<input type="password" autoComplete="off" name="contrasena" maxLength={1024} required /></label>
    </>}
    <label>Proveedor (opcional)<input name="proveedor" maxLength={120} list="proveedores-carga" /></label>
    <label>Panel (opcional)<input name="panel" maxLength={120} /></label>
    <datalist id="proveedores-carga">{providers.data?.map((name) => <option key={name} value={name} />)}</datalist>
    <label>Duración<select name="duracion"><option value="1">30 días</option><option value="3">3 meses</option><option value="6">6 meses</option></select></label>
    {preview && <div className="preview" aria-live="polite">
      {preview.map((row) => <div key={row.index}><span>{row.correo || "Sin correo"}</span><b>{row.estado}</b></div>)}
    </div>}
    {affected.length > 0 && <section className="panel form-stack" aria-label="Decisiones de renovación">
      <h2>Renovaciones con stock disponible · {platformName}</h2>
      <p>Decide qué hacer con el ciclo anterior. El ciclo nuevo requiere revisión en ambos casos.</p>
      {affected.length > 1 && <DecisionSelect label="Aplicar a todas" value={allDecision} change={(value) => setDecisions(Object.fromEntries(affected.map((row) => [row.correo, value])))} />}
      {affected.map((row) => <div className="form-stack" key={row.correo}>
        <p>{row.anterior?.proveedor || "Sin proveedor"} · {row.anterior?.fecha_vencimiento ? `vence el ${calendarDate(row.anterior.fecha_vencimiento)}` : "sin vencimiento registrado"}</p>
        <DecisionSelect label={row.correo} value={decisions[row.correo]} change={(value) => setDecisions((old) => ({ ...old, [row.correo]: value }))} />
      </div>)}
    </section>}
    <div className="actions">
      {preview && <Button type="button" variant="outline" onClick={reset}>Volver a verificar</Button>}
      <Button disabled={busy || Boolean(preview && (!rows.length || affected.some((row) => !decisions[row.correo])))}>{preview ? "Enviar a revisión" : "Ver vista previa"}</Button>
    </div>
  </form>;
}
