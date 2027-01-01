create type public.rol as enum ('ADMIN','OPERADOR');
create type public.estado_cuenta as enum ('DISPONIBLE','VENDIDA','REPORTADA','EN_REVISION','REEMPLAZADA','ARCHIVADA');
create table public.profiles (
 id uuid primary key references auth.users on delete cascade, nombre text not null, email text not null,
 rol public.rol not null default 'OPERADOR', activo boolean not null default true,
 puede_revelar boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.plataformas (
 id uuid primary key default gen_random_uuid(), nombre text not null, slug text not null unique,
 color text not null check (color ~ '^#[0-9a-fA-F]{6}$'), icono text not null default 'tv',
 stock_minimo integer not null default 5 check(stock_minimo >= 0), activa boolean not null default true,
 orden integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.cuentas (
 id uuid primary key default gen_random_uuid(), plataforma_id uuid not null references public.plataformas,
 correo text not null, correo_normalizado text generated always as (lower(btrim(correo))) stored,
 contrasena_cifrada text not null, estado public.estado_cuenta not null default 'DISPONIBLE', observaciones text,
 fecha_ingreso timestamptz not null default now(), fecha_venta timestamptz, fecha_archivado timestamptz,
 created_by uuid not null references public.profiles, updated_at timestamptz not null default now(),
 unique(plataforma_id,correo_normalizado)
);
create table public.entregas (
 id uuid primary key default gen_random_uuid(), folio bigint generated always as identity unique,
 plataforma_id uuid not null references public.plataformas, cantidad integer not null check(cantidad > 0),
 cliente text, usuario_id uuid not null references public.profiles, idempotency_key uuid not null,
 fecha_entrega timestamptz not null default now(), estado text not null default 'CONFIRMADA' check(estado = 'CONFIRMADA'),
 observaciones text, unique(usuario_id,idempotency_key)
);
create table public.entrega_detalles (
 id uuid primary key default gen_random_uuid(), entrega_id uuid not null references public.entregas,
 cuenta_id uuid not null unique references public.cuentas, fecha_entrega timestamptz not null default now()
);
create table public.reportes (
 id uuid primary key default gen_random_uuid(), cuenta_id uuid not null references public.cuentas,
 motivo text not null, descripcion text, estado text not null default 'ABIERTO' check(estado in ('ABIERTO','EN_REVISION','RESUELTO')),
 cuenta_reemplazo_id uuid unique references public.cuentas, usuario_id uuid not null references public.profiles,
 fecha_reporte timestamptz not null default now(), fecha_resolucion timestamptz,
 check ((estado = 'RESUELTO') = (fecha_resolucion is not null))
);
create unique index reportes_abiertos on public.reportes(cuenta_id) where fecha_resolucion is null;
create table public.movimientos (
 id uuid primary key default gen_random_uuid(), plataforma_id uuid not null references public.plataformas,
 cuenta_id uuid not null, usuario_id uuid not null references public.profiles, tipo_movimiento text not null,
 estado_anterior public.estado_cuenta, estado_nuevo public.estado_cuenta, referencia_id uuid,
 descripcion text, created_at timestamptz not null default now()
);
create table public.configuracion (
 id uuid primary key default gen_random_uuid(), clave text not null unique, valor jsonb not null,
 updated_at timestamptz not null default now()
);
create table public.stock_eventos (
 plataforma_id uuid primary key references public.plataformas, actualizado timestamptz not null default now()
);
create table public.limites (
 usuario_id uuid not null references public.profiles on delete cascade, operacion text not null,
 ventana timestamptz not null, usos integer not null, primary key(usuario_id,operacion)
);
create index cuentas_fifo on public.cuentas(plataforma_id,fecha_ingreso,id) where estado = 'DISPONIBLE';
create index cuentas_stock on public.cuentas(plataforma_id,estado);
create index cuentas_listado on public.cuentas(plataforma_id,fecha_ingreso desc,id);
create index entregas_fecha on public.entregas(fecha_entrega desc);
create index movimientos_fecha on public.movimientos(created_at desc);
create index movimientos_plataforma_fecha on public.movimientos(plataforma_id,created_at desc);
create index reportes_fecha on public.reportes(fecha_reporte desc);

do $$ declare t text; begin
 foreach t in array array['profiles','plataformas','cuentas','entregas','entrega_detalles','reportes','movimientos','configuracion','stock_eventos','limites'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 end loop;
end $$;
grant select on public.profiles,public.stock_eventos to authenticated;
create policy perfil_propio on public.profiles for select to authenticated using(id = auth.uid());
create policy stock_activo on public.stock_eventos for select to authenticated using(
 exists(select 1 from public.profiles where id = auth.uid() and activo)
);
alter publication supabase_realtime add table public.stock_eventos;

create function public.actualizado() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
do $$ declare t text; begin
 foreach t in array array['profiles','plataformas','cuentas','configuracion'] loop
 execute format('create trigger actualizado before update on public.%I for each row execute function public.actualizado()',t);
 end loop;
end $$;

create function public.actor(p_usuario uuid,p_admin boolean default false,p_revelar boolean default false)
returns public.profiles language plpgsql stable set search_path = '' as $$
declare p public.profiles;
begin
 select * into p from public.profiles where id = p_usuario and activo;
 if not found or (p_admin and p.rol <> 'ADMIN') or
 (p_revelar and p.rol <> 'ADMIN' and not p.puede_revelar) then
 raise exception 'Operación no autorizada' using errcode='42501';
 end if;
 return p;
end $$;

create function public.limitar(p_usuario uuid,p_operacion text,p_maximo integer)
returns boolean language sql set search_path = '' as $$
 insert into public.limites as l values (p_usuario,p_operacion,date_trunc('minute',now()),1)
 on conflict(usuario_id,operacion) do update set
 usos = case when l.ventana = excluded.ventana then least(l.usos+1,p_maximo+1) else 1 end,
 ventana = excluded.ventana returning usos <= p_maximo;
$$;

create function public.auditar_cuenta() returns trigger language plpgsql set search_path = '' as $$
declare
 usuario uuid := current_setting('app.actor')::uuid;
 cuenta public.cuentas := case when tg_op = 'DELETE' then old else new end;
begin
 insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,estado_anterior,estado_nuevo,referencia_id)
 values(cuenta.plataforma_id,cuenta.id,usuario,
 coalesce(nullif(current_setting('app.accion',true),''),case tg_op when 'INSERT' then 'ALTA' when 'DELETE' then 'ELIMINACION' else 'EDICION' end),
 old.estado,new.estado,nullif(current_setting('app.referencia',true),'')::uuid);
 return null;
end $$;
create trigger auditar_cuenta after insert or update or delete on public.cuentas for each row execute function public.auditar_cuenta();

create function public.notificar_stock() returns trigger language plpgsql set search_path = '' as $$
begin
 insert into public.stock_eventos(plataforma_id) values(coalesce(new.id,old.id))
 on conflict(plataforma_id) do update set actualizado=clock_timestamp();
 return null;
end $$;
create trigger stock_plataforma after insert or update on public.plataformas for each row execute function public.notificar_stock();

create function public.notificar_cuentas() returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op = 'UPDATE' then
 insert into public.stock_eventos(plataforma_id)
 select distinct n.plataforma_id from nuevos n join anteriores a using(id) where a.estado is distinct from n.estado order by 1
 on conflict(plataforma_id) do update set actualizado=clock_timestamp();
 elsif tg_op = 'INSERT' then
 insert into public.stock_eventos(plataforma_id) select distinct plataforma_id from nuevos order by 1
 on conflict(plataforma_id) do update set actualizado=clock_timestamp();
 else
 insert into public.stock_eventos(plataforma_id) select distinct plataforma_id from anteriores order by 1
 on conflict(plataforma_id) do update set actualizado=clock_timestamp();
 end if;
 return null;
end $$;
create trigger stock_altas after insert on public.cuentas referencing new table as nuevos for each statement execute function public.notificar_cuentas();
create trigger stock_ediciones after update on public.cuentas referencing old table as anteriores new table as nuevos for each statement execute function public.notificar_cuentas();
create trigger stock_bajas after delete on public.cuentas referencing old table as anteriores for each statement execute function public.notificar_cuentas();

create function public.escribir_cuentas(p_usuario uuid,p_accion text,p_datos jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare resultado jsonb; afectadas integer;
begin
 perform public.actor(p_usuario,p_accion in ('EDICION','ARCHIVADO','ELIMINACION'));
 perform set_config('app.actor',p_usuario::text,true);
 perform set_config('app.accion',p_accion,true);
 if p_accion = 'ALTA' then
 perform 1 from public.plataformas where id = (p_datos->>'plataforma_id')::uuid and activa for share;
 if not found then raise exception 'Plataforma inactiva o inexistente'; end if;
 with altas as (
 insert into public.cuentas(plataforma_id,correo,contrasena_cifrada,observaciones,created_by)
 select (p_datos->>'plataforma_id')::uuid,a.correo,a.contrasena_cifrada,a.observaciones,p_usuario
 from jsonb_to_recordset(p_datos->'cuentas') a(correo text,contrasena_cifrada text,observaciones text)
 order by lower(btrim(a.correo))
 returning id
 ) select jsonb_agg(id) into resultado from altas;
 elsif p_accion = 'EDICION' then
 update public.cuentas set correo=coalesce(p_datos->>'correo',correo),
 contrasena_cifrada=coalesce(p_datos->>'contrasena_cifrada',contrasena_cifrada),
 observaciones=case when p_datos ? 'observaciones' then p_datos->>'observaciones' else observaciones end
 where id=(p_datos->>'id')::uuid and estado='DISPONIBLE' returning to_jsonb(id) into resultado;
 elsif p_accion = 'ARCHIVADO' then
 perform 1 from public.cuentas where id in (select jsonb_array_elements_text(p_datos->'ids')::uuid)
 and estado in ('DISPONIBLE','VENDIDA','REEMPLAZADA') order by id for update;
 update public.cuentas set estado='ARCHIVADA',fecha_archivado=now()
 where id in (select jsonb_array_elements_text(p_datos->'ids')::uuid) and estado in ('DISPONIBLE','VENDIDA','REEMPLAZADA');
 get diagnostics afectadas = row_count;
 if afectadas <> jsonb_array_length(p_datos->'ids') then raise exception 'Alguna cuenta no se puede archivar'; end if;
 resultado:=to_jsonb(afectadas);
 elsif p_accion = 'ELIMINACION' then
 delete from public.cuentas c where c.id=(p_datos->>'id')::uuid and c.estado='ARCHIVADA'
 and not exists(select 1 from public.entrega_detalles d where d.cuenta_id=c.id)
 and not exists(select 1 from public.reportes r where c.id in (r.cuenta_id,r.cuenta_reemplazo_id))
 returning to_jsonb(c.id) into resultado;
 end if;
 if resultado is null then raise exception 'La operación no está disponible para esta cuenta'; end if;
 return resultado;
end $$;

create function public.entregar(p_usuario uuid,p_plataforma uuid,p_cantidad integer,p_cliente text,p_clave uuid,p_observaciones text)
returns public.entregas language plpgsql set search_path = '' as $$
declare e public.entregas; ids uuid[];
begin
 perform public.actor(p_usuario);
 perform pg_advisory_xact_lock(hashtextextended(p_usuario::text || p_clave::text,0));
 select * into e from public.entregas where usuario_id=p_usuario and idempotency_key=p_clave;
 if found then
 if (e.plataforma_id,e.cantidad,e.cliente,e.observaciones) is distinct from (p_plataforma,p_cantidad,p_cliente,p_observaciones)
 then raise exception 'La clave de entrega ya se usó con otros datos'; end if;
 return e;
 end if;
 if p_cantidad is null or p_cantidad<1 then raise exception 'Cantidad inválida'; end if;
 perform 1 from public.plataformas where id=p_plataforma and activa for share;
 if not found then raise exception 'Plataforma inactiva o inexistente'; end if;
 select array(select id from public.cuentas where plataforma_id=p_plataforma and estado='DISPONIBLE'
 order by fecha_ingreso,id limit p_cantidad for update skip locked) into ids;
 if cardinality(ids) <> p_cantidad then raise exception 'Stock insuficiente para confirmar la entrega'; end if;
 insert into public.entregas(plataforma_id,cantidad,cliente,usuario_id,idempotency_key,observaciones)
 values(p_plataforma,p_cantidad,p_cliente,p_usuario,p_clave,p_observaciones) returning * into e;
 insert into public.entrega_detalles(entrega_id,cuenta_id) select e.id,unnest(ids);
 perform set_config('app.actor',p_usuario::text,true);
 perform set_config('app.accion','ENTREGA',true);
 perform set_config('app.referencia',e.id::text,true);
 update public.cuentas set estado='VENDIDA',fecha_venta=e.fecha_entrega where id=any(ids);
 return e;
end $$;

create function public.gestionar_reporte(p_usuario uuid,p_accion text,p_id uuid,p_motivo text,p_descripcion text)
returns public.reportes language plpgsql set search_path = '' as $$
declare r public.reportes; c public.cuentas; nueva uuid;
begin
 perform public.actor(p_usuario,p_accion <> 'REPORTAR');
 if p_accion = 'REPORTAR' then
 select * into c from public.cuentas where id=p_id and estado='VENDIDA' for update;
 if not found then raise exception 'Solo se pueden reportar cuentas vendidas'; end if;
 insert into public.reportes(cuenta_id,motivo,descripcion,usuario_id) values(c.id,p_motivo,p_descripcion,p_usuario) returning * into r;
 else
 select * into r from public.reportes where id=p_id and estado<>'RESUELTO' for update;
 if not found then raise exception 'El reporte no está abierto'; end if;
 select * into c from public.cuentas where id=r.cuenta_id for update;
 end if;
 perform set_config('app.actor',p_usuario::text,true);
 perform set_config('app.accion',p_accion,true);
 perform set_config('app.referencia',r.id::text,true);
 case p_accion
 when 'REPORTAR' then update public.cuentas set estado='REPORTADA' where id=c.id;
 when 'REVISION' then
 update public.reportes set estado='EN_REVISION',descripcion=coalesce(p_descripcion,descripcion) where id=r.id returning * into r;
 update public.cuentas set estado='EN_REVISION' where id=c.id;
 when 'RESOLVER' then
 update public.reportes set estado='RESUELTO',fecha_resolucion=now() where id=r.id returning * into r;
 update public.cuentas set estado='VENDIDA' where id=c.id;
 when 'REEMPLAZAR' then
 perform 1 from public.plataformas where id=c.plataforma_id and activa for share;
 if not found then raise exception 'La plataforma está inactiva'; end if;
 select id into nueva from public.cuentas where plataforma_id=c.plataforma_id and estado='DISPONIBLE'
 order by fecha_ingreso,id limit 1 for update skip locked;
 if not found then raise exception 'No hay stock para el reemplazo'; end if;
 update public.reportes set estado='RESUELTO',fecha_resolucion=now(),cuenta_reemplazo_id=nueva where id=r.id returning * into r;
 update public.cuentas set estado=(case when id=nueva then 'VENDIDA' else 'REEMPLAZADA' end)::public.estado_cuenta,
 fecha_venta=case when id=nueva then now() else fecha_venta end where id in (nueva,c.id);
 else raise exception 'Acción de reporte inválida';
 end case;
 return r;
end $$;

create function public.leer_credenciales(p_usuario uuid,p_tipo text,p_id uuid)
returns table(correo text,contrasena_cifrada text,plataforma text) language plpgsql set search_path = '' as $$
declare actor public.profiles; ids uuid[];
begin
 actor:=public.actor(p_usuario,false,true);
 if p_tipo='entrega' then
 select array_agg(d.cuenta_id) into ids from public.entrega_detalles d join public.entregas e on e.id=d.entrega_id
 where e.id=p_id and (actor.rol='ADMIN' or e.usuario_id=p_usuario);
 elsif p_tipo='cuenta' then ids:=array[p_id];
 elsif p_tipo='reporte' and actor.rol='ADMIN' then select array[r.cuenta_reemplazo_id] into ids from public.reportes r where r.id=p_id;
 end if;
 insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id)
 select c.plataforma_id,c.id,p_usuario,'REVELACION',p_id from public.cuentas c where c.id=any(ids);
 if not found then raise exception 'No hay credenciales disponibles' using errcode='P0002'; end if;
 return query select c.correo,c.contrasena_cifrada,p.nombre from public.cuentas c join public.plataformas p on p.id=c.plataforma_id
 where c.id=any(ids) order by c.fecha_ingreso,c.id;
end $$;

create function public.stock() returns table(id uuid,nombre text,slug text,color text,icono text,stock_minimo integer,disponibles bigint,vendidas bigint,reportadas bigint,total bigint)
language sql stable set search_path = '' as $$
 select p.id,p.nombre,p.slug,p.color,p.icono,p.stock_minimo,
 count(c.id) filter(where c.estado='DISPONIBLE'),count(c.id) filter(where c.estado='VENDIDA'),
 count(c.id) filter(where c.estado in ('REPORTADA','EN_REVISION')),count(c.id)
 from public.plataformas p left join public.cuentas c on c.plataforma_id=p.id
 where p.activa group by p.id order by p.orden,p.nombre;
$$;
create function public.indicadores() returns jsonb language sql stable set search_path = '' as $$
 with cuentas as (
 select count(*) total,count(*) filter(where estado='DISPONIBLE') disponibles,
 count(*) filter(where estado='VENDIDA') vendidas,count(*) filter(where estado in ('REPORTADA','EN_REVISION')) reportadas
 from public.cuentas
 ), stock as (
 select count(*) filter(where disponibles between 1 and stock_minimo) bajo,
 count(*) filter(where disponibles=0) agotado from public.stock()
 ), serie as (
 select (fecha_entrega at time zone 'America/Mexico_City')::date dia, sum(cantidad) cantidad
 from public.entregas where fecha_entrega >= now()-interval '31 days' group by 1
 ), dias as (
 select (now() at time zone 'America/Mexico_City')::date - n dia from generate_series(0,29) n
 )
 select to_jsonb(cuentas)||to_jsonb(stock)||jsonb_build_object('serie',(
 select jsonb_agg(jsonb_build_object('dia',dias.dia,'cantidad',coalesce(serie.cantidad,0)) order by dias.dia)
 from dias left join serie using(dia))) from cuentas cross join stock;
$$;
create function public.actualizar_usuario(p_actor uuid,p_id uuid,p_datos jsonb)
returns public.profiles language plpgsql set search_path = '' as $$
declare perfil public.profiles;
begin
 perform pg_advisory_xact_lock(922516013);
 perform public.actor(p_actor,true);
 if p_actor = p_id then raise exception 'Edita tus datos personales desde Perfil'; end if;
 update public.profiles set
 nombre=coalesce(p_datos->>'nombre',nombre),
 rol=coalesce((p_datos->>'rol')::public.rol,rol),
 activo=coalesce((p_datos->>'activo')::boolean,activo),
 puede_revelar=coalesce((p_datos->>'puede_revelar')::boolean,puede_revelar)
 where id=p_id returning * into perfil;
 if not found then raise exception 'Usuario no encontrado' using errcode='P0002'; end if;
 return perfil;
end $$;
revoke execute on function public.actor(uuid,boolean,boolean),public.limitar(uuid,text,integer),
 public.escribir_cuentas(uuid,text,jsonb),public.entregar(uuid,uuid,integer,text,uuid,text),
 public.gestionar_reporte(uuid,text,uuid,text,text),public.leer_credenciales(uuid,text,uuid),
 public.stock(),public.indicadores(),public.actualizar_usuario(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.actor(uuid,boolean,boolean),public.limitar(uuid,text,integer),
 public.escribir_cuentas(uuid,text,jsonb),public.entregar(uuid,uuid,integer,text,uuid,text),
 public.gestionar_reporte(uuid,text,uuid,text,text),public.leer_credenciales(uuid,text,uuid),
 public.stock(),public.indicadores(),public.actualizar_usuario(uuid,uuid,jsonb) to service_role;
grant select,insert,update,delete on public.profiles,public.plataformas,public.cuentas,public.entregas,
 public.entrega_detalles,public.reportes,public.movimientos,public.configuracion,public.stock_eventos,public.limites to service_role;
grant usage,select on sequence public.entregas_folio_seq to service_role;
