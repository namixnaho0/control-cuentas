import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const admin = randomUUID();
const operator = randomUUID();
let platform: string;
const insert = (actor: string, emails: string[]) => db.query(
  "select public.escribir_cuentas($1,'ALTA',$2)",
  [actor, { plataforma_id: platform, cuentas: emails.map((correo) => ({ correo, contrasena_cifrada: "fixture-encrypted" })) }],
);
const deliver = (quantity: number, key = randomUUID()) => db.query<{ id: string }>(
  "select id from public.entregar($1,$2,$3,null,$4,null)", [admin, platform, quantity, key],
);
const counter = async () => (await db.query<{ disponibles: number; vendidas: number }>(
  "select disponibles::integer,vendidas::integer from public.stock() where id=$1", [platform],
)).rows[0];

beforeAll(async () => {
  await db.exec(`create schema auth; create table auth.users(id uuid primary key);
    create role anon; create role authenticated; create role service_role bypassrls;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    create publication supabase_realtime;`);
  await db.exec(readFileSync("supabase/migrations/202612260001_core.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202612280001_revision.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202612280002_perfiles_entregas.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202612280003_lotes_e_identidad.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202701020005_editar_resultado_revision.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202701020006_credenciales_mis_tareas.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202701020007_credenciales_resultados_revision.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202701020008_credenciales_resultados_anteriores.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  for (const [id, role] of [[admin, "ADMIN"], [operator, "OPERADOR"]]) {
    await db.query("insert into auth.users values($1)", [id]);
    await db.query("insert into public.profiles(id,nombre,email,rol) values($1,$2,$3,$2::text::public.rol)", [id, role, `${role}@example.com`]);
  }
  platform = (await db.query<{ id: string }>("select id from public.plataformas where slug='netflix'")).rows[0].id;
});
afterAll(async () => { await db.close(); });

async function checkReviewCorrections() {
  const { id: target } = (await db.query<{ id: string }>("select id from public.plataformas where slug='iptv'")).rows[0];
  const { ids: [cycle] } = (await db.query<{ ids: string[] }>("select public.cargar_revision($1,$2,1,$3) ids", [
    admin, target, [{ correo: "corregir@example.com", contrasena_cifrada: "sealed" }],
  ])).rows[0];
  const { id: lot } = (await db.query<{ id: string }>("select public.asignar_revision($1,$2,$3,1) id", [admin, target, operator])).rows[0];
  const finish = "select public.finalizar_revision($1,$2,$3,$4,$5,null)";
  await db.query(finish, [operator, cycle, lot, "APROBADA", null]);
  const edit = "select public.editar_resultado_revision($1,$2,$3,$4,$5,null,$6)";
  const revealResult = "select * from public.revelar_resultados_revision($1,$2)";
  expect((await db.query(revealResult, [operator, [cycle]])).rows).toEqual([{ id: cycle, contrasena_cifrada: "sealed" }]);
  expect((await db.query(revealResult, [admin, [cycle]])).rows).toEqual([]);
  await expect(db.query(edit, [admin, cycle, "APROBADA", "PENDIENTE", null, null])).rejects.toThrow(/no está asignada/);
  await db.query(edit, [operator, cycle, "APROBADA", "REPORTADA", "NO ASIGNADA", null]);
  expect((await db.query(revealResult, [operator, [cycle]])).rows).toEqual([{ id: cycle, contrasena_cifrada: "sealed" }]);
  await db.query("update public.ciclos_revision set contrasena_resultado_cifrada=null where id=$1", [cycle]);
  const register = "select public.registrar_contrasena_resultado_revision($1,$2,$3)";
  await expect(db.query(register, [admin, cycle, "ajena"])).rejects.toThrow(/no está asignado/);
  await db.query(register, [operator, cycle, "recuperada"]);
  await expect(db.query(register, [operator, cycle, "sobrescribir"])).rejects.toThrow(/ya tiene contraseña/);
  expect((await db.query(revealResult, [operator, [cycle]])).rows).toEqual([{ id: cycle, contrasena_cifrada: "recuperada" }]);
  expect((await db.query("select estado from public.cuentas where correo='corregir@example.com'")).rows).toEqual([{ estado: "ARCHIVADA" }]);
  await expect(db.query(edit, [operator, cycle, "REPORTADA", "PENDIENTE", null, null])).rejects.toThrow(/contraseña/);
  await db.query(edit, [operator, cycle, "REPORTADA", "PENDIENTE", null, "sealed-new"]);
  await db.query(finish, [operator, cycle, lot, "REPORTADA", "NO ASIGNADA"]);
  await db.query(edit, [operator, cycle, "REPORTADA", "APROBADA", null, "sealed-good"]);
  expect((await db.query(revealResult, [operator, [cycle]])).rows).toEqual([{ id: cycle, contrasena_cifrada: "sealed-good" }]);
  expect((await db.query("select estado,contrasena_cifrada from public.cuentas where correo='corregir@example.com'")).rows)
    .toEqual([{ estado: "DISPONIBLE", contrasena_cifrada: "sealed-good" }]);
  expect((await db.query("select estado from public.reportes where ciclo_revision_id=$1", [cycle])).rows)
    .toEqual([{ estado: "RESUELTO" }, { estado: "RESUELTO" }]);
}

it("aplica RLS y restringe funciones y revelación al rol autorizado", async () => {
  await db.exec("set role authenticated");
  try {
    await expect(db.query("select contrasena_cifrada from public.cuentas")).rejects.toThrow(/permission denied/i);
    await expect(db.query("select public.stock()")).rejects.toThrow(/permission denied/i);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [operator]);
    expect((await db.query<{ id: string }>("select id from public.profiles")).rows).toEqual([{ id: operator }]);
  } finally { await db.exec("reset role"); }
  await expect(db.query("select public.leer_credenciales($1,'cuenta',$2)", [operator, randomUUID()])).rejects.toThrow(/no autorizada/);
});

it("registra altas individuales y masivas, protege duplicados y revierte altas parciales", async () => {
  await insert(operator, ["primera@example.com"]);
  await insert(operator, ["segunda@example.com", "tercera@example.com"]);
  await expect(insert(operator, [" PRIMERA@EXAMPLE.COM ", "no-guardar@example.com"])).rejects.toThrow(/duplicate key/);
  expect(await counter()).toEqual({ disponibles: 3, vendidas: 0 });
});

it("aplica FIFO, idempotencia, stock insuficiente, auditoría y KPI", async () => {
  await expect(deliver(4)).rejects.toThrow(/Stock insuficiente/);
  const key = randomUUID();
  const first = (await deliver(1, key)).rows[0];
  expect((await deliver(1, key)).rows[0]).toEqual(first);
  await expect(deliver(2, key)).rejects.toThrow(/otros datos/);
  const result = await db.query<{ correo: string; contrasena_cifrada: string }>("select * from public.leer_credenciales($1,'entrega',$2)", [admin, first.id]);
  expect(result.rows[0]).toMatchObject({ correo: "primera@example.com", contrasena_cifrada: "fixture-encrypted" });
  expect(await counter()).toEqual({ disponibles: 2, vendidas: 1 });
  const stats = (await db.query<{ stats: object }>("select public.indicadores() stats")).rows[0].stats;
  expect(stats).toMatchObject({ total: 3, disponibles: 2, vendidas: 1, bajo: 1, agotado: 9 });
  expect((await db.query("select * from public.movimientos where tipo_movimiento='REVELACION'")).rows).toHaveLength(1);
});

it("reemplaza de forma atómica dentro de la plataforma y completa una entrega masiva", async () => {
  const original = (await db.query<{ id: string }>("select id from public.cuentas where estado='VENDIDA'")).rows[0].id;
  const report = (await db.query<{ id: string }>("select id from public.gestionar_reporte($1,'REPORTAR',$2,'Sin acceso',null)", [operator, original])).rows[0].id;
  await expect(db.query("select public.gestionar_reporte($1,'REEMPLAZAR',$2,null,null)", [operator, report])).rejects.toThrow(/no autorizada/);
  const replacement = await db.query<{ cuenta_reemplazo_id: string }>("select cuenta_reemplazo_id from public.gestionar_reporte($1,'REEMPLAZAR',$2,null,null)", [admin, report]);
  expect(replacement.rows[0].cuenta_reemplazo_id).not.toBe(original);
  expect((await db.query("select * from public.movimientos where referencia_id=$1 and tipo_movimiento='REEMPLAZAR'", [report])).rows).toHaveLength(2);
  await insert(admin, ["cuarta@example.com"]);
  await deliver(2);
  expect(await counter()).toEqual({ disponibles: 0, vendidas: 3 });
});

it("revisa una por una, notifica una vez por plazo y libera solo lo pendiente", async () => {
  const reviewPlatform = (await db.query<{ id: string }>("select id from public.plataformas where slug='disney-plus'")).rows[0].id;
  const emails = ["approved@example.com", "rejected@example.com", "unresolved@example.com"];
  const input = emails.map((correo) => ({ correo, contrasena_cifrada: "sealed", proveedor: "Proveedor A" }));
  const load = "select public.cargar_revision($1,$2,3,$3) as ids";
  await expect(db.query(load, [operator, reviewPlatform, input])).rejects.toThrow(/no autorizada/);
  const { ids } = (await db.query<{ ids: string[] }>(load, [admin, reviewPlatform, input])).rows[0];
  expect((await db.query("select id from public.cuentas where plataforma_id=$1", [reviewPlatform])).rows).toHaveLength(0);
  const { id: lot } = (await db.query<{ id: string }>("select public.asignar_revision($1,$2,$3,3) id", [admin, reviewPlatform, operator])).rows[0];
  await expect(db.query("select public.asignar_revision($1,$2,$1,1)", [admin, reviewPlatform])).rejects.toThrow(/suficientes/);
  await expect(db.query("select * from public.revelar_revision($1,$2)", [admin, ids[0]])).rejects.toThrow(/asignada/);
  expect((await db.query("select * from public.revelar_revision($1,$2)", [operator, ids[0]])).rows).toHaveLength(1);
  const finish = "select public.finalizar_revision($1,$2,$3,$4,$5,$6)";
  await db.query(finish, [operator, ids[0], lot, "APROBADA", null, null]);
  await expect(db.query(finish, [operator, ids[1], lot, "REPORTADA", "OTRO", null])).rejects.toThrow(/motivo/);
  await db.query(finish, [operator, ids[1], lot, "REPORTADA", "OTRO", "No funciona"]);
  await db.query("update public.lotes_revision set asignado_at=now()-interval '25 hours' where id=$1", [lot]);
  await db.exec("select public.actualizar_plazos_revision(); select public.actualizar_plazos_revision();");
  expect((await db.query("select tipo,destinatario from public.avisos_revision where lote_id=$1", [lot])).rows).toEqual([{ tipo: 24, destinatario: "OPERADOR@example.com" }]);
  await db.query("update public.lotes_revision set asignado_at=now()-interval '49 hours' where id=$1", [lot]);
  await expect(db.query(finish, [operator, ids[2], lot, "APROBADA", null, null])).rejects.toThrow(/terminó/);
  await db.exec("select public.actualizar_plazos_revision(); select public.actualizar_plazos_revision();");
  expect((await db.query("select destinatario from public.avisos_revision where lote_id=$1 and tipo=48 order by destinatario", [lot])).rows).toEqual([
    { destinatario: "ADMIN@example.com" }, { destinatario: "OPERADOR@example.com" },
  ]);
  expect((await db.query("select estado,lote_id,atrasada from public.ciclos_revision where id=$1", [ids[2]])).rows[0]).toEqual({
    estado: "PENDIENTE", lote_id: null, atrasada: true,
  });
  expect((await db.query("select motivo from public.reportes where ciclo_revision_id=$1", [ids[1]])).rows).toEqual([{ motivo: "OTRO" }]);
  expect((await db.query("select proveedor from public.cuentas where plataforma_id=$1 and estado='DISPONIBLE'", [reviewPlatform])).rows).toEqual([{ proveedor: "Proveedor A" }]);
  const retried = (await db.query<{ ids: string[] }>(load, [admin, reviewPlatform, [input[1]]])).rows[0].ids[0];
  expect((await db.query("select renovacion from public.ciclos_revision where id=$1", [retried])).rows).toEqual([{ renovacion: true }]);
  const next = (await db.query<{ id: string }>("select public.asignar_revision($1,$2,$1,2) id", [operator, reviewPlatform])).rows[0].id;
  await expect(db.query("select public.liberar_revision($1,$2)", [operator, next])).rejects.toThrow(/no autorizada/);
  await db.query("select public.liberar_revision($1,$2)", [admin, next]);
  expect((await db.query("select id from public.ciclos_revision where lote_id=$1 and estado='PENDIENTE'", [next])).rows).toHaveLength(0);
});

it("requiere decisión de renovación, preserva una venta y retira stock cuando se solicita", async () => {
  const reviewPlatform = (await db.query<{ id: string }>("select id from public.plataformas where slug='prime-video'")).rows[0].id;
  const load = async (correo: string, anterior_id: string | null, decision?: string) => (await db.query<{ ids: string[] }>(
    "select public.cargar_revision($1,$2,1,$3) ids", [admin, reviewPlatform, [{ correo, anterior_id, decision, contrasena_cifrada: "sealed" }]],
  )).rows[0].ids[0];
  const approve = async (cycle: string) => {
    const lot = (await db.query<{ id: string }>("select public.asignar_revision($1,$2,$1,1) id", [admin, reviewPlatform])).rows[0].id;
    await db.query("select public.finalizar_revision($1,$2,$3,'APROBADA',null,null)", [admin, cycle, lot]);
  };
  const accountStatus = async (email: string) => (await db.query<{ id: string; estado: string }>("select id,estado from public.cuentas where correo=$1", [email])).rows[0];
  const maintain = "maintain@example.com";
  await approve(await load(maintain, null));
  const before = await accountStatus(maintain);
  await expect(load(maintain, before.id)).rejects.toThrow(/stock anterior/);
  const renewal = await load(maintain, before.id, "MANTENER");
  expect((await accountStatus(maintain)).estado).toBe("DISPONIBLE");
  await db.query("select public.entregar($1,$2,1,null,$3,null)", [admin, reviewPlatform, randomUUID()]);
  await approve(renewal);
  expect(await accountStatus(maintain)).toEqual({ id: before.id, estado: "VENDIDA" });
  const withdraw = "withdraw@example.com";
  await approve(await load(withdraw, null));
  const original = await accountStatus(withdraw);
  const replacement = await load(withdraw, original.id, "RETIRAR");
  expect((await accountStatus(withdraw)).estado).toBe("ARCHIVADA");
  await approve(replacement);
  expect(await accountStatus(withdraw)).toEqual({ id: original.id, estado: "DISPONIBLE" });
  expect((await db.query("select fecha_vencimiento=(cargado_at at time zone 'America/Mexico_City')::date+30 ok from public.ciclos_revision where id=$1", [replacement])).rows).toEqual([{ ok: true }]);
});

it("entrega perfiles consecutivos, conserva las credenciales compartidas y cuenta cada lote una vez en el ranking", async () => {
  const salePlatform = (await db.query<{ id: string }>("select id from public.plataformas where slug='hbo-max'")).rows[0].id;
  await db.query("update public.plataformas set perfiles_por_cuenta=3 where id=$1", [salePlatform]);
  const { ids } = (await db.query<{ ids: string[] }>("select public.cargar_revision($1,$2,1,$3) ids", [
    admin, salePlatform, [{ correo: "shared@example.com", contrasena_cifrada: "sealed" }],
  ])).rows[0];
  const { id: lot } = (await db.query<{ id: string }>("select public.asignar_revision($1,$2,$3,1) id", [admin, salePlatform, operator])).rows[0];
  await db.query("select public.finalizar_revision($1,$2,$3,'APROBADA',null,null)", [operator, ids[0], lot]);
  const stock = async () => (await db.query("select disponibles::int,perfiles_disponibles::int,vendidas::int from public.stock_con_perfiles() where id=$1", [salePlatform])).rows[0];
  expect(await stock()).toEqual({ disponibles: 1, perfiles_disponibles: 3, vendidas: 0 });
  const key = randomUUID();
  const submit = (quantity: number, client: string | null, requestKey = randomUUID()) =>
    db.query<{ id: string; cliente: string | null }>("select id,cliente from public.entregar_perfiles($1,$2,$3,$4,$5,null)", [operator, salePlatform, quantity, client, requestKey]);
  const first = (await submit(1, "Se ignora en perfiles individuales", key)).rows[0];
  expect(first.cliente).toBeNull();
  expect((await submit(1, null, key)).rows[0]).toEqual(first);
  expect(await stock()).toEqual({ disponibles: 0, perfiles_disponibles: 2, vendidas: 0 });
  await expect(db.query("select public.entregar($1,$2,1,null,$3,null)", [admin, salePlatform, randomUUID()])).rejects.toThrow(/Stock insuficiente/);
  await expect(db.query("select public.entregar($1,$2,1,null,$3,null)", [operator, salePlatform, key])).rejects.toThrow(/otros datos/);
  await db.query("update public.plataformas set perfiles_por_cuenta=5 where id=$1", [salePlatform]);
  await expect(submit(3, null)).rejects.toThrow(/Stock insuficiente/);
  const next = (await submit(2, "Lote")).rows[0];
  expect(next.cliente).toBe("Lote");
  expect(await stock()).toEqual({ disponibles: 0, perfiles_disponibles: 0, vendidas: 1 });
  const firstSecret = (await db.query("select perfil,correo,contrasena_cifrada from public.leer_entrega($1,$2)", [admin, first.id])).rows;
  const lotSecrets = (await db.query("select perfil,correo,contrasena_cifrada from public.leer_entrega($1,$2)", [admin, next.id])).rows;
  expect(firstSecret).toEqual([{ perfil: 1, correo: "shared@example.com", contrasena_cifrada: "sealed" }]);
  expect(lotSecrets).toEqual([2, 3].map((perfil) => ({ perfil, correo: "shared@example.com", contrasena_cifrada: "sealed" })));
  await expect(db.query("select * from public.leer_entrega($1,$2)", [operator, next.id])).rejects.toThrow(/no autorizada/);
  const { ranking } = (await db.query<{ ranking: { entregas: { id: string }[]; revisiones: { id: string }[] } }>(
    "select public.ranking_equipo('hoy') ranking",
  )).rows[0];
  expect(ranking.entregas.find((row) => row.id === operator)).toMatchObject({ total: 2, completas: 0, perfiles: 3 });
  expect(ranking.revisiones.find((row) => row.id === operator)).toMatchObject({ total: 3, aprobadas: 2, reportadas: 1 });
});

it("aplica resultados solo a las cuentas seleccionadas y revierte la selección completa si hay una ajena", async () => {
  const reviewPlatform = (await db.query<{ id: string }>("select id from public.plataformas where slug='paramount-plus'")).rows[0].id;
  const { ids } = (await db.query<{ ids: string[] }>("select public.cargar_revision($1,$2,1,$3) ids", [
    admin, reviewPlatform, ["batch1@example.com", "batch2@example.com"].map((correo) => ({ correo, contrasena_cifrada: "sealed" })),
  ])).rows[0];
  const { id: lot } = (await db.query<{ id: string }>("select public.asignar_revision($1,$2,$3,2) id", [admin, reviewPlatform, operator])).rows[0];
  const approve = "select public.finalizar_seleccion_revision($1,$2,$3,'APROBADA',null,null)";
  await expect(db.query(approve, [operator, lot, [ids[0], randomUUID()]])).rejects.toThrow(/no está pendiente/);
  expect((await db.query("select estado from public.ciclos_revision where id=$1", [ids[0]])).rows[0]).toEqual({ estado: "PENDIENTE" });
  await db.query(approve, [operator, lot, [ids[1]]]);
  expect((await db.query("select correo from public.cuentas where plataforma_id=$1", [reviewPlatform])).rows).toEqual([{ correo: "batch2@example.com" }]);
  expect((await db.query("select estado from public.ciclos_revision where id=$1", [ids[0]])).rows[0]).toEqual({ estado: "PENDIENTE" });
});

it("conserva la identidad y los perfiles entregados al sustituir dos veces el correo de una renovación", async () => {
  const reviewPlatform = (await db.query<{ id: string }>("select id from public.plataformas where slug='crunchyroll'")).rows[0].id;
  await db.query("update public.plataformas set perfiles_por_cuenta=3 where id=$1", [reviewPlatform]);
  await db.query("select public.escribir_cuentas($1,'ALTA',$2)", [admin, {
    plataforma_id: reviewPlatform, cuentas: [{ correo: "original@example.com", contrasena_cifrada: "first" }],
  }]);
  const { id: identity } = (await db.query<{ id: string }>("select id from public.cuentas where plataforma_id=$1", [reviewPlatform])).rows[0];
  const { id: delivery } = (await db.query<{ id: string }>("select id from public.entregar_perfiles($1,$2,1,null,$3,null)", [admin, reviewPlatform, randomUUID()])).rows[0];
  for (const [previous, next] of [["original@example.com", "segunda@example.com"], ["segunda@example.com", "vigente@example.com"]]) {
    const { ids } = (await db.query<{ ids: string[] }>("select public.cargar_revision($1,$2,1,$3) ids", [admin, reviewPlatform, [{
      correo: previous, anterior_id: identity, decision: "MANTENER", contrasena_cifrada: "failed",
    }]])).rows[0];
    const { id: lot } = (await db.query<{ id: string }>("select public.asignar_revision($1,$2,$3,1) id", [admin, reviewPlatform, operator])).rows[0];
    await db.query("select public.finalizar_seleccion_revision($1,$2,$3,'REPORTADA','SIN SUSCRIPCION',null)", [operator, lot, ids]);
    const { id: report } = (await db.query<{ id: string }>("select id from public.reportes where ciclo_revision_id=$1", [ids[0]])).rows[0];
    await expect(db.query("select public.reemplazar_identidad_reportada($1,$2,$3,$4)", [operator, report, next, "replacement"])).rejects.toThrow(/no autorizada/);
    await db.query("select public.reemplazar_identidad_reportada($1,$2,$3,$4)", [admin, report, next, "replacement"]);
    expect((await db.query("select estado,correo_reportado,cuenta_reemplazo_id from public.reportes where id=$1", [report])).rows).toEqual([
      { estado: "RESUELTO", correo_reportado: previous, cuenta_reemplazo_id: identity },
    ]);
  }
  expect((await db.query("select id,correo,perfiles_entregados from public.cuentas where plataforma_id=$1", [reviewPlatform])).rows).toEqual([
    { id: identity, correo: "vigente@example.com", perfiles_entregados: 1 },
  ]);
  expect((await db.query("select correo,perfil from public.leer_entrega($1,$2)", [admin, delivery])).rows).toEqual([{ correo: "vigente@example.com", perfil: 1 }]);
  expect((await db.query("select correo_anterior,correo_nuevo from public.historial_cuenta($1,$2) where tipo_movimiento='REEMPLAZAR_CORREO' order by created_at", [admin, identity])).rows).toEqual([
    { correo_anterior: "original@example.com", correo_nuevo: "segunda@example.com" },
    { correo_anterior: "segunda@example.com", correo_nuevo: "vigente@example.com" },
  ]);
});

it("corrige resultados de revisión sin borrar cuentas ni reportes previos", checkReviewCorrections);

it("solo el revisor revela y guarda la contraseña que pasa al stock junto con el panel", async () => {
  const { ids: [cycle] } = (await db.query<{ ids: string[] }>("select public.cargar_revision_con_panel($1,$2,1,$3) ids", [
    admin, platform, [{ correo: "editar-clave@example.com", contrasena_cifrada: "original", panel: "Panel de prueba" }],
  ])).rows[0];
  const { id: lot } = (await db.query<{ id: string }>("select public.asignar_revision($1,$2,$3,1) id", [admin, platform, operator])).rows[0];
  const reveal = "select * from public.revelar_pagina_revision($1,$2,$3)";
  const edit = "select public.editar_contrasena_revision($1,$2,$3)";
  expect((await db.query(reveal, [admin, lot, [cycle]])).rows).toEqual([]);
  await expect(db.query(edit, [admin, cycle, "otra"])).rejects.toThrow(/no está asignada/);
  await db.query(edit, [operator, cycle, "nueva"]);
  const page = [cycle, ...Array.from({ length: 9 }, () => randomUUID())];
  expect((await db.query(reveal, [operator, lot, page])).rows).toEqual([{ id: cycle, contrasena_cifrada: "nueva" }]);
  await db.query("select public.finalizar_revision($1,$2,$3,'APROBADA',null,null)", [operator, cycle, lot]);
  expect((await db.query("select contrasena_cifrada,panel from public.cuentas where correo='editar-clave@example.com'")).rows)
    .toEqual([{ contrasena_cifrada: "nueva", panel: "Panel de prueba" }]);
});
