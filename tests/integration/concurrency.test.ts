import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { expect, test } from "vitest";

const url = process.env.TEST_POSTGRES_URL;

test.skipIf(!url)("dos sesiones PostgreSQL no duplican entregas ni reservan la misma cuenta", async () => {
  const maintenanceUrl = new URL(url!);
  if (maintenanceUrl.hostname !== "127.0.0.1" && maintenanceUrl.hostname !== "localhost") {
    throw new Error("Se requiere un PostgreSQL local y desechable.");
  }
  const maintenance = new Client({ connectionString: maintenanceUrl.toString() });
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  await maintenance.connect();
  await maintenance.query(`create database ${name}`);
  const testUrl = new URL(maintenanceUrl);
  testUrl.pathname = `/${name}`;
  const a = new Client({ connectionString: testUrl.toString() });
  const b = new Client({ connectionString: testUrl.toString() });
  try {
    await Promise.all([a.connect(), b.connect()]);
    await a.query(`create schema auth; create table auth.users(id uuid primary key);
      do $$ begin
        if not exists(select from pg_roles where rolname='anon') then create role anon; end if;
        if not exists(select from pg_roles where rolname='authenticated') then create role authenticated; end if;
        if not exists(select from pg_roles where rolname='service_role') then create role service_role; end if;
      end $$;
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create publication supabase_realtime;`);
    await a.query(readFileSync("supabase/migrations/202612260001_core.sql", "utf8"));
    await a.query(readFileSync("supabase/migrations/202612280001_revision.sql", "utf8"));
    await a.query(readFileSync("supabase/migrations/202612280002_perfiles_entregas.sql", "utf8"));
    await a.query(readFileSync("supabase/seed.sql", "utf8"));
    const actor = randomUUID();
    await a.query("insert into auth.users values($1)", [actor]);
    await a.query("insert into public.profiles(id,nombre,email,rol) values($1,'Tester','user@example.com','ADMIN')", [actor]);
    const platform = (await a.query<{ id: string }>("select id from public.plataformas where slug='netflix'")).rows[0].id;
    await a.query("select public.escribir_cuentas($1,'ALTA',$2)", [
      actor, { plataforma_id: platform, cuentas: [{ correo: "single@example.com", contrasena_cifrada: "fixture" }] },
    ]);
    const delivery = (client: Client, key: string) => client.query<{ id: string }>(
      "select id from public.entregar($1,$2,1,null,$3,null)", [actor, platform, key],
    );
    const key = randomUUID();
    await a.query("begin");
    const committed = await delivery(a, key);
    await expect(delivery(b, randomUUID())).rejects.toThrow(/Stock insuficiente/);
    const retry = delivery(b, key);
    await a.query("commit");
    expect((await retry).rows).toEqual(committed.rows);
    expect((await b.query("select cuenta_id from public.entrega_detalles")).rows).toHaveLength(1);
    await a.query("select public.cargar_revision($1,$2,1,$3)", [
      actor, platform, JSON.stringify([{ correo: "to-review@example.com", contrasena_cifrada: "fixture" }]),
    ]);
    const reserve = "select public.asignar_revision($1,$2,$1,1)";
    await a.query("begin");
    await a.query(reserve, [actor, platform]);
    await expect(b.query(reserve, [actor, platform])).rejects.toThrow(/suficientes/);
    await a.query("commit");
    expect((await b.query("select id from public.lotes_revision")).rows).toHaveLength(1);
    const staged = (await a.query<{ id: string; lote_id: string }>("select id,lote_id from public.ciclos_revision")).rows[0];
    await a.query("select public.finalizar_revision($1,$2,$3,'APROBADA',null,null)", [actor, staged.id, staged.lote_id]);
    await a.query("update public.plataformas set perfiles_por_cuenta=2 where id=$1", [platform]);
    const profileDelivery = (client: Client) => client.query("select public.entregar_perfiles($1,$2,1,null,$3,null)", [actor, platform, randomUUID()]);
    await a.query("begin");
    await profileDelivery(a);
    await expect(profileDelivery(b)).rejects.toThrow(/Stock insuficiente/);
    await expect(delivery(b, randomUUID())).rejects.toThrow(/Stock insuficiente/);
    await a.query("commit");
    await profileDelivery(b);
    expect((await b.query("select numero from public.entrega_perfiles order by numero")).rows).toEqual([{ numero: 1 }, { numero: 2 }]);
  } finally {
    await Promise.allSettled([a.end(), b.end()]);
    await maintenance.query(`drop database ${name}`);
    await maintenance.end();
  }
}, 30_000);
