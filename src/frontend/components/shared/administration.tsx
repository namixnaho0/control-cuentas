"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Heading } from "./heading";
import { Empty, Failure, Pagination, Pending } from "./states";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { useApi } from "@/hooks/api";
import { useAction } from "@/hooks/action";
import { date, mexicoBoundary, stateLabel } from "@/lib/utils/format";
import type { Movement, Page, Platform } from "@/types/data";
import type { Profile } from "@/types/profile";

export function Administration({ kind, actor }: { kind: "plataformas" | "usuarios"; actor: string }) {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Platform | Profile | "new" | null>(null);
  const data = useApi<Page<Platform | Profile>>(`${kind}?page=${page}`);
  const { run, busy } = useAction();
  const platforms = kind === "plataformas";
  const current = editing === "new" ? null : editing;
  const platform = current && "slug" in current ? current : null;
  const profile = current && "email" in current ? current : null;
  return <>
    <Heading title={platforms ? "Configuración" : "Usuarios"} description={platforms ? "Administra las plataformas y sus umbrales de stock." : "Invita personas y administra sus permisos."}>
      <Button onClick={() => setEditing("new")}><Plus size={17} />{platforms ? "Agregar plataforma" : "Invitar usuario"}</Button>
    </Heading>
    {data.error ? <Failure error={data.error} retry={() => void data.refetch()} /> : !data.data ? <Pending /> : <>
      {data.data.items.length ? <div className="list">{data.data.items.map((item) => <article className="list-row" key={item.id}>
        <div><strong>{item.nombre}</strong><p>{"slug" in item ? `/${item.slug} · Stock mínimo: ${item.stock_minimo} · ${item.perfiles_por_cuenta} perfiles por cuenta` : `${item.email} · ${item.rol}`}</p></div>
        <div className="actions"><span className="badge" data-state={("activa" in item ? item.activa : item.activo) ? "DISPONIBLE" : "ARCHIVADA"}>{("activa" in item ? item.activa : item.activo) ? "Activo" : "Inactivo"}</span>
          {item.id !== actor && <Button variant="outline" onClick={() => setEditing(item)}>Editar</Button>}</div>
      </article>)}</div> : <Empty />}
      <Pagination {...data.data} change={setPage} />
    </>}
    <Modal title={platforms ? (platform ? "Editar plataforma" : "Agregar plataforma") : (profile ? "Editar usuario" : "Invitar usuario")} open={Boolean(editing)} onClose={() => setEditing(null)}>
      <form key={current?.id ?? "new"} className="form-stack" onSubmit={async (event) => {
        event.preventDefault(); const form = new FormData(event.currentTarget);
        const value = platforms ? {
          nombre: form.get("nombre"), slug: form.get("slug"), color: form.get("color"), icono: form.get("icono"),
          stock_minimo: Number(form.get("stock_minimo")), orden: Number(form.get("orden")), activa: form.has("activo"),
          perfiles_por_cuenta: Number(form.get("perfiles_por_cuenta")),
        } : {
          nombre: form.get("nombre"), ...(!profile && { email: form.get("email") }), rol: form.get("rol"),
          activo: form.has("activo"), puede_revelar: form.has("puede_revelar"),
        };
        if (await run(current ? `${kind}/${current.id}` : kind, current ? "PATCH" : "POST", value, !platforms && !current ? "Invitación enviada" : undefined)) setEditing(null);
      }}>
        <label>Nombre<input name="nombre" required maxLength={platforms ? 80 : 100} defaultValue={current?.nombre} /></label>
        {platforms ? <>
          <label>Identificador URL<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} defaultValue={platform?.slug} /></label>
          <label>Color<input name="color" type="color" defaultValue={platform?.color ?? "#2755d9"} /></label>
          <label>Icono<select name="icono" defaultValue={platform?.icono ?? "tv"}><option value="tv">Televisión</option><option value="music">Música</option><option value="video">Video</option></select></label>
          <label>Stock mínimo<input name="stock_minimo" required type="number" min={0} defaultValue={platform?.stock_minimo ?? 5} /></label>
          <label>Perfiles por cuenta<input name="perfiles_por_cuenta" required type="number" min={1} max={100} defaultValue={platform?.perfiles_por_cuenta ?? 1} /></label>
          <label>Orden<input name="orden" required type="number" min={0} defaultValue={platform?.orden ?? 0} /></label>
        </> : <>
          <label>Correo electrónico<input name="email" type="email" required defaultValue={profile?.email} readOnly={Boolean(profile)} /></label>
          <label>Rol<select name="rol" defaultValue={profile?.rol ?? "OPERADOR"}><option value="OPERADOR">Asistente</option><option value="ADMIN">Administrador</option></select></label>
          <label className="check"><input name="puede_revelar" type="checkbox" defaultChecked={profile?.puede_revelar} />Puede revelar credenciales</label>
        </>}
        <label className="check"><input name="activo" type="checkbox" defaultChecked={platform?.activa ?? profile?.activo ?? true} />Acceso activo</label>
        <Button disabled={busy}>{!platforms && !current ? "Enviar invitación" : "Guardar cambios"}</Button>
      </form>
    </Modal>
  </>;
}

const actions = ["ALTA", "EDICION", "ENTREGA", "REPORTAR", "REVISION", "RESOLVER", "REEMPLAZAR", "ARCHIVADO", "ELIMINACION", "REVELACION",
  "CARGA_REVISION", "RENOVACION", "RETIRO_RENOVACION", "ASIGNAR_REVISION", "LIBERAR_REVISION", "REVISION_ATRASADA",
  "APROBAR_REVISION", "REPORTAR_REVISION", "REVELAR_REVISION", "EDITAR_RESULTADO_REVISION", "EDITAR_CONTRASENA_REVISION", "VENTA_A_COMPLETA", "VENTA_A_PERFIL", "VENTA_CANCELADA"];
export function History({ admin }: { admin: boolean }) {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const stock = useApi<Page<Platform>>("plataformas?limit=100");
  const users = useApi<Page<Profile>>("usuarios?limit=100", admin);
  const data = useApi<Page<Movement & { cuenta_correo: string | null }>>(`historial?${new URLSearchParams({ ...filters, page: String(page) })}`);
  return <>
    <Heading title="Historial" description={admin ? "Consulta los movimientos y accesos a credenciales del sistema." : "Consulta los movimientos realizados con tu cuenta."} />
    <form className="filters" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const next: Record<string, string> = {};
      for (const [key, entry] of form) {
        const value = String(entry);
        if (value) next[key] = key === "desde" || key === "hasta" ? mexicoBoundary(value, key === "hasta") : value;
      }
      setFilters(next); setPage(1);
    }}>
      <label>Buscar por correo<input name="q" type="search" maxLength={254} placeholder="Correo de la cuenta" /></label>
      <label>Plataforma<select name="plataforma_id"><option value="">Todas</option>{stock.data?.items.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
      {admin && <label>Usuario<select name="usuario_id"><option value="">Todos</option>{users.data?.items.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>}
      <label>Movimiento<select name="tipo"><option value="">Todos</option>{actions.map((item) => <option key={item} value={item}>{stateLabel(item)}</option>)}</select></label>
      <label>Desde<input name="desde" type="date" /></label><label>Hasta<input name="hasta" type="date" /></label><Button variant="outline">Aplicar filtros</Button>
    </form>
    {data.error ? <Failure error={data.error} retry={() => void data.refetch()} /> : !data.data ? <Pending /> : <>
      {data.data.items.length ? <div className="list">{data.data.items.map((item) => <article className="list-row" key={item.id}>
        <div><strong>{stateLabel(item.tipo_movimiento)} · {item.plataformas.nombre}</strong><p>{item.profiles.nombre} · {date(item.created_at)}</p>
          <p className="break-all">Cuenta: {item.cuenta_correo ?? "Correo no disponible"}</p>
          {item.descripcion && <p className="break-all">{item.descripcion}</p>}</div>
        <div>{(item.estado_anterior || item.estado_nuevo) && item.estado_anterior !== item.estado_nuevo && <>{item.estado_anterior && <span>{stateLabel(item.estado_anterior)} </span>}{item.estado_nuevo && <span>→ {stateLabel(item.estado_nuevo)}</span>}</>}</div>
      </article>)}</div> : <Empty />}
      <Pagination {...data.data} change={setPage} />
    </>}
  </>;
}

export function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const { run, busy } = useAction();
  return <><Heading title="Mi perfil" description="Consulta tus permisos y actualiza tu nombre." />
    <form className="panel form-stack profile-form" onSubmit={async (event) => {
      event.preventDefault(); const form = new FormData(event.currentTarget);
      if (await run("perfil", "PATCH", { nombre: form.get("nombre") })) router.refresh();
    }}>
      <label>Nombre<input name="nombre" defaultValue={profile.nombre} required maxLength={100} /></label>
      <label>Correo electrónico<input readOnly value={profile.email} /></label>
      <p>Rol: {profile.rol === "ADMIN" ? "Administrador" : "Asistente"}</p>
      <Button disabled={busy}>Guardar perfil</Button>
    </form></>;
}
