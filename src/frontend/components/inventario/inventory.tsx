"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import { Plus, Upload, Send } from "lucide-react";
import { account } from "@/lib/validations/schemas";
import { provider } from "@/features/inventario/revision";
import { states } from "@/lib/validations/schemas";
import { calendarDate, date, mexicoDay, stateLabel } from "@/lib/utils/format";
import { LoadForm } from "./load-form";
import { AccountHistory } from "./account-history";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Heading } from "@/components/shared/heading";
import { Empty, Failure, Pagination, Pending } from "@/components/shared/states";
import { Secrets } from "@/components/shared/secret";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import type { Account, Page, Platform } from "@/types/data";
import type { Profile } from "@/types/profile";

type Mode = "add" | "edit" | "import" | "report" | "detail" | "archive" | "delete" | "history";
export function Inventory({ platform, profile, add }: { platform: Platform; profile: Profile; add: boolean }) {
  const admin = profile.rol === "ADMIN";
  const [mode, setMode] = useState<Mode | null>(add && platform.activa && admin ? "add" : null);
  const [selected, setSelected] = useState<Account | null>(null);
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ plataforma_id: platform.id, page: String(page), q, ...(state && { estado: state }) });
  const inventory = useApi<Page<Account>>(`cuentas?${params}`);
  const { run, busy } = useAction();
  const open = (next: Mode, row?: Account) => { setSelected(row ?? null); setMode(next); };
  const close = () => { setMode(null); setSelected(null); };
  const titles: Record<Mode, string> = { add: "Agregar cuenta", edit: "Editar cuenta", import: "Cargar cuentas", report: "Reportar cuenta", detail: "Detalle de la cuenta", archive: "Archivar cuenta", delete: "Eliminar cuenta", history: "Historial de la cuenta" };
  return <>
    <Link href="/inventario" className="text-link">‹ Plataformas</Link>
    <Heading title={platform.nombre} description={platform.activa ? "Consulta y administra las cuentas de esta plataforma." : "Esta plataforma está desactivada."}>
      {platform.activa && <div className="actions">{admin && <><Button onClick={() => open("add")}><Plus size={17} />Agregar cuenta</Button>
        <Button variant="outline" onClick={() => open("import")}><Upload size={17} />Carga masiva</Button></>}
        <Button variant="outline" asChild><Link href={`/entregas?nueva=1&plataforma=${platform.id}`}><Send size={16} />Entregar</Link></Button></div>}
    </Heading>
    <div className="filters"><label>Buscar correo<input type="search" value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} /></label>
      <label>Estado<select value={state} onChange={(event) => { setState(event.target.value); setPage(1); }}><option value="">Todos</option>{states.map((item) => <option key={item} value={item}>{stateLabel(item)}</option>)}</select></label>
      {admin && <Button variant="outline" asChild><a href={`/api/exportaciones?${params}`}>Exportar página CSV</a></Button>}</div>
    {inventory.error ? <Failure error={inventory.error} retry={() => void inventory.refetch()} /> : !inventory.data ? <Pending /> : <>
      {!inventory.data.items.length ? <Empty text="No hay cuentas en esta vista." /> : <div className="records">
        <div className="record-head"><span>Correo</span><span>Estado</span><span>Ingreso</span><span>Acciones</span></div>
        {inventory.data.items.map((row) => <article className="record" key={row.id}>
          <strong>{row.correo}</strong><div className="actions"><span className="badge" data-state={row.estado}>
            {row.estado === "DISPONIBLE" && row.perfiles_entregados > 0 ? "Parcial" : stateLabel(row.estado)}</span>
            {row.fecha_vencimiento && row.fecha_vencimiento <= mexicoDay() && <span className="badge" data-state="Sin stock">VENCIDA</span>}</div><time>{date(row.fecha_ingreso)}</time>
          <Button variant="outline" onClick={() => open("detail", row)}>Ver cuenta</Button>
        </article>)}</div>}
      <Pagination {...inventory.data} change={setPage} />
    </>}
    <Modal title={mode ? titles[mode] : ""} open={Boolean(mode)} onClose={close}>
      {mode === "edit" && selected && <AccountForm selected={selected} onSave={async (values) => {
        const result = await run(`cuentas/${selected.id}`, "PATCH", values);
        if (result) close();
      }} busy={busy} />}
      {(mode === "add" || mode === "import") && admin && <LoadForm key={mode} platform={platform.id} platformName={platform.nombre} bulk={mode === "import"} close={close} />}
      {mode === "detail" && selected && <div className="form-stack">
        <strong className="break-all">{selected.correo}</strong>
        <p>Proveedor: {selected.proveedor || "Sin proveedor"}</p>
        <p>Perfiles de la cuenta: {selected.perfiles_capacidad ?? platform.perfiles_por_cuenta}
          {selected.perfiles_entregados > 0 && ` · ${selected.perfiles_entregados} entregados por separado`}</p>
        {selected.fecha_vencimiento && <p>Vence el {calendarDate(selected.fecha_vencimiento)}</p>}
        {(admin || profile.puede_revelar) && <Secrets endpoint={`cuentas/${selected.id}/revelar`} />}
        <div className="actions">
          <Button variant="outline" onClick={() => setMode("history")}>Ver historial</Button>
          {admin && selected.estado === "DISPONIBLE" && <Button variant="outline" onClick={() => setMode("edit")}>Editar</Button>}
          {selected.estado === "VENDIDA" && <Button variant="outline" onClick={() => setMode("report")}>Reportar</Button>}
          {admin && ["DISPONIBLE", "VENDIDA", "REEMPLAZADA"].includes(selected.estado) && <Button variant="outline" onClick={() => setMode("archive")}>Archivar</Button>}
          {admin && selected.estado === "ARCHIVADA" && <Button variant="destructive" onClick={() => setMode("delete")}>Eliminar</Button>}
        </div>
      </div>}
      {mode === "history" && selected && <div className="form-stack">
        <p>Correo vigente: <strong>{selected.correo}</strong></p>
        <AccountHistory id={selected.id} />
        <Button variant="outline" onClick={() => setMode("detail")}>Volver a la cuenta</Button>
      </div>}
      {mode === "report" && selected && <form className="form-stack" onSubmit={async (event) => {
        event.preventDefault(); const fields = new FormData(event.currentTarget);
        if (await run("reportes", "POST", { cuenta_id: selected.id, motivo: fields.get("motivo"), descripcion: fields.get("descripcion") })) close();
      }}><label>Motivo<input name="motivo" required maxLength={160} /></label><label>Observaciones<textarea name="descripcion" maxLength={1000} /></label><Button disabled={busy}>Registrar reporte</Button></form>}
      {(mode === "archive" || mode === "delete") && selected && <div className="form-stack">
        <p>{selected.correo}</p>
        <p>{mode === "archive" ? "La cuenta dejará de estar disponible para entregas." : "La eliminación es permanente y solo se permite si la cuenta no tiene entregas ni reportes asociados."}</p>
        <Button variant="destructive" disabled={busy} onClick={async () => {
          if (await (mode === "archive" ? run("cuentas/archivar", "POST", { ids: [selected.id] }) : run(`cuentas/${selected.id}`, "DELETE"))) close();
        }}>{mode === "archive" ? "Confirmar archivado" : "Confirmar eliminación"}</Button>
      </div>}
    </Modal>
  </>;
}

const formSchema = account.pick({ correo: true }).extend({ contrasena: z.string().max(1024), proveedor: provider });
function AccountForm({ selected, onSave, busy }: { selected: Account; onSave: (data: object) => Promise<void>; busy: boolean }) {
  const form = useForm<z.input<typeof formSchema>, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema), defaultValues: { correo: selected.correo, contrasena: "", proveedor: selected.proveedor ?? "" },
  });
  return <form className="form-stack" onSubmit={form.handleSubmit(async ({ contrasena, ...rest }) => {
    await onSave({ ...rest, ...(contrasena && { contrasena }) });
  })}>
    <label>Correo electrónico<input type="email" {...form.register("correo")} required /></label>
    <label>Nueva contraseña (opcional)<input type="password" autoComplete="off" {...form.register("contrasena")} /></label>
    <label>Proveedor (opcional)<input {...form.register("proveedor")} maxLength={120} /></label>
    {Object.values(form.formState.errors).map((error, index) => <p className="message" role="alert" key={index}>{error.message}</p>)}
    <Button disabled={busy || form.formState.isSubmitting}>Guardar cuenta</Button>
  </form>;
}

