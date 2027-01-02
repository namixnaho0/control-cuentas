import "server-only";
import { mexicoDay } from "@/lib/utils/format";
import { z } from "zod";
import { readSheet } from "read-excel-file/node";
import { database } from "@/server/supabase/client";
import type { Profile } from "@/types/profile";
import { credentials } from "@/server/crypto/credentials";
import { parseText, previewRows } from "@/features/inventario/import";
import { account, delivery, id, note, paging, password, platform, rankingPeriod, report, user } from "@/lib/validations/schemas";
import { checked, columns, HttpError, limit } from "@/server/repositories/inventory";
import { findPrevious } from "@/server/repositories/revision";
import { canLoad, decisionSchema, loadAccount, outcome, provider, reasons, reviewBatch, reviewSelection, reviewStates, type AssignedLot, type LoadPreview, type ReviewSummary } from "@/features/inventario/revision";

type Table = keyof typeof columns;
const dates: Record<Table, string> = {
  cuentas: "fecha_ingreso", entregas: "fecha_entrega", reportes: "fecha_reporte",
  movimientos: "created_at", plataformas: "orden", profiles: "created_at",
};
const writable = new Set(["plataformas", "cuentas", "entregas", "reportes", "usuarios", "perfil", "importaciones", "revision"]);

export async function operation(request: Request, path: string[], actor: Profile): Promise<unknown> {
  const db = database();
  const url = new URL(request.url);
  const query = () => paging.parse(Object.fromEntries(url.searchParams));
  const body = async () => {
    if (Number(request.headers.get("content-length")) > 3_000_000) throw new HttpError(413, "Archivo demasiado grande.");
    try { return await request.json(); } catch { throw new HttpError(400, "El cuerpo debe ser JSON válido."); }
  };
  const admin = () => { if (actor.rol !== "ADMIN") throw new HttpError(403, "Operación reservada a administradores."); };
  const [resource, key, action, ...rest] = path;
  if (rest.length) throw new HttpError(404, "Ruta no encontrada.");
  const route = `${request.method} ${path.map((part) => z.uuid().safeParse(part).success ? ":id" : part).join("/")}`;
  const rowId = () => id.parse(key);
  const list = async (table: Table) => {
    const p = query();
    const start = (p.page - 1) * p.limit;
    let sql = db.from(table).select(columns[table], { count: "exact" })
      .order(dates[table], { ascending: table === "plataformas" }).order("id").range(start, start + p.limit - 1);
    if (p.plataforma_id && ["cuentas", "entregas", "movimientos"].includes(table)) sql = sql.eq("plataforma_id", p.plataforma_id);
    if (table === "cuentas") sql = sql.is("retirada_en", null);
    if (table === "cuentas" && p.estado) sql = sql.eq("estado", p.estado);
    if (table === "reportes" && p.cuenta_id) sql = sql.eq("cuenta_id", p.cuenta_id);
    if (table === "cuentas" && p.q) sql = sql.ilike("correo_normalizado", `%${p.q.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`);
    if (actor.rol !== "ADMIN") {
      if (table === "plataformas") sql = sql.eq("activa", true);
      if (["entregas", "movimientos", "reportes"].includes(table)) sql = sql.eq("usuario_id", actor.id);
    }
    if (table === "movimientos") {
      if (p.q) sql = sql.ilike("cuenta_correo", `%${p.q.replace(/[\\%_]/g, "\\$&")}%`);
      if (p.tipo) sql = sql.eq("tipo_movimiento", p.tipo);
      if (p.usuario_id) sql = sql.eq("usuario_id", p.usuario_id);
      if (p.desde) sql = sql.gte("created_at", p.desde);
      if (p.hasta) sql = sql.lte("created_at", p.hasta);
    }
    const result = await sql;
    return { items: checked(result), total: result.count ?? 0, page: p.page, limit: p.limit };
  };
  const detail = async (table: "cuentas" | "entregas" | "reportes") => {
    let sql = db.from(table).select(columns[table]).eq("id", rowId());
    if (actor.rol !== "ADMIN" && table !== "cuentas") sql = sql.eq("usuario_id", actor.id);
    return checked(await sql.single());
  };
  const write = async (type: string, data: object) => checked(await db.rpc("escribir_cuentas", {
    p_usuario: actor.id, p_accion: type, p_datos: data,
  }));
  const add = async (data: z.output<typeof reviewBatch>) => {
    admin();
    const cipher = credentials();
    return checked(await db.rpc("cargar_revision_con_panel", {
      p_actor: actor.id, p_plataforma: data.plataforma_id, p_duracion: data.duracion,
      p_cuentas: data.cuentas.map(({ contrasena, ...row }) => ({ ...row, contrasena_cifrada: cipher.encrypt(contrasena) })),
    }));
  };
  const reportAction = async (type: string, target: string, reason?: string, description?: string | null) => {
    if (type !== "REPORTAR") {
      const current = checked(await db.from("reportes").select("ciclo_revision_id,perfil").eq("id", target).single());
      if (current.perfil !== null) return checked(await db.rpc("resolver_perfil_inventario", {
        p_actor: actor.id, p_id: target, p_accion: type, p_descripcion: description ?? null,
      }));
      if (current.ciclo_revision_id) return checked(await db.rpc("resolver_reporte_revision", {
        p_actor: actor.id, p_id: target, p_accion: type, p_descripcion: description ?? null,
      }));
    }
    return checked(await db.rpc("gestionar_reporte", { p_usuario: actor.id, p_accion: type, p_id: target, p_motivo: reason ?? null, p_descripcion: description ?? null }));
  };
  const reveal = async (type: string) => {
    if (type !== "revision" && actor.rol !== "ADMIN" && !actor.puede_revelar) throw new HttpError(403, "No tienes permiso para revelar credenciales.");
    await limit(actor.id, "revelar", 12);
    const result = checked(await (type === "revision" ? db.rpc("revelar_revision", { p_actor: actor.id, p_ciclo: rowId() })
      : type === "entrega" ? db.rpc("leer_entrega", { p_usuario: actor.id, p_id: rowId() })
        : db.rpc("leer_credenciales", { p_usuario: actor.id, p_tipo: type, p_id: rowId() })));
    const cipher = credentials();
    return (result as { correo: string; contrasena_cifrada: string; plataforma: string; perfil?: number | null }[]).map((row) => ({
      correo: row.correo, plataforma: row.plataforma, contrasena: cipher.decrypt(row.contrasena_cifrada), perfil: row.perfil ?? null,
    }));
  };
  if (request.method !== "GET" && writable.has(resource) && !["revelar", "copiar"].includes(action)) {
    await limit(actor.id, `${resource}:${request.method}`, 60);
  }

  switch (route) {
    case "GET dashboard/kpi": return checked(await db.rpc("indicadores"));
    case "GET dashboard/stock": {
      const [stock, platforms] = await Promise.all([
        db.rpc("stock_con_perfiles"),
        db.from("plataformas").select("id,perfiles_por_cuenta").eq("activa", true),
      ]);
      const capacities = new Map(checked(platforms).map((item) => [item.id, item.perfiles_por_cuenta as number]));
      return (checked(stock) as { id: string; disponibles: number; perfiles_disponibles: number }[]).map((item) => ({
        ...item,
        perfiles_sueltos: Math.max(0, item.perfiles_disponibles - item.disponibles * (capacities.get(item.id) ?? 1)),
      }));
    }
    case "GET dashboard/ranking": {
      const period = rankingPeriod.parse(url.searchParams.get("periodo") ?? undefined);
      return checked(await db.rpc("ranking_equipo", { p_periodo: period }));
    }
    case "GET plataformas": return list("plataformas");
    case "POST plataformas": {
      admin();
      return checked(await db.from("plataformas").insert(platform.parse(await body())).select().single());
    }
    case "PATCH plataformas/:id": {
      admin();
      return checked(await db.from("plataformas").update(platform.partial().parse(await body())).eq("id", rowId()).select().single());
    }
    case "GET cuentas": return list("cuentas");
    case "GET inventario": {
      const p = paging.extend({
        plataforma_id: id, proveedor: z.string().max(120).optional(), panel: z.string().max(120).optional(),
        indicador: z.enum(["total","completas","perfiles","vendidos","ventas","reportadas","vencen"]).default("total"),
        vence: z.enum(["pronto","vencida","vigente","sin"]).optional(),
        orden: z.enum(["correo","fecha_ingreso","fecha_vencimiento"]).default("fecha_ingreso"),
        asc: z.enum(["1","0"]).default("0"),
      }).parse(Object.fromEntries(url.searchParams));
      const hoy = mexicoDay();
      const hasta = new Date(Date.parse(hoy) + 7 * 86400000).toISOString().slice(0,10);
      const start = (p.page-1)*p.limit;
      let sql = db.from("inventario_detalle").select("*", { count:"exact" }).eq("plataforma_id",p.plataforma_id)
        .order("completamente_vendida",{ ascending:true }).order(p.orden,{ ascending:p.asc==="1",nullsFirst:false })
        .order("id").range(start,start+p.limit-1);
      if (p.q) sql=sql.ilike("correo_normalizado",`%${p.q.toLowerCase().replace(/[\\%_]/g,"\\$&")}%`);
      if (p.estado) sql=sql.eq("estado",p.estado);
      if (p.proveedor) sql=p.proveedor==="__sin__"?sql.is("proveedor",null):sql.eq("proveedor",p.proveedor);
      if (p.panel) sql=p.panel==="__sin__"?sql.is("panel",null):sql.eq("panel",p.panel);
      if (p.indicador==="completas") sql=sql.eq("completa_disponible",true);
      if (p.indicador==="perfiles") sql=sql.gt("perfiles_libres",0);
      if (p.indicador==="vendidos") sql=sql.gt("perfiles_entregados",0);
      if (p.indicador==="ventas") sql=sql.eq("completa_vendida",true);
      if (p.indicador==="reportadas") sql=sql.or("estado.in.(REPORTADA,EN_REVISION),reportados.neq.{}");
      if (p.vence==="pronto" || p.indicador==="vencen") sql=sql.gte("fecha_vencimiento",hoy).lte("fecha_vencimiento",hasta);
      if (p.vence==="vencida") sql=sql.lt("fecha_vencimiento",hoy);
      if (p.vence==="vigente") sql=sql.gte("fecha_vencimiento",hoy);
      if (p.vence==="sin") sql=sql.is("fecha_vencimiento",null);
      const result=await sql;
      return {items:checked(result),total:result.count??0,page:p.page,limit:p.limit};
    }
    case "GET inventario/metricas": return checked(await db.rpc("metricas_inventario", {p_plataforma:id.parse(url.searchParams.get("plataforma_id"))}));
    case "POST cuentas/:id/vender": {
      const data=z.object({perfil:z.number().int().min(1).max(100).nullable(),idempotency_key:id}).parse(await body());
      return checked(await db.rpc("vender_cuenta_inventario",{p_actor:actor.id,p_cuenta:rowId(),p_perfil:data.perfil,p_clave:data.idempotency_key}));
    }
    case "PATCH cuentas/:id/venta": {
      const data=z.discriminatedUnion("accion",[
        z.object({accion:z.literal("PERFIL_A_COMPLETA"),perfil:z.number().int().min(1).max(100)}),
        z.object({accion:z.literal("QUITAR_PERFIL"),perfil:z.number().int().min(1).max(100)}),
        z.object({accion:z.literal("COMPLETA_A_PERFIL"),perfil:z.number().int().min(1).max(100)}),
        z.object({accion:z.literal("QUITAR_COMPLETA")}),
      ]).parse(await body());
      return checked(await db.rpc("editar_venta_inventario",{
        p_actor:actor.id,p_cuenta:rowId(),p_accion:data.accion,p_perfil:"perfil" in data?data.perfil:null,
      }));
    }
    case "POST cuentas/:id/reportar": {
      const data=report.omit({cuenta_id:true}).extend({perfil:z.number().int().min(1).max(100).nullable()}).parse(await body());
      return checked(await db.rpc("reportar_inventario",{p_actor:actor.id,p_id:rowId(),p_perfil:data.perfil,p_motivo:data.motivo,p_descripcion:data.descripcion??null}));
    }
    case "GET cuentas/:id": return detail("cuentas");
    case "GET cuentas/:id/historial": {
      const p = query();
      const start = (p.page - 1) * p.limit;
      const result = await db.rpc("historial_cuenta", { p_actor: actor.id, p_cuenta: rowId() }, { get: true, count: "exact" })
        .select(columns.movimientos).order("created_at", { ascending: false }).order("id").range(start, start + p.limit - 1);
      return { items: checked(result), total: result.count ?? 0, page: p.page, limit: p.limit };
    }
    case "POST cuentas/vista-previa": {
      admin();
      const input = z.object({ plataforma_id: id, correo: account.shape.correo }).parse(await body());
      const { accounts, pending, historical } = await findPrevious(input.plataforma_id, [input.correo]);
      if (pending.has(input.correo)) throw new HttpError(409, "Esta cuenta ya tiene una revisión pendiente.");
      return { anterior: accounts.get(input.correo) ?? null, renovacion: accounts.has(input.correo) || historical.has(input.correo) };
    }
    case "POST cuentas": {
      const { plataforma_id, duracion, ...item } = loadAccount.extend({ plataforma_id: id, duracion: reviewBatch.shape.duracion }).parse(await body());
      return add({ plataforma_id, duracion, cuentas: [item] });
    }
    case "POST cuentas/masiva": return add(reviewBatch.parse(await body()));
    case "PATCH cuentas/:id": {
      admin();
      const { contrasena, ...item } = loadAccount.pick({ correo: true, contrasena: true, proveedor: true, panel:true }).partial().parse(await body());
      return checked(await db.rpc("editar_cuenta_revision", {
        p_actor: actor.id, p_id: rowId(),
        p_datos: { ...item, ...(contrasena === undefined ? {} : { contrasena_cifrada: credentials().encrypt(contrasena) }) },
      }));
    }
    case "DELETE cuentas/:id": {
      admin();
      const data = z.object({ motivo: z.string().trim().max(500) }).parse(await body());
      if (!data.motivo) throw new HttpError(400, "Indica el motivo de la eliminación.");
      return checked(await db.rpc("retirar_cuenta_inventario", { p_actor: actor.id, p_cuenta: rowId(), p_motivo: data.motivo }));
    }
    case "POST cuentas/archivar": admin(); return write("ARCHIVADO", z.object({ ids: z.array(id).min(1).max(500) }).parse(await body()));
    case "POST cuentas/:id/revelar": return reveal("cuenta");
    case "GET entregas": return list("entregas");
    case "GET entregas/:id": return detail("entregas");
    case "POST entregas": {
      const item = delivery.parse(await body());
      return checked(await db.rpc(item.modalidad === "PERFIL" ? "entregar_perfiles" : "entregar", {
        p_usuario: actor.id, p_plataforma: item.plataforma_id, p_cantidad: item.cantidad,
        p_cliente: item.cliente ?? null, p_clave: item.idempotency_key, p_observaciones: item.observaciones ?? null,
      }));
    }
    case "POST entregas/:id/copiar": return reveal("entrega");
    case "GET reportes": {
      const states = ["ABIERTO", "EN_REVISION", "RESUELTO"] as const;
      const p = paging.extend({ estado_reporte: z.enum(states).optional() }).parse(Object.fromEntries(url.searchParams));
      const start = (p.page - 1) * p.limit;
      let rows = db.from("reportes").select(columns.reportes, { count: "exact" })
        .order("fecha_reporte", { ascending: false }).order("id").range(start, start + p.limit - 1);
      if (p.estado_reporte) rows = rows.eq("estado", p.estado_reporte);
      if (p.cuenta_id) rows = rows.eq("cuenta_id", p.cuenta_id);
      if (actor.rol !== "ADMIN") rows = rows.eq("usuario_id", actor.id);
      const [result, ...counts] = await Promise.all([rows, ...states.map((estado) => {
        let count = db.from("reportes").select("id", { count: "exact", head: true }).eq("estado", estado);
        if (p.cuenta_id) count = count.eq("cuenta_id", p.cuenta_id);
        if (actor.rol !== "ADMIN") count = count.eq("usuario_id", actor.id);
        return count;
      })]);
      return { items: checked(result), total: result.count ?? 0, page: p.page, limit: p.limit,
        conteos: Object.fromEntries(states.map((estado, index) => {
          if (counts[index].error) throw new HttpError(500, "No se pudieron consultar los estados de los reportes.");
          return [estado, counts[index].count ?? 0];
        })) };
    }
    case "GET reportes/:id": {
      const item = await detail("reportes") as unknown as { cuenta_id: string | null; ciclo_revision_id: string | null };
      if (!item.cuenta_id) return { ...item, admite_cambio_correo: Boolean(item.ciclo_revision_id) };
      const cycles = await db.from("ciclos_revision").select("id").eq("cuenta_id", item.cuenta_id)
        .eq("estado", "APROBADA").eq("renovacion", true).limit(1);
      return { ...item, admite_cambio_correo: checked(cycles).length > 0 };
    }
    case "POST reportes": {
      const item = report.parse(await body());
      return reportAction("REPORTAR", item.cuenta_id, item.motivo, item.descripcion);
    }
    case "PATCH reportes/:id": {
      admin();
      const item = z.object({ descripcion: note, en_revision: z.boolean().optional() }).parse(await body());
      if (item.en_revision !== undefined) return checked(await db.rpc("marcar_revision_reporte", {
        p_actor: actor.id, p_reporte: rowId(), p_en_revision: item.en_revision,
      }));
      return reportAction("REVISION", rowId(), undefined, item.descripcion);
    }
    case "POST reportes/:id/reenviar": {
      admin();
      const data = z.object({ resultado: z.enum(["REACTIVADA", "REASIGNADA"]) }).parse(await body());
      return checked(await db.rpc("reenviar_reporte_revision", { p_actor: actor.id, p_reporte: rowId(), p_resultado: data.resultado }));
    }
    case "POST reportes/:id/resolver": admin(); return reportAction("RESOLVER", rowId());
    case "POST reportes/:id/reemplazar": admin(); return reportAction("REEMPLAZAR", rowId());
    case "POST reportes/:id/reemplazar-credenciales": {
      admin();
      const target=checked(await db.from("reportes").select("perfil").eq("id",rowId()).single());
      if(target.perfil!==null) throw new HttpError(409,"Un reporte individual no puede cambiar las credenciales de toda la cuenta.");
      const data = account.pick({ correo: true, contrasena: true }).parse(await body());
      return checked(await db.rpc("reemplazar_datos_reporte", {
        p_actor: actor.id, p_reporte: rowId(), p_correo: data.correo, p_cifrada: credentials().encrypt(data.contrasena),
      }));
    }
    case "POST reportes/:id/copiar": return reveal("reporte");
    case "GET historial": return list("movimientos");
    case "GET revision": {
      const result = await db.rpc("actualizar_plazos_revision");
      if (result.error) throw new HttpError(500, "No se pudieron actualizar los plazos.");
      const [data, brands] = await Promise.all([db.rpc("resumen_revision"), db.from("plataformas").select("id,slug,icono")]);
      const summary = checked(data) as ReviewSummary;
      const styles = new Map(checked(brands).map(({ id, slug, icono }) => [id, { slug, icono }]));
      return { ...summary, platforms: summary.platforms.map((platform) => ({
        ...platform, ...(styles.get(platform.id) ?? { slug: "", icono: "tv" }),
      })) };
    }
    case "GET revision/lotes": {
      const p = paging.extend({ todos: z.literal("1").optional() }).parse(Object.fromEntries(url.searchParams));
      if (p.todos) admin();
      const refreshed = await db.rpc("actualizar_plazos_revision");
      if (refreshed.error) throw new HttpError(500, "No se pudieron actualizar los plazos.");
      const start = (p.page - 1) * p.limit;
      let sql = db.from("lotes_revision")
        .select("id,revisor_id,cantidad,asignado_at,cerrado_at,revisor:profiles!lotes_revision_revisor_id_fkey(nombre),plataforma:plataformas(id,nombre,slug,color,icono),pendientes:ciclos_revision(count),procesadas:ciclos_revision(count)", { count: "exact" })
        .eq("pendientes.estado", "PENDIENTE").in("procesadas.estado", ["APROBADA", "REPORTADA"]).order("cerrado_at", { ascending: false, nullsFirst: true })
        .order("asignado_at", { ascending: false }).order("id").range(start, start + p.limit - 1);
      if (!p.todos) sql = sql.eq("revisor_id", actor.id);
      if (p.plataforma_id) sql = sql.eq("plataforma_id", p.plataforma_id);
      if (url.searchParams.get("abiertos") === "1") sql = sql.is("cerrado_at", null);
      const counts = reviewStates.map((estado) => {
        let count = db.from("ciclos_revision").select("id,lotes_revision!inner(revisor_id)", { count: "exact", head: true }).eq("estado", estado);
        if (!p.todos) count = count.eq("lotes_revision.revisor_id", actor.id);
        if (p.plataforma_id) count = count.eq("plataforma_id", p.plataforma_id);
        return count;
      });
      const lotCount = (open: boolean) => {
        let count = db.from("lotes_revision").select("id", { count: "exact", head: true });
        if (open) count = count.is("cerrado_at", null);
        if (!p.todos) count = count.eq("revisor_id", actor.id);
        if (p.plataforma_id) count = count.eq("plataforma_id", p.plataforma_id);
        return count;
      };
      const [result, openCount, totalCount, ...states] = await Promise.all([sql, lotCount(true), lotCount(false), ...counts]);
      if ([openCount, totalCount, ...states].some((entry) => entry.error)) throw new HttpError(500, "No se pudieron consultar los indicadores de revisión.");
      const rows = checked(result) as unknown as (Omit<AssignedLot, "pendientes" | "procesadas"> & { pendientes: { count: number }[]; procesadas: { count: number }[] })[];
      return { items: rows.map((row) => ({ ...row, pendientes: row.pendientes[0]?.count ?? 0, procesadas: row.procesadas[0]?.count ?? 0 })),
        total: result.count ?? 0, lotes: totalCount.count ?? 0, page: p.page, limit: p.limit,
        abiertos: openCount.count ?? 0, resultados: Object.fromEntries(reviewStates.map((state, index) => [state, states[index].count ?? 0])) };
    }
    case "GET revision/cuentas": {
      const p = paging.extend({ lote_id: id.optional(), resultado_revision: z.enum(reviewStates).optional(),
        resultados: z.enum(["APROBADA", "REPORTADA"]).optional(), todos: z.literal("1").optional(),
        credenciales: z.literal("1").optional(),
      }).parse(Object.fromEntries(url.searchParams));
      if (p.credenciales && p.limit > 10) throw new HttpError(400, "La página admite hasta diez credenciales.");
      const withPasswords = async <T extends { id: string; estado: string }>(items: T[], lot?: string) => {
        const finalized = items.filter((item) => item.estado !== "PENDIENTE").map((item) => item.id);
        const pending = items.filter((item) => item.estado === "PENDIENTE").map((item) => item.id);
        const [results, active] = await Promise.all([
          finalized.length ? db.rpc("revelar_resultados_revision", { p_actor: actor.id, p_ciclos: finalized }).then(checked) : [],
          lot && pending.length ? db.rpc("revelar_pagina_revision", { p_actor: actor.id, p_lote: lot, p_ciclos: pending }).then(checked) : [],
        ]);
        const secrets = [...results, ...active] as { id: string; contrasena_cifrada: string }[];
        const passwords = new Map(secrets.map((row) => [row.id, credentials().decrypt(row.contrasena_cifrada)]));
        return items.map((item) => ({ ...item, contrasena: passwords.get(item.id) }));
      };
      if (p.todos) admin();
      if (p.resultados) {
        const start = (p.page - 1) * p.limit;
        let results = db.from("ciclos_revision")
          .select("id,correo,panel,estado,cargado_at,fecha_vencimiento,plataformas(nombre,slug,icono),lotes_revision!inner(id,revisor_id)", { count: "exact" })
          .eq("estado", p.resultados).order("cargado_at", { ascending: false }).order("id").range(start, start + p.limit - 1);
        if (!p.todos) results = results.eq("lotes_revision.revisor_id", actor.id);
        if (p.plataforma_id) results = results.eq("plataforma_id", p.plataforma_id);
        if (p.q) results = results.ilike("correo", `%${p.q.replace(/[\\%_]/g, "\\$&")}%`);
        const result = await results;
        const items = checked(result);
        return { items: p.credenciales ? await withPasswords(items) : items, total: result.count ?? 0, page: p.page, limit: p.limit };
      }
      if (p.lote_id && actor.rol !== "ADMIN") {
        checked(await db.from("lotes_revision").select("id").eq("id", p.lote_id).eq("revisor_id", actor.id).single());
      }
      const start = (p.page - 1) * p.limit;
      let sql = db.from("ciclos_revision").select("id,correo,plataforma_id,proveedor,panel,cargado_at,fecha_vencimiento,estado,atrasada,renovacion,lote_id", { count: "exact" })
        .order("cargado_at").order("id").range(start, start + p.limit - 1);
      if (p.plataforma_id) sql = sql.eq("plataforma_id", p.plataforma_id);
      sql = p.lote_id ? sql.eq("lote_id", p.lote_id) : sql.eq("estado", "PENDIENTE").is("lote_id", null);
      if (p.resultado_revision) sql = sql.eq("estado", p.resultado_revision);
      if (p.q) sql = sql.ilike("correo", `%${p.q.replace(/[\\%_]/g, "\\$&")}%`);
      const result = await sql;
      const items = checked(result);
      return { items: p.credenciales && p.lote_id ? await withPasswords(items, p.lote_id) : items,
        total: result.count ?? 0, page: p.page, limit: p.limit };
    }
    case "POST revision/asignar": {
      const data = z.object({ plataforma_id: id, revisor_id: id.optional(), cantidad: z.number().int().min(1).max(500) }).parse(await body());
      if (data.revisor_id && data.revisor_id !== actor.id) admin();
      return checked(await db.rpc("asignar_revision", { p_actor: actor.id, p_plataforma: data.plataforma_id, p_revisor: data.revisor_id ?? actor.id, p_cantidad: data.cantidad }));
    }
    case "POST revision/:id/liberar": {
      admin();
      return checked(await db.rpc("liberar_revision", { p_actor: actor.id, p_lote: rowId() }));
    }
    case "POST revision/:id/resultado": {
      const data = outcome.parse(await body());
      return checked(await db.rpc("finalizar_revision", {
        p_actor: actor.id, p_ciclo: rowId(), p_lote: data.lote_id, p_resultado: data.resultado,
        p_motivo: data.resultado === "REPORTADA" ? data.motivo : null,
        p_detalle: data.resultado === "REPORTADA" ? data.detalle ?? null : null,
      }));
    }
    case "PATCH revision/:id/resultado": {
      const data = z.object({
        anterior: z.enum(["APROBADA", "REPORTADA"]), resultado: z.enum(reviewStates),
        motivo: z.enum(reasons).optional(), detalle: note, contrasena: password.optional(),
      }).parse(await body());
      return checked(await db.rpc("editar_resultado_revision", {
        p_actor: actor.id, p_ciclo: rowId(), p_anterior: data.anterior, p_resultado: data.resultado,
        p_motivo: data.motivo ?? null, p_detalle: data.detalle ?? null,
        p_cifrada: data.contrasena ? credentials().encrypt(data.contrasena) : null,
      }));
    }
    case "PATCH revision/:id/contrasena": {
      const data = z.object({ contrasena: password, resultado: z.literal(true).optional() }).parse(await body());
      return checked(await db.rpc(data.resultado ? "registrar_contrasena_resultado_revision" : "editar_contrasena_revision", {
        p_actor: actor.id, p_ciclo: rowId(), p_cifrada: credentials().encrypt(data.contrasena),
      }));
    }
    case "POST revision/:id/resultados": {
      const data = reviewSelection.parse(await body());
      if (rowId() !== data.lote_id) throw new HttpError(400, "Selecciona las cuentas de este lote.");
      return checked(await db.rpc("finalizar_seleccion_revision", {
        p_actor: actor.id, p_lote: data.lote_id, p_ciclos: data.cuentas, p_resultado: data.resultado,
        p_motivo: data.resultado === "REPORTADA" ? data.motivo : null,
        p_detalle: data.resultado === "REPORTADA" ? data.detalle ?? null : null,
      }));
    }
    case "POST revision/:id/revelar": return reveal("revision");
    case "GET vencimientos": {
      admin();
      const p = paging.extend({ inicio: z.iso.date().optional(), fin: z.iso.date().optional(), proveedor: z.string().max(120).optional(), sin_proveedor: z.enum(["1"]).optional() }).parse(Object.fromEntries(url.searchParams));
      const start = (p.page - 1) * p.limit;
      let sql = db.from("vencimientos_revision").select("*", { count: "exact" })
        .order("fecha_vencimiento").order("id").range(start, start + p.limit - 1);
      if (p.plataforma_id) sql = sql.eq("plataforma_id", p.plataforma_id);
      if (p.inicio) sql = sql.gte("fecha_vencimiento", p.inicio);
      if (p.fin) sql = sql.lte("fecha_vencimiento", p.fin);
      if (p.sin_proveedor) sql = sql.is("proveedor", null);
      else if (p.proveedor) sql = sql.ilike("proveedor", `%${p.proveedor.replace(/[\\%_]/g, "\\$&")}%`);
      const result = await sql;
      return { items: checked(result), total: result.count ?? 0, page: p.page, limit: p.limit };
    }
    case "GET proveedores": {
      admin();
      return checked(await db.rpc("proveedores_revision"));
    }
    case "GET usuarios": admin(); return list("profiles");
    case "POST usuarios": {
      admin();
      const { email, ...profile } = user.parse(await body());
      const { data, error } = await db.auth.admin.inviteUserByEmail(email);
      if (error || !data.user) throw new HttpError(409, "No se pudo enviar la invitación.");
      const saved = await db.from("profiles").insert({ ...profile, email, id: data.user.id }).select(columns.profiles).single();
      if (saved.error) await db.auth.admin.deleteUser(data.user.id);
      return checked(saved);
    }
    case "PATCH usuarios/:id": {
      admin();
      return checked(await db.rpc("actualizar_usuario", {
        p_actor: actor.id, p_id: rowId(), p_datos: user.omit({ email: true }).partial().parse(await body()),
      }));
    }
    case "PATCH perfil": {
      const item = z.object({ nombre: user.shape.nombre }).parse(await body());
      return checked(await db.from("profiles").update(item).eq("id", actor.id).select(columns.profiles).single());
    }
    case "POST cuentas/masiva/vista-previa":
    case "POST importaciones": {
      const filesAllowed = resource === "importaciones";
      admin();
      if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) throw new HttpError(400, "Carga un archivo o pega un listado.");
      if (Number(request.headers.get("content-length")) > 2_100_000) throw new HttpError(413, "El máximo es 2 MB.");
      const form = await request.formData();
      const plataforma = id.parse(form.get("plataforma_id"));
      const file = form.get("archivo");
      let rows: unknown[][];
      try {
        if (file instanceof File && file.size) {
          if (!filesAllowed || file.size > 2_000_000) throw new Error();
          if (/\.xlsx$/i.test(file.name)) rows = await readSheet(Buffer.from(await file.arrayBuffer()), { trim: false, parseNumber: (value) => value });
          else if (/\.csv$/i.test(file.name)) rows = parseText(await file.text(), true);
          else throw new Error();
        } else rows = parseText(String(form.get("texto") ?? ""));
      } catch { throw new HttpError(400, "Usa un CSV o XLSX válido de hasta 2 MB."); }
      if (!rows.length || rows.length > 501) throw new HttpError(400, "Incluye entre 1 y 500 filas por carga.");
      const emails = rows.flatMap((row) => {
        const valid = account.shape.correo.safeParse(String(row[0] ?? ""));
        return valid.success ? [valid.data] : [];
      });
      const { accounts, pending, historical } = await findPrevious(plataforma, [...new Set(emails)]);
      const preview: LoadPreview[] = previewRows(rows).map((row) => {
        const anterior = accounts.get(row.correo) ?? null;
        return { ...row, anterior, estado: row.estado !== "Válida" ? row.estado
          : pending.has(row.correo) ? "En revisión" : anterior || historical.has(row.correo) ? "Renovación" : "Válida" };
      });
      if (!preview.length || preview.length > 500) throw new HttpError(400, "Incluye entre 1 y 500 filas por carga.");
      if (!filesAllowed || form.get("confirmar") !== "true") return preview;
      let decisions: unknown;
      try { decisions = JSON.parse(String(form.get("decisiones") ?? "{}")); }
      catch { throw new HttpError(400, "Las decisiones de renovación no son válidas."); }
      const confirmation = z.record(z.string(), z.object({ anterior_id: id.nullable(), decision: decisionSchema.optional() })).parse(decisions);
      const valid = preview.filter(canLoad).map((row) => ({
        correo: row.correo, contrasena: rows[row.index - 1][1], proveedor: provider.parse(form.get("proveedor") ?? undefined),panel:provider.parse(form.get("panel")??undefined),
        ...confirmation[row.correo],
      }));
      if (valid.length !== Object.keys(confirmation).length || valid.some((row) => !confirmation[row.correo])) {
        throw new HttpError(409, "Cambió la disponibilidad. Vuelve a generar la vista previa.");
      }
      return add(reviewBatch.parse({ plataforma_id: plataforma, duracion: form.get("duracion") ?? 1, cuentas: valid }));
    }
    case "GET exportaciones": {
      admin();
      await limit(actor.id, "exportar", 12);
      const result = await list("cuentas");
      const row = (cells: unknown[]) => cells.map((cell) => {
        const string = String(cell ?? "");
        return `"${(/^[\s]*[=+\-@\t\r\n]/.test(string) ? "'" : "") + string.replaceAll('"', '""')}"`;
      }).join(",");
      const csv = ["Correo,Estado,Proveedor,Fecha de ingreso,Fecha de vencimiento", ...result.items.map((item) => {
        const c = item as unknown as Record<string, string>;
        return row([c.correo, c.estado, c.proveedor, c.fecha_ingreso, c.fecha_vencimiento]);
      })].join("\r\n");
      return new Response("\ufeff" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="inventario.csv"', "Cache-Control": "no-store" } });
    }
    default: throw new HttpError(404, "Ruta no encontrada.");
  }
}
