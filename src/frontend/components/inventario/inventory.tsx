"use client";
import "@fontsource-variable/inter";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import { ArrowLeft, Plus, Upload, Send } from "lucide-react";
import { account } from "@/lib/validations/schemas";
import { provider } from "@/features/inventario/revision";
import { calendarDate } from "@/lib/utils/format";
import { LoadForm } from "./load-form";
import { AccountHistory } from "./account-history";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { PlatformLogo } from "@/components/shared/platform-logo";
import { InventoryTable, type InventoryRow } from "./inventory-table";
import { Secrets } from "@/components/shared/secret";
import { useAction } from "@/hooks/action";
import type { Platform } from "@/types/data";
import type { Profile } from "@/types/profile";

type Mode = "add" | "edit" | "import" | "report" | "detail" | "archive" | "delete" | "history" | "sell" | "sale";
export function Inventory({ platform, profile, add }: { platform: Platform; profile: Profile; add: boolean }) {
  const admin = profile.rol === "ADMIN";
  const [mode, setMode] = useState<Mode | null>(add && platform.activa && admin ? "add" : null);
  const [selected, setSelected] = useState<InventoryRow | null>(null);
  const [profileNumber, setProfileNumber] = useState<number|null>(null);
  const [saleKey,setSaleKey] = useState("");
  const [sale,setSale] = useState<string|null>(null);
  const { run, busy } = useAction();
  const open = (next: Mode, row?: InventoryRow, profile: number|null=null) => {
    setSelected(row ?? null); setProfileNumber(profile); setMode(next); setSale(null);
    if(next==="sell") setSaleKey(crypto.randomUUID());
  };
  const close = () => { setMode(null); setSelected(null); setSale(null); };
  const titles: Record<Mode, string> = { add: "Agregar cuenta", edit: "Editar cuenta", import: "Cargar cuentas", report: profileNumber ? `Reportar perfil ${profileNumber}` : "Reportar cuenta", detail: "Detalle de la cuenta", archive: "Archivar cuenta", delete: "Eliminar cuenta", history: "Historial de la cuenta", sell: profileNumber ? `Vender perfil ${profileNumber}` : "Vender cuenta completa", sale: profileNumber ? `Editar venta · Perfil ${profileNumber}` : "Editar venta · Cuenta completa" };
  return <div className="inventory-detail">
    <header className="inventory-heading">
      <div className="inventory-title"><Link href="/inventario"><ArrowLeft size={17} />Volver al inventario</Link>
        <h1><PlatformLogo slug={platform.slug} icon={platform.icono} />{platform.nombre}</h1></div>
      {platform.activa && <div className="actions">{admin && <><Button onClick={() => open("add")}><Plus size={17} />Agregar cuenta</Button>
        <Button variant="outline" onClick={() => open("import")}><Upload size={17} />Carga masiva</Button></>}
        <Button variant="outline" asChild><Link href={`/entregas?nueva=1&plataforma=${platform.id}`}><Send size={16} />Entregar</Link></Button></div>}
    </header>
    <InventoryTable platform={platform} admin={admin} reveal={admin||profile.puede_revelar} action={open} />
    <Modal title={mode ? titles[mode] : ""} open={Boolean(mode)} onClose={close}>
      {mode === "edit" && selected && <AccountForm selected={selected} onSave={async (values) => {
        const result = await run(`cuentas/${selected.id}`, "PATCH", values);
        if (result) close();
      }} busy={busy} />}
      {(mode === "add" || mode === "import") && admin && <LoadForm key={mode} platform={platform.id} platformName={platform.nombre} bulk={mode === "import"} close={close} />}
      {mode === "detail" && selected && <div className="form-stack">
        <strong className="break-all">{selected.correo}</strong>
        <p>Proveedor: {selected.proveedor || "Sin proveedor"}</p>
        <p>Panel: {selected.panel || "Sin panel"}</p>
        <p>Ingreso: {calendarDate(selected.fecha_ingreso.slice(0,10))}</p>
        <p>Perfiles de la cuenta: {selected.perfiles_capacidad ?? platform.perfiles_por_cuenta}
          {selected.perfiles_entregados > 0 && ` · ${selected.perfiles_entregados} entregados por separado`}</p>
        {selected.fecha_vencimiento && <p>Vence el {calendarDate(selected.fecha_vencimiento)}</p>}
        {(admin || profile.puede_revelar) && <Secrets endpoint={`cuentas/${selected.id}/revelar`} />}
        <div className="actions">
          <Button variant="outline" onClick={() => setMode("history")}>Ver historial</Button>
          {admin && selected.estado === "DISPONIBLE" && <Button variant="outline" onClick={() => setMode("edit")}>Editar</Button>}
          {selected.estado === "VENDIDA" && <Button variant="outline" onClick={() => setMode("report")}>Reportar</Button>}
          {admin && ["DISPONIBLE", "VENDIDA", "REEMPLAZADA"].includes(selected.estado) && <Button variant="outline" onClick={() => setMode("archive")}>Archivar</Button>}
          {admin && selected.eliminable && <Button variant="destructive" onClick={() => setMode("delete")}>Eliminar cuenta</Button>}
        </div>
      </div>}
      {mode === "history" && selected && <div className="form-stack">
        <p>Correo vigente: <strong>{selected.correo}</strong></p>
        <AccountHistory id={selected.id} />
        <Button variant="outline" onClick={() => setMode("detail")}>Volver a la cuenta</Button>
      </div>}
      {mode === "report" && selected && <form className="form-stack" onSubmit={async (event) => {
        event.preventDefault(); const fields = new FormData(event.currentTarget);
        if (await run(`cuentas/${selected.id}/reportar`, "POST", { perfil:profileNumber, motivo: fields.get("motivo"), descripcion: fields.get("descripcion") })) close();
      }}><label>Motivo<input name="motivo" required maxLength={160} /></label><label>Observaciones<textarea name="descripcion" maxLength={1000} /></label><Button disabled={busy}>Registrar reporte</Button></form>}
      {mode==="sell" && selected && <div className="form-stack">
        <p><strong className="break-all">{selected.correo}</strong></p>
        <p>{profileNumber ? `Se venderá solo el perfil ${profileNumber}; los demás perfiles seguirán disponibles.` : `Se venderá la cuenta completa con sus ${selected.capacidad} perfiles.`}</p>
        {sale ? <><p>Venta registrada.</p>{(admin||profile.puede_revelar) && <Secrets endpoint={`entregas/${sale}/copiar`} />}<Button onClick={close}>Listo</Button></>
        : <Button disabled={busy} onClick={async()=>{const id=await run<string>(`cuentas/${selected.id}/vender`,"POST",{perfil:profileNumber,idempotency_key:saleKey},"Venta registrada");if(id)setSale(id);}}>Confirmar venta</Button>}
      </div>}
      {mode==="sale" && selected && <SaleEditor key={`${selected.id}:${profileNumber??"completa"}`} row={selected} perfil={profileNumber} platform={platform} close={close} />}
      {mode === "archive" && selected && <div className="form-stack">
        <p>{selected.correo}</p>
        <p>La cuenta dejará de estar disponible para entregas.</p>
        <Button variant="destructive" disabled={busy} onClick={async () => {
          if (await run("cuentas/archivar", "POST", { ids: [selected.id] })) close();
        }}>Confirmar archivado</Button>
      </div>}
      {mode === "delete" && selected && <form className="form-stack" onSubmit={async (event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        if (await run(`cuentas/${selected.id}`, "DELETE", { motivo: String(fields.get("motivo") ?? "") }, "Cuenta eliminada")) close();
      }}>
        <p><strong className="break-all">{selected.correo}</strong></p>
        <p>La cuenta se retirará del inventario y se conservará en la base de datos. Solo se permite si no tiene entregas ni reportes asociados.</p>
        <label>Motivo de la eliminación<textarea name="motivo" required maxLength={500} placeholder="Explica por qué se elimina esta cuenta" /></label>
        <Button variant="destructive" disabled={busy}>Confirmar eliminación</Button>
      </form>}
    </Modal>
  </div>;
}

function SaleEditor({row,perfil,platform,close}:{row:InventoryRow;perfil:number|null;platform:Platform;close:()=>void}) {
  const {run,busy}=useAction();
  const [target,setTarget]=useState(1);
  const sold=new Set(row.vendidos); const reported=new Set(row.reportados);
  const blocked=!platform.activa||!["DISPONIBLE","VENDIDA"].includes(row.estado)||reported.size>0;
  const change=async (data:object,message:string)=>{ if(await run(`cuentas/${row.id}/venta`,"PATCH",data,message)) close(); };
  if(perfil===null) {
    const canChange=row.completa_vendida&&Boolean(row.completa_entrega_id)&&!blocked;
    return <div className="form-stack inv-sale-editor">
      <div className="inv-sale-current">
        <span className="inv-tag" data-tone="purple">Cuenta completa vendida</span>
        <strong className="break-all">{row.correo}</strong>
        <p>Esta venta incluye los {row.capacidad} perfiles de la cuenta.</p>
      </div>
      {blocked||!canChange ? <p className="message" role="alert">La venta completa ya no se puede editar. Actualiza la tabla e inténtalo de nuevo.</p> : <>
        <section className="inv-sale-option">
          <h3>Cambiar a venta por perfil</h3>
          <p>La cuenta seguirá disponible; solo el perfil elegido quedará vendido.</p>
          <label>Perfil que conservará la venta<select value={target} onChange={event=>setTarget(Number(event.target.value))}>{Array.from({length:row.capacidad},(_,index)=>index+1).map(number=><option key={number} value={number}>Perfil {number}</option>)}</select></label>
          <Button disabled={busy} onClick={()=>void change({accion:"COMPLETA_A_PERFIL",perfil:target},`Venta cambiada al perfil ${target}`)}>Cambiar a perfil {target}</Button>
        </section>
        <section className="inv-sale-option inv-sale-remove">
          <h3>Quitar venta completa</h3>
          <p>La cuenta y todos sus perfiles volverán a estar disponibles. La edición quedará en el historial.</p>
          <Button variant="outline" className="inv-remove-sale" disabled={busy} onClick={()=>void change({accion:"QUITAR_COMPLETA"},"Venta completa quitada")}>Quitar venta completa</Button>
        </section>
      </>}
    </div>;
  }
  const canConvert=!blocked&&!row.completa_vendida&&sold.size===1&&sold.has(perfil);
  const canRemove=!blocked&&!row.completa_vendida&&sold.has(perfil);
  return <div className="form-stack inv-sale-editor">
    <div className="inv-sale-current">
      <span className="inv-tag" data-tone="red">Perfil {perfil} vendido</span>
      <strong className="break-all">{row.correo}</strong>
      <p>Esta venta entrega únicamente el perfil {perfil}.</p>
    </div>
    {blocked ? <p className="message" role="alert">No puedes editar la venta mientras haya reportes abiertos o la cuenta no esté disponible.</p> : <>
      <section className="inv-sale-option">
        <h3>Cambiar a venta completa</h3>
        <p>Reemplaza la venta del perfil {perfil} por la cuenta completa con sus {row.capacidad} perfiles.</p>
        {!canConvert&&<p>{sold.size>1?"Solo puedes cambiar a completa cuando este es el único perfil vendido.":"Esta venta ya no corresponde a un perfil vendido."}</p>}
        <Button disabled={busy||!canConvert} onClick={()=>void change({accion:"PERFIL_A_COMPLETA",perfil},"Venta cambiada a cuenta completa")}>Cambiar a venta completa</Button>
      </section>
      <section className="inv-sale-option inv-sale-remove">
        <h3>Quitar venta del perfil {perfil}</h3>
        <p>El perfil {perfil} volverá a estar disponible. La edición quedará en el historial.</p>
        <Button variant="outline" className="inv-remove-sale" disabled={busy||!canRemove} onClick={()=>void change({accion:"QUITAR_PERFIL",perfil},`Venta del perfil ${perfil} quitada`)}>Quitar venta del perfil {perfil}</Button>
      </section>
    </>}
  </div>;
}

const formSchema = account.pick({ correo: true }).extend({ contrasena: z.string().max(1024), proveedor: provider,panel:provider });
function AccountForm({ selected, onSave, busy }: { selected: InventoryRow; onSave: (data: object) => Promise<void>; busy: boolean }) {
  const form = useForm<z.input<typeof formSchema>, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema), defaultValues: { correo: selected.correo, contrasena: "", proveedor: selected.proveedor ?? "",panel:selected.panel??"" },
  });
  return <form className="form-stack" onSubmit={form.handleSubmit(async ({ contrasena, ...rest }) => {
    await onSave({ ...rest, ...(contrasena && { contrasena }) });
  })}>
    <label>Correo electrónico<input type="email" {...form.register("correo")} required /></label>
    <label>Nueva contraseña (opcional)<input type="password" autoComplete="off" {...form.register("contrasena")} /></label>
    <label>Proveedor (opcional)<input {...form.register("proveedor")} maxLength={120} /></label>
    <label>Panel (opcional)<input {...form.register("panel")} maxLength={120} /></label>
    {Object.values(form.formState.errors).map((error, index) => <p className="message" role="alert" key={index}>{error.message}</p>)}
    <Button disabled={busy || form.formState.isSubmitting}>Guardar cuenta</Button>
  </form>;
}

