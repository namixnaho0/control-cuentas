begin;

alter table public.plataformas add column perfiles_por_cuenta integer not null default 1 check(perfiles_por_cuenta between 1 and 100);
alter table public.cuentas
 add column perfiles_capacidad integer check(perfiles_capacidad between 1 and 100),
 add column perfiles_entregados integer not null default 0,
 add constraint cuenta_perfiles_capacidad check(
   perfiles_entregados>=0 and (perfiles_entregados=0 or (perfiles_capacidad is not null and perfiles_entregados<=perfiles_capacidad))
 );
alter table public.entregas add column modalidad text not null default 'COMPLETA' check(modalidad in ('COMPLETA','PERFIL'));

create table public.entrega_perfiles (
 cuenta_id uuid not null references public.cuentas,
 numero integer not null check(numero between 1 and 100),
 entrega_id uuid not null references public.entregas,
 primary key(cuenta_id,numero)
);
create index entrega_perfiles_entrega on public.entrega_perfiles(entrega_id);
alter table public.entrega_perfiles enable row level security;
revoke all on public.entrega_perfiles from anon,authenticated;
grant select,insert on public.entrega_perfiles to service_role;
create index ciclos_revision_finalizados on public.ciclos_revision(finalizado_at,lote_id) where finalizado_at is not null;

create or replace function public.entregar(p_usuario uuid,p_plataforma uuid,p_cantidad integer,p_cliente text,p_clave uuid,p_observaciones text)
returns public.entregas language plpgsql set search_path='' as $$
declare e public.entregas; ids uuid[];
begin
 perform public.actor(p_usuario);
 perform pg_advisory_xact_lock(hashtextextended(p_usuario::text || p_clave::text,0));
 select * into e from public.entregas where usuario_id=p_usuario and idempotency_key=p_clave;
 if found then
   if e.modalidad<>'COMPLETA' or (e.plataforma_id,e.cantidad,e.cliente,e.observaciones) is distinct from (p_plataforma,p_cantidad,p_cliente,p_observaciones)
   then raise exception 'La clave de entrega ya se usó con otros datos'; end if;
   return e;
 end if;
 if p_cantidad is null or p_cantidad<1 then raise exception 'Cantidad inválida'; end if;
 perform 1 from public.plataformas where id=p_plataforma and activa for share;
 if not found then raise exception 'Plataforma inactiva o inexistente'; end if;
 select array(select id from public.cuentas where plataforma_id=p_plataforma and estado='DISPONIBLE' and perfiles_entregados=0
   order by fecha_ingreso,id limit p_cantidad for update skip locked) into ids;
 if cardinality(ids)<>p_cantidad then raise exception 'Stock insuficiente de cuentas completas'; end if;
 insert into public.entregas(plataforma_id,cantidad,cliente,usuario_id,idempotency_key,observaciones)
 values(p_plataforma,p_cantidad,p_cliente,p_usuario,p_clave,p_observaciones) returning * into e;
 insert into public.entrega_detalles(entrega_id,cuenta_id) select e.id,unnest(ids);
 perform set_config('app.actor',p_usuario::text,true);
 perform set_config('app.accion','ENTREGA',true);
 perform set_config('app.referencia',e.id::text,true);
 update public.cuentas set estado='VENDIDA',fecha_venta=e.fecha_entrega where id=any(ids);
 return e;
end $$;

create function public.entregar_perfiles(p_usuario uuid,p_plataforma uuid,p_cantidad integer,p_cliente text,p_clave uuid,p_observaciones text)
returns public.entregas language plpgsql set search_path='' as $$
declare e public.entregas; c public.cuentas; capacidad integer; restante integer; unidades integer; base integer;
begin
 perform public.actor(p_usuario);
 if p_cantidad is null or p_cantidad not between 1 and 500 then raise exception 'El lote debe tener entre 1 y 500 perfiles'; end if;
 if p_cantidad=1 then p_cliente:=null; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_usuario::text || p_clave::text,0));
 select * into e from public.entregas where usuario_id=p_usuario and idempotency_key=p_clave;
 if found then
   if e.modalidad<>'PERFIL' or (e.plataforma_id,e.cantidad,e.cliente,e.observaciones) is distinct from (p_plataforma,p_cantidad,p_cliente,p_observaciones)
   then raise exception 'La clave de entrega ya se usó con otros datos'; end if;
   return e;
 end if;
 select perfiles_por_cuenta into capacidad from public.plataformas where id=p_plataforma and activa for share;
 if not found then raise exception 'Plataforma inactiva o inexistente'; end if;
 insert into public.entregas(plataforma_id,cantidad,cliente,usuario_id,idempotency_key,observaciones,modalidad)
 values(p_plataforma,p_cantidad,p_cliente,p_usuario,p_clave,p_observaciones,'PERFIL') returning * into e;
 perform set_config('app.actor',p_usuario::text,true);
 perform set_config('app.accion','ENTREGA_PERFIL',true);
 perform set_config('app.referencia',e.id::text,true);
 restante:=p_cantidad;
 for c in
   select * from public.cuentas where plataforma_id=p_plataforma and estado='DISPONIBLE'
     and coalesce(perfiles_capacidad,capacidad)>perfiles_entregados
   order by (perfiles_entregados>0) desc,fecha_ingreso,id limit p_cantidad for update skip locked
 loop
   base:=coalesce(c.perfiles_capacidad,capacidad);
   unidades:=least(restante,base-c.perfiles_entregados);
   insert into public.entrega_perfiles(cuenta_id,numero,entrega_id)
   select c.id,n,e.id from generate_series(c.perfiles_entregados+1,c.perfiles_entregados+unidades) n;
   update public.cuentas set perfiles_capacidad=base,perfiles_entregados=c.perfiles_entregados+unidades,
     estado=case when c.perfiles_entregados+unidades=base then 'VENDIDA'::public.estado_cuenta else estado end,
     fecha_venta=case when c.perfiles_entregados+unidades=base then e.fecha_entrega else fecha_venta end
   where id=c.id;
   restante:=restante-unidades;
   exit when restante=0;
 end loop;
 if restante<>0 then raise exception 'Stock insuficiente de perfiles'; end if;
 return e;
end $$;

create or replace function public.notificar_cuentas() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
   insert into public.stock_eventos(plataforma_id)
   select distinct n.plataforma_id from nuevos n join anteriores a using(id)
   where (a.estado,a.perfiles_entregados) is distinct from (n.estado,n.perfiles_entregados) order by 1
   on conflict(plataforma_id) do update set actualizado=clock_timestamp();
 elsif tg_op='INSERT' then
   insert into public.stock_eventos(plataforma_id) select distinct plataforma_id from nuevos order by 1
   on conflict(plataforma_id) do update set actualizado=clock_timestamp();
 else
   insert into public.stock_eventos(plataforma_id) select distinct plataforma_id from anteriores order by 1
   on conflict(plataforma_id) do update set actualizado=clock_timestamp();
 end if;
 return null;
end $$;

create or replace function public.gestionar_reporte(p_usuario uuid,p_accion text,p_id uuid,p_motivo text,p_descripcion text)
returns public.reportes language plpgsql set search_path='' as $$
declare r public.reportes; c public.cuentas; nueva uuid;
begin
 perform public.actor(p_usuario,p_accion<>'REPORTAR');
 if p_accion='REPORTAR' then
   select * into c from public.cuentas where id=p_id and estado='VENDIDA' for update;
   if not found then raise exception 'Solo se pueden reportar cuentas vendidas'; end if;
   insert into public.reportes(cuenta_id,motivo,descripcion,usuario_id) values(c.id,p_motivo,p_descripcion,p_usuario) returning * into r;
 else
   select * into r from public.reportes where id=p_id and ciclo_revision_id is null and estado<>'RESUELTO' for update;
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
   select id into nueva from public.cuentas where plataforma_id=c.plataforma_id and estado='DISPONIBLE' and perfiles_entregados=0
   order by fecha_ingreso,id limit 1 for update skip locked;
   if not found then raise exception 'No hay cuentas completas para el reemplazo'; end if;
   update public.reportes set estado='RESUELTO',fecha_resolucion=now(),cuenta_reemplazo_id=nueva where id=r.id returning * into r;
   update public.cuentas set estado=(case when id=nueva then 'VENDIDA' else 'REEMPLAZADA' end)::public.estado_cuenta,
     fecha_venta=case when id=nueva then now() else fecha_venta end where id in (nueva,c.id);
 else raise exception 'Acción de reporte inválida';
 end case;
 return r;
end $$;

create function public.leer_entrega(p_usuario uuid,p_id uuid)
returns table(correo text,contrasena_cifrada text,plataforma text,perfil integer)
language plpgsql set search_path='' as $$
declare usuario public.profiles; clase text;
begin
 usuario:=public.actor(p_usuario,false,true);
 select e.modalidad into clase from public.entregas e where e.id=p_id and (usuario.rol='ADMIN' or e.usuario_id=p_usuario);
 if not found then raise exception 'Entrega no encontrada' using errcode='P0002'; end if;
 if clase='COMPLETA' then
   return query select v.correo,v.contrasena_cifrada,v.plataforma,null::integer from public.leer_credenciales(p_usuario,'entrega',p_id) v;
 else
   insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id)
   select distinct c.plataforma_id,c.id,p_usuario,'REVELACION',p_id
   from public.entrega_perfiles ep join public.cuentas c on c.id=ep.cuenta_id where ep.entrega_id=p_id;
   return query select c.correo,c.contrasena_cifrada,p.nombre,ep.numero
   from public.entrega_perfiles ep join public.cuentas c on c.id=ep.cuenta_id
   join public.plataformas p on p.id=c.plataforma_id where ep.entrega_id=p_id
   order by c.fecha_ingreso,c.id,ep.numero;
 end if;
end $$;

create function public.stock_con_perfiles()
returns table(id uuid,nombre text,slug text,color text,icono text,stock_minimo integer,disponibles bigint,vendidas bigint,reportadas bigint,total bigint,perfiles_disponibles bigint)
language sql stable set search_path='' as $$
 select p.id,p.nombre,p.slug,p.color,p.icono,p.stock_minimo,
 count(c.id) filter(where c.estado='DISPONIBLE' and c.perfiles_entregados=0),
 count(c.id) filter(where c.estado='VENDIDA'),
 count(c.id) filter(where c.estado in ('REPORTADA','EN_REVISION')),count(c.id),
 coalesce(sum(coalesce(c.perfiles_capacidad,p.perfiles_por_cuenta)-c.perfiles_entregados) filter(where c.estado='DISPONIBLE'),0)
 from public.plataformas p left join public.cuentas c on c.plataforma_id=p.id
 where p.activa group by p.id order by p.orden,p.nombre;
$$;

create or replace function public.stock() returns table(id uuid,nombre text,slug text,color text,icono text,stock_minimo integer,disponibles bigint,vendidas bigint,reportadas bigint,total bigint)
language sql stable set search_path='' as $$
 select s.id,s.nombre,s.slug,s.color,s.icono,s.stock_minimo,s.disponibles,s.vendidas,s.reportadas,s.total
 from public.stock_con_perfiles() s;
$$;

create or replace function public.indicadores() returns jsonb language sql stable set search_path='' as $$
 with cuentas as (
   select count(*) total,count(*) filter(where estado='DISPONIBLE' and perfiles_entregados=0) disponibles,
   count(*) filter(where estado='VENDIDA') vendidas,count(*) filter(where estado in ('REPORTADA','EN_REVISION')) reportadas from public.cuentas
 ), stock as (
   select count(*) filter(where disponibles between 1 and stock_minimo) bajo,
   count(*) filter(where disponibles=0) agotado,coalesce(sum(perfiles_disponibles),0) perfiles_disponibles from public.stock_con_perfiles()
 ), serie as (
   select (fecha_entrega at time zone 'America/Mexico_City')::date dia,
   coalesce(sum(cantidad) filter(where modalidad='COMPLETA'),0) cantidad,
   coalesce(sum(cantidad) filter(where modalidad='PERFIL'),0) perfiles
   from public.entregas where fecha_entrega >= now()-interval '31 days' group by 1
 ), dias as (
   select (now() at time zone 'America/Mexico_City')::date - n dia from generate_series(0,29) n
 )
 select to_jsonb(cuentas)||to_jsonb(stock)||jsonb_build_object('serie',(
   select jsonb_agg(jsonb_build_object('dia',dias.dia,'cantidad',coalesce(serie.cantidad,0),
     'perfiles',coalesce(serie.perfiles,0)) order by dias.dia) from dias left join serie using(dia)))
 from cuentas cross join stock;
$$;

create function public.ranking_equipo(p_periodo text) returns jsonb language sql stable set search_path='' as $$
 with hoy as (select (now() at time zone 'America/Mexico_City')::date dia),
 periodo as (
   select (case p_periodo when 'hoy' then dia when 'mes' then date_trunc('month',dia::timestamp)::date else dia-6 end)::timestamp
   at time zone 'America/Mexico_City' inicio from hoy
 ), revisiones as (
   select p.id,p.nombre,p.rol,count(*) total,
     count(*) filter(where c.estado='APROBADA') aprobadas,count(*) filter(where c.estado='REPORTADA') reportadas
   from public.ciclos_revision c join public.lotes_revision l on l.id=c.lote_id join public.profiles p on p.id=l.revisor_id
   cross join periodo where c.finalizado_at>=periodo.inicio and c.estado in ('APROBADA','REPORTADA')
   group by p.id
 ), entregas as (
   select p.id,p.nombre,p.rol,count(*) total,coalesce(sum(e.cantidad) filter(where e.modalidad='COMPLETA'),0) completas,
     coalesce(sum(e.cantidad) filter(where e.modalidad='PERFIL'),0) perfiles
   from public.entregas e join public.profiles p on p.id=e.usuario_id
   cross join periodo where e.fecha_entrega>=periodo.inicio and e.estado='CONFIRMADA'
   group by p.id
 )
 select jsonb_build_object(
   'revisiones',coalesce((select jsonb_agg(r order by r.total desc,r.nombre,r.id) from revisiones r),'[]'),
   'entregas',coalesce((select jsonb_agg(e order by e.total desc,e.nombre,e.id) from entregas e),'[]')
 );
$$;

revoke execute on function public.entregar_perfiles(uuid,uuid,integer,text,uuid,text),public.leer_entrega(uuid,uuid),
 public.stock_con_perfiles(),public.ranking_equipo(text) from public,anon,authenticated;
grant execute on function public.entregar_perfiles(uuid,uuid,integer,text,uuid,text),public.leer_entrega(uuid,uuid),
 public.stock_con_perfiles(),public.ranking_equipo(text) to service_role;

commit;
