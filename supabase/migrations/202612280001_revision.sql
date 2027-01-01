alter table public.cuentas add column proveedor text, add column fecha_vencimiento date;
create index cuentas_vencimientos on public.cuentas(fecha_vencimiento,id) where fecha_vencimiento is not null;

create table public.lotes_revision (
 id uuid primary key default gen_random_uuid(),
 plataforma_id uuid not null references public.plataformas,
 revisor_id uuid not null references public.profiles,
 asignado_por uuid not null references public.profiles,
 asignado_at timestamptz not null default now(),
 cantidad integer not null check(cantidad > 0),
 cerrado_at timestamptz
);
create table public.ciclos_revision (
 id uuid primary key default gen_random_uuid(),
 plataforma_id uuid not null references public.plataformas,
 correo text not null,
 contrasena_cifrada text,
 proveedor text,
 duracion integer not null check(duracion in (1,3,6)),
 cargado_at timestamptz not null default now(),
 fecha_vencimiento date not null,
 cargado_por uuid not null references public.profiles,
 cuenta_id uuid references public.cuentas on delete set null,
 renovacion boolean not null default false,
 decision text check(decision in ('MANTENER','RETIRAR')),
 estado text not null default 'PENDIENTE' check(estado in ('PENDIENTE','APROBADA','REPORTADA')),
 lote_id uuid references public.lotes_revision,
 atrasada boolean not null default false,
 finalizado_at timestamptz,
 check((estado = 'PENDIENTE') = (contrasena_cifrada is not null))
);
create unique index ciclo_pendiente_unico on public.ciclos_revision(plataforma_id,correo) where estado='PENDIENTE';
create index ciclos_cola on public.ciclos_revision(plataforma_id,cargado_at,id) where estado='PENDIENTE' and lote_id is null;
create index ciclos_lote on public.ciclos_revision(lote_id,id);
create index ciclos_correo on public.ciclos_revision(plataforma_id,correo);
create index lotes_abiertos on public.lotes_revision(asignado_at,id) where cerrado_at is null;
alter table public.reportes alter column cuenta_id drop not null,
 add column ciclo_revision_id uuid unique references public.ciclos_revision,
 add constraint reporte_origen check ((cuenta_id is null) <> (ciclo_revision_id is null));
create table public.avisos_revision (
 id uuid primary key default gen_random_uuid(),
 lote_id uuid not null references public.lotes_revision,
 tipo integer not null check(tipo in (24,48)),
 destinatario text not null,
 plataforma text not null,
 pendientes integer not null,
 creado_at timestamptz not null default now(),
 reservado_at timestamptz,
 enviado_at timestamptz,
 unique(lote_id,tipo,destinatario)
);
alter table public.lotes_revision enable row level security;
alter table public.ciclos_revision enable row level security;
alter table public.avisos_revision enable row level security;
revoke all on public.lotes_revision,public.ciclos_revision,public.avisos_revision from anon,authenticated;
grant select,insert,update on public.lotes_revision,public.ciclos_revision,public.avisos_revision to service_role;

create function public.cargar_revision(p_actor uuid,p_plataforma uuid,p_duracion integer,p_cuentas jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare fila record; anterior public.cuentas; ciclo uuid; resultado jsonb := '[]'; hoy date;
begin
 perform public.actor(p_actor,true);
 if p_duracion not in (1,3,6) or not (jsonb_array_length(p_cuentas) between 1 and 500) then raise exception 'Carga inválida'; end if;
 perform 1 from public.plataformas where id=p_plataforma and activa for share;
 if not found then raise exception 'Plataforma inactiva o inexistente'; end if;
 hoy := (now() at time zone 'America/Mexico_City')::date;
 perform set_config('app.actor',p_actor::text,true);
 perform set_config('app.accion','RETIRO_RENOVACION',true);
 for fila in select * from jsonb_to_recordset(p_cuentas)
 as f(correo text,contrasena_cifrada text,proveedor text,decision text,anterior_id uuid) order by correo loop
   perform pg_advisory_xact_lock(hashtextextended(p_plataforma::text || ':' || lower(btrim(fila.correo)),0));
   if exists(select 1 from public.ciclos_revision where plataforma_id=p_plataforma
     and correo=lower(btrim(fila.correo)) and estado='PENDIENTE') then
     raise exception 'Esta cuenta ya tiene una revisión pendiente';
   end if;
   select * into anterior from public.cuentas where plataforma_id=p_plataforma and correo_normalizado=lower(btrim(fila.correo)) for update;
   if anterior.id is distinct from fila.anterior_id then raise exception 'La cuenta cambió. Vuelve a generar la vista previa.'; end if;
   if anterior.estado='DISPONIBLE' and (fila.decision is null or fila.decision not in ('MANTENER','RETIRAR')) then
     raise exception 'Elige qué hacer con el stock anterior antes de confirmar';
   end if;
   if anterior.estado is distinct from 'DISPONIBLE'::public.estado_cuenta then fila.decision := null; end if;
   insert into public.ciclos_revision(plataforma_id,correo,contrasena_cifrada,proveedor,duracion,fecha_vencimiento,cargado_por,cuenta_id,renovacion,decision)
   values(p_plataforma,lower(btrim(fila.correo)),fila.contrasena_cifrada,nullif(btrim(fila.proveedor),''),p_duracion,
     case when p_duracion=1 then hoy+30 else (hoy+make_interval(months=>p_duracion))::date end,
     p_actor,anterior.id,anterior.id is not null or exists(select 1 from public.ciclos_revision
       where plataforma_id=p_plataforma and correo=lower(btrim(fila.correo))),fila.decision) returning id into ciclo;
   perform set_config('app.referencia',ciclo::text,true);
   if fila.decision='RETIRAR' then
     update public.cuentas set estado='ARCHIVADA',fecha_archivado=now() where id=anterior.id;
   end if;
   insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id,descripcion)
   select p_plataforma,coalesce(anterior.id,ciclo),p_actor,case when renovacion then 'RENOVACION' else 'CARGA_REVISION' end,ciclo,
     concat_ws(' · ',lower(btrim(fila.correo)),fila.decision) from public.ciclos_revision where id=ciclo;
   resultado := resultado || jsonb_build_array(ciclo);
 end loop;
 return resultado;
end $$;

create function public.liberar_revision(p_actor uuid,p_lote uuid)
returns boolean language plpgsql set search_path='' as $$
begin
 perform public.actor(p_actor,true);
 perform 1 from public.lotes_revision where id=p_lote and cerrado_at is null for update;
 if not found then raise exception 'El lote ya no está abierto'; end if;
 with cambios as (
   update public.ciclos_revision set lote_id=null where lote_id=p_lote and estado='PENDIENTE'
   returning id,plataforma_id,cuenta_id,correo
 )
 insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id,descripcion)
 select plataforma_id,coalesce(cuenta_id,id),p_actor,'LIBERAR_REVISION',p_lote,correo from cambios;
 update public.lotes_revision set cerrado_at=now() where id=p_lote;
 return true;
end $$;

create function public.actualizar_plazos_revision()
returns void language plpgsql set search_path='' as $$
declare lote record; pendientes integer;
begin
 for lote in
   select l.*,p.nombre as plataforma,r.email
   from public.lotes_revision l join public.plataformas p on p.id=l.plataforma_id
   join public.profiles r on r.id=l.revisor_id
   where l.cerrado_at is null and l.asignado_at <= now()-interval '24 hours'
   and (l.asignado_at <= now()-interval '48 hours' or not exists
     (select 1 from public.avisos_revision a where a.lote_id=l.id and a.tipo=24))
   order by l.asignado_at,l.id for update of l skip locked
 loop
   select count(*) into pendientes from public.ciclos_revision where lote_id=lote.id and estado='PENDIENTE';
   if pendientes=0 then continue; end if;
   if lote.asignado_at <= now()-interval '48 hours' then
     insert into public.avisos_revision(lote_id,tipo,destinatario,plataforma,pendientes)
     select lote.id,48,email,lote.plataforma,pendientes from public.profiles where activo and rol='ADMIN'
     union select lote.id,48,lote.email,lote.plataforma,pendientes on conflict do nothing;
     with cambios as (
       update public.ciclos_revision set lote_id=null,atrasada=true where lote_id=lote.id and estado='PENDIENTE'
       returning id,plataforma_id,cuenta_id,correo
     )
     insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id,descripcion)
     select plataforma_id,coalesce(cuenta_id,id),lote.revisor_id,'REVISION_ATRASADA',lote.id,correo from cambios;
     update public.lotes_revision set cerrado_at=now() where id=lote.id;
   else
     insert into public.avisos_revision(lote_id,tipo,destinatario,plataforma,pendientes)
     values(lote.id,24,lote.email,lote.plataforma,pendientes) on conflict do nothing;
   end if;
 end loop;
end $$;

create function public.asignar_revision(p_actor uuid,p_plataforma uuid,p_revisor uuid,p_cantidad integer)
returns uuid language plpgsql set search_path='' as $$
declare ids uuid[]; lote uuid;
begin
 perform public.actor(p_actor,p_actor<>p_revisor);
 perform public.actor(p_revisor);
 if p_cantidad is null or p_cantidad not between 1 and 500 then raise exception 'Cantidad inválida'; end if;
 perform public.actualizar_plazos_revision();
 select array(select id from public.ciclos_revision where plataforma_id=p_plataforma and estado='PENDIENTE' and lote_id is null
   order by cargado_at,id limit p_cantidad for update skip locked) into ids;
 if cardinality(ids)<>p_cantidad then raise exception 'No quedan suficientes cuentas disponibles'; end if;
 insert into public.lotes_revision(plataforma_id,revisor_id,asignado_por,cantidad)
 values(p_plataforma,p_revisor,p_actor,p_cantidad) returning id into lote;
 update public.ciclos_revision set lote_id=lote where id=any(ids);
 insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id,descripcion)
 select plataforma_id,coalesce(cuenta_id,id),p_actor,'ASIGNAR_REVISION',lote,correo from public.ciclos_revision where id=any(ids);
 return lote;
end $$;

create function public.finalizar_revision(p_actor uuid,p_ciclo uuid,p_lote uuid,p_resultado text,p_motivo text,p_detalle text)
returns boolean language plpgsql set search_path='' as $$
declare lote public.lotes_revision; ciclo public.ciclos_revision; cuenta public.cuentas; destino public.estado_cuenta;
begin
 perform public.actor(p_actor);
 select * into lote from public.lotes_revision where id=p_lote for update;
 if not found or lote.revisor_id<>p_actor then raise exception 'La revisión no está asignada a este usuario' using errcode='42501'; end if;
 if lote.cerrado_at is not null or lote.asignado_at <= now()-interval '48 hours' then raise exception 'El apartado ya terminó'; end if;
 select * into ciclo from public.ciclos_revision where id=p_ciclo and lote_id=p_lote and estado='PENDIENTE' for update;
 if not found then raise exception 'La cuenta ya no está pendiente en este lote'; end if;
 if p_resultado='APROBADA' then
   perform pg_advisory_xact_lock(hashtextextended(ciclo.plataforma_id::text || ':' || ciclo.correo,0));
   select * into cuenta from public.cuentas where plataforma_id=ciclo.plataforma_id and correo_normalizado=ciclo.correo for update;
   perform set_config('app.actor',p_actor::text,true);
   perform set_config('app.accion','APROBAR_REVISION',true);
   perform set_config('app.referencia',ciclo.id::text,true);
   if cuenta.id is null then
     insert into public.cuentas(plataforma_id,correo,contrasena_cifrada,proveedor,fecha_vencimiento,fecha_ingreso,created_by)
     values(ciclo.plataforma_id,ciclo.correo,ciclo.contrasena_cifrada,ciclo.proveedor,ciclo.fecha_vencimiento,ciclo.cargado_at,ciclo.cargado_por)
     returning * into cuenta;
   else
     destino := cuenta.estado;
     if cuenta.estado='ARCHIVADA' and ciclo.decision is distinct from 'MANTENER' then
       destino := case when cuenta.fecha_venta is null then 'DISPONIBLE' else 'VENDIDA' end;
     end if;
     update public.cuentas set contrasena_cifrada=ciclo.contrasena_cifrada, proveedor=ciclo.proveedor,
       fecha_vencimiento=ciclo.fecha_vencimiento,fecha_ingreso=ciclo.cargado_at,estado=destino,
       fecha_archivado=case when destino='ARCHIVADA' then cuenta.fecha_archivado end
     where id=cuenta.id;
   end if;
 elsif p_resultado='REPORTADA' then
   if p_motivo is null or p_motivo not in ('SIN SUSCRIPCION','NO ASIGNADA','CONTRASEÑA INCORRECTA','OTRO')
     or (p_motivo='OTRO' and nullif(btrim(p_detalle),'') is null) then raise exception 'Indica el motivo del reporte'; end if;
   insert into public.reportes(ciclo_revision_id,motivo,descripcion,usuario_id) values(ciclo.id,p_motivo,p_detalle,p_actor);
   insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id,descripcion)
   values(ciclo.plataforma_id,coalesce(ciclo.cuenta_id,ciclo.id),p_actor,'REPORTAR_REVISION',ciclo.id,p_motivo);
 else raise exception 'Resultado inválido';
 end if;
 update public.ciclos_revision set estado=p_resultado,contrasena_cifrada=null,finalizado_at=now(),
   cuenta_id=coalesce(cuenta.id,ciclo.cuenta_id) where id=ciclo.id;
 update public.lotes_revision set cerrado_at=now() where id=p_lote
   and not exists(select 1 from public.ciclos_revision where lote_id=p_lote and estado='PENDIENTE');
 return true;
end $$;

create function public.revelar_revision(p_actor uuid,p_ciclo uuid)
returns table(correo text,contrasena_cifrada text,plataforma text) language plpgsql set search_path='' as $$
declare ciclo public.ciclos_revision;
begin
 perform public.actor(p_actor);
 select c.* into ciclo from public.ciclos_revision c join public.lotes_revision l on l.id=c.lote_id
 where c.id=p_ciclo and c.estado='PENDIENTE' and l.revisor_id=p_actor and l.cerrado_at is null
 and l.asignado_at>now()-interval '48 hours' for share of l,c;
 if not found then raise exception 'La cuenta no está asignada a este usuario' using errcode='42501'; end if;
 insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id)
 values(ciclo.plataforma_id,coalesce(ciclo.cuenta_id,ciclo.id),p_actor,'REVELAR_REVISION',ciclo.id);
 return query select ciclo.correo,ciclo.contrasena_cifrada,p.nombre from public.plataformas p where p.id=ciclo.plataforma_id;
end $$;

create function public.reservar_avisos_revision()
returns setof public.avisos_revision language sql set search_path='' as $$
 update public.avisos_revision set reservado_at=now()
 where id in (select id from public.avisos_revision where enviado_at is null
 and (reservado_at is null or reservado_at<now()-interval '15 minutes')
 order by creado_at,id limit 30 for update skip locked)
 returning *;
$$;

create function public.resumen_revision() returns jsonb language sql stable set search_path='' as $$
 with conteos as (
   select plataforma_id,count(*) filter(where estado='PENDIENTE' and lote_id is null) disponibles,
   count(*) filter(where estado='PENDIENTE' and lote_id is not null) apartadas,
   count(*) filter(where estado='APROBADA') aprobadas,count(*) filter(where estado='REPORTADA') reportadas
   from public.ciclos_revision group by plataforma_id
 ), plataformas as (
   select p.id,p.nombre,p.color,coalesce(c.disponibles,0) disponibles,coalesce(c.apartadas,0) apartadas,
   coalesce(c.aprobadas,0) aprobadas,coalesce(c.reportadas,0) reportadas
   from public.plataformas p left join conteos c on c.plataforma_id=p.id
   where p.activa or c.plataforma_id is not null order by p.orden,p.nombre
 ), lotes as (
   select l.id,l.plataforma_id,l.revisor_id,r.nombre revisor,l.cantidad,l.asignado_at,
   (select count(*) from public.ciclos_revision c where c.lote_id=l.id and c.estado='PENDIENTE') pendientes
   from public.lotes_revision l join public.profiles r on r.id=l.revisor_id
   where l.cerrado_at is null order by l.asignado_at,l.id
 )
 select jsonb_build_object('platforms',coalesce((select jsonb_agg(plataformas) from plataformas),'[]'),
 'lots',coalesce((select jsonb_agg(lotes) from lotes),'[]'));
$$;

create view public.vencimientos_revision with(security_invoker=true) as
 select c.id,c.plataforma_id,p.nombre plataforma,c.correo,c.proveedor,c.fecha_ingreso cargado_at,
 c.fecha_vencimiento,c.estado::text estado from public.cuentas c
 join public.plataformas p on p.id=c.plataforma_id
 where c.fecha_vencimiento is not null and c.estado<>'ARCHIVADA'
 union all
 select c.id,c.plataforma_id,p.nombre,c.correo,c.proveedor,c.cargado_at,c.fecha_vencimiento,'PENDIENTE'
 from public.ciclos_revision c join public.plataformas p on p.id=c.plataforma_id where c.estado='PENDIENTE';
revoke all on public.vencimientos_revision from anon,authenticated;
grant select on public.vencimientos_revision to service_role;
revoke execute on function public.resumen_revision() from public,anon,authenticated;
grant execute on function public.resumen_revision() to service_role;

create function public.proveedores_revision() returns setof text language sql stable set search_path='' as $$
 select proveedor from public.ciclos_revision where proveedor is not null
 union select proveedor from public.cuentas where proveedor is not null
 order by 1;
$$;
revoke execute on function public.proveedores_revision() from public,anon,authenticated;
grant execute on function public.proveedores_revision() to service_role;

create function public.identificar_ciclos_revision(p_plataforma uuid,p_correos text[])
returns table(correo text,pendiente boolean) language sql stable set search_path='' as $$
 select c.correo,bool_or(c.estado='PENDIENTE') from public.ciclos_revision c
 where c.plataforma_id=p_plataforma and c.correo=any(p_correos) group by c.correo;
$$;
revoke execute on function public.identificar_ciclos_revision(uuid,text[]) from public,anon,authenticated;
grant execute on function public.identificar_ciclos_revision(uuid,text[]) to service_role;

create function public.proteger_cuenta_en_revision() returns trigger language plpgsql set search_path='' as $$
begin
 if (tg_op='DELETE' or lower(btrim(new.correo)) is distinct from old.correo_normalizado)
 and exists(select 1 from public.ciclos_revision where cuenta_id=old.id and estado='PENDIENTE') then
   raise exception 'No puedes cambiar el correo ni eliminar una cuenta con una renovación pendiente';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger proteger_cuenta_en_revision before update of correo or delete on public.cuentas
 for each row execute function public.proteger_cuenta_en_revision();
create index ciclos_cuenta_pendiente on public.ciclos_revision(cuenta_id) where estado='PENDIENTE';

create function public.editar_cuenta_revision(p_actor uuid,p_id uuid,p_datos jsonb)
returns uuid language plpgsql set search_path='' as $$
declare actual uuid;
begin
 perform public.actor(p_actor,true);
 perform set_config('app.actor',p_actor::text,true);
 perform set_config('app.accion','EDICION',true);
 update public.cuentas set correo=coalesce(p_datos->>'correo',correo),
 contrasena_cifrada=coalesce(p_datos->>'contrasena_cifrada',contrasena_cifrada),
 proveedor=case when p_datos ? 'proveedor' then nullif(btrim(p_datos->>'proveedor'),'') else proveedor end
 where id=p_id and estado='DISPONIBLE' returning id into actual;
 if not found then raise exception 'La cuenta no está disponible para editar'; end if;
 return actual;
end $$;
revoke execute on function public.editar_cuenta_revision(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.editar_cuenta_revision(uuid,uuid,jsonb) to service_role;

create function public.resolver_reporte_revision(p_actor uuid,p_id uuid,p_accion text,p_descripcion text)
returns public.reportes language plpgsql set search_path='' as $$
declare r public.reportes;
begin
 perform public.actor(p_actor,true);
 if p_accion not in ('REVISION','RESOLVER') then raise exception 'Un reporte de revisión no admite reemplazos'; end if;
 update public.reportes set estado=case when p_accion='RESOLVER' then 'RESUELTO' else 'EN_REVISION' end,
 fecha_resolucion=case when p_accion='RESOLVER' then now() end,
 descripcion=coalesce(p_descripcion,descripcion)
 where id=p_id and ciclo_revision_id is not null and estado<>'RESUELTO' returning * into r;
 if not found then raise exception 'El reporte no está abierto'; end if;
 insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id,descripcion)
 select plataforma_id,coalesce(cuenta_id,id),p_actor,p_accion,r.id,correo from public.ciclos_revision where id=r.ciclo_revision_id;
 return r;
end $$;

revoke execute on function public.cargar_revision(uuid,uuid,integer,jsonb), public.liberar_revision(uuid,uuid),
 public.actualizar_plazos_revision(),public.asignar_revision(uuid,uuid,uuid,integer),public.finalizar_revision(uuid,uuid,uuid,text,text,text),
 public.revelar_revision(uuid,uuid),public.reservar_avisos_revision(),public.resolver_reporte_revision(uuid,uuid,text,text)
 from public,anon,authenticated;
grant execute on function public.cargar_revision(uuid,uuid,integer,jsonb), public.liberar_revision(uuid,uuid),
 public.actualizar_plazos_revision(),public.asignar_revision(uuid,uuid,uuid,integer),public.finalizar_revision(uuid,uuid,uuid,text,text,text),
 public.revelar_revision(uuid,uuid),public.reservar_avisos_revision(),public.resolver_reporte_revision(uuid,uuid,text,text)
 to service_role;
