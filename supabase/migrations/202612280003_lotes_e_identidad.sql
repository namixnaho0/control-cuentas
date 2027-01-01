begin;

alter table public.movimientos add column correo_anterior text, add column correo_nuevo text;
alter table public.reportes add column correo_reportado text, add column reemplazo_en_registro boolean not null default false,
 add constraint reporte_reemplazo_en_registro check(not reemplazo_en_registro or (cuenta_reemplazo_id is not null and estado='RESUELTO'));
alter table public.reportes drop constraint reportes_cuenta_reemplazo_id_key;
create unique index reporte_reemplazo_stock_unico on public.reportes(cuenta_reemplazo_id) where not reemplazo_en_registro;
create index reportes_por_reemplazo on public.reportes(cuenta_reemplazo_id) where cuenta_reemplazo_id is not null;
create index movimientos_por_cuenta on public.movimientos(cuenta_id,created_at desc,id);
create index movimientos_referencia on public.movimientos(referencia_id) where referencia_id is not null;
create index ciclos_cuenta_historial on public.ciclos_revision(cuenta_id,cargado_at) where cuenta_id is not null;

update public.reportes r set correo_reportado=coalesce(
  (select correo from public.ciclos_revision where id=r.ciclo_revision_id),
  (select correo from public.cuentas where id=r.cuenta_id)
);

create function public.registrar_correo_reportado() returns trigger language plpgsql set search_path='' as $$
begin
 if new.ciclo_revision_id is not null then
   select correo into new.correo_reportado from public.ciclos_revision where id=new.ciclo_revision_id;
 else
   select correo into new.correo_reportado from public.cuentas where id=new.cuenta_id;
 end if;
 return new;
end $$;
create trigger reportes_correo before insert on public.reportes
 for each row execute function public.registrar_correo_reportado();

create or replace function public.auditar_cuenta() returns trigger language plpgsql set search_path='' as $$
declare
 usuario uuid := current_setting('app.actor')::uuid;
 cuenta public.cuentas := case when tg_op='DELETE' then old else new end;
begin
 insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,estado_anterior,estado_nuevo,referencia_id,correo_anterior,correo_nuevo)
 values(cuenta.plataforma_id,cuenta.id,usuario,
 coalesce(nullif(current_setting('app.accion',true),''),case tg_op when 'INSERT' then 'ALTA' when 'DELETE' then 'ELIMINACION' else 'EDICION' end),
 old.estado,new.estado,nullif(current_setting('app.referencia',true),'')::uuid,
 case when old.correo is distinct from new.correo then old.correo end,
 case when old.correo is distinct from new.correo then new.correo end);
 return null;
end $$;

create function public.finalizar_seleccion_revision(p_actor uuid,p_lote uuid,p_ciclos uuid[],p_resultado text,p_motivo text,p_detalle text)
returns integer language plpgsql set search_path='' as $$
declare ciclo uuid;
begin
 perform public.actor(p_actor);
 if p_ciclos is null or cardinality(p_ciclos) not between 1 and 500 or
   cardinality(p_ciclos)<>(select count(distinct id) from unnest(p_ciclos) id) then
   raise exception 'Selecciona entre 1 y 500 cuentas distintas del lote';
 end if;
 -- Todos los resultados se guardan juntos. Si una cuenta ya no pertenece al lote, no se cambia ninguna.
 for ciclo in select unnest(p_ciclos) order by 1 loop
   perform public.finalizar_revision(p_actor,ciclo,p_lote,p_resultado,p_motivo,p_detalle);
 end loop;
 return cardinality(p_ciclos);
end $$;

create function public.reemplazar_identidad_reportada(p_actor uuid,p_reporte uuid,p_correo text,p_cifrada text)
returns public.reportes language plpgsql set search_path='' as $$
declare r public.reportes; ciclo public.ciclos_revision; anterior public.cuentas; actual public.cuentas;
 plataforma uuid; correo_previo text; nuevo text := lower(btrim(p_correo)); destino public.estado_cuenta; llave text;
begin
 perform public.actor(p_actor,true);
 if nullif(nuevo,'') is null or nullif(p_cifrada,'') is null then raise exception 'Escribe el correo nuevo y su contraseña'; end if;
 select * into r from public.reportes where id=p_reporte and estado<>'RESUELTO' for update;
 if not found then raise exception 'El reporte ya no está abierto'; end if;
 if r.ciclo_revision_id is not null then
   select * into ciclo from public.ciclos_revision where id=r.ciclo_revision_id;
   select * into anterior from public.cuentas where id=ciclo.cuenta_id;
   plataforma:=ciclo.plataforma_id;
   correo_previo:=ciclo.correo;
 else
   select * into anterior from public.cuentas where id=r.cuenta_id;
   if anterior.id is null or not exists (
     select 1 from public.ciclos_revision where cuenta_id=anterior.id and renovacion and estado='APROBADA'
   ) then raise exception 'Este reporte admite reemplazo desde stock, no cambio de correo'; end if;
   plataforma:=anterior.plataforma_id;
   correo_previo:=coalesce(r.correo_reportado,anterior.correo_normalizado);
 end if;
 if nuevo=lower(btrim(correo_previo)) then raise exception 'El correo nuevo debe ser distinto al reportado'; end if;

 -- Comparte el candado con las cargas para que un correo no entre simultáneamente como reemplazo y como alta.
 for llave in select distinct item from unnest(array[lower(btrim(correo_previo)),nuevo]) item order by 1 loop
   perform pg_advisory_xact_lock(hashtextextended(plataforma::text || ':' || llave,0));
 end loop;
 if anterior.id is not null then
   select * into actual from public.cuentas where id=anterior.id for update;
   if actual.id is null or actual.correo_normalizado<>lower(btrim(correo_previo))
     or (ciclo.id is not null and actual.fecha_ingreso>ciclo.cargado_at) then
     raise exception 'Este registro cambió después del reporte. Consulta su historial antes de reemplazarlo';
   end if;
 elsif exists(select 1 from public.cuentas where plataforma_id=plataforma and correo_normalizado=lower(btrim(correo_previo))) then
   raise exception 'Ya existe una cuenta para el correo reportado. Consulta su historial';
 end if;
 if exists(select 1 from public.ciclos_revision c where c.plataforma_id=plataforma and
   (c.correo in (lower(btrim(correo_previo)),nuevo) or c.cuenta_id=actual.id)
   and (c.estado='PENDIENTE' or (ciclo.id is not null and c.id<>ciclo.id and
     (c.correo=lower(btrim(correo_previo)) or c.cuenta_id=actual.id) and c.cargado_at>ciclo.cargado_at))) then
   raise exception 'Hay una revisión pendiente o más reciente para uno de los correos';
 end if;
 if exists(select 1 from public.cuentas where plataforma_id=plataforma and correo_normalizado=nuevo) then
   raise exception 'El correo nuevo ya pertenece a otra cuenta de esta plataforma';
 end if;
 if actual.estado='REEMPLAZADA' then raise exception 'La cuenta ya fue sustituida en una entrega'; end if;

 perform set_config('app.actor',p_actor::text,true);
 perform set_config('app.accion','REEMPLAZAR_CORREO',true);
 perform set_config('app.referencia',r.id::text,true);
 if actual.id is null then
   insert into public.cuentas(plataforma_id,correo,contrasena_cifrada,proveedor,fecha_ingreso,fecha_vencimiento,created_by)
     values(plataforma,nuevo,p_cifrada,ciclo.proveedor,ciclo.cargado_at,ciclo.fecha_vencimiento,ciclo.cargado_por)
     returning * into actual;
 else
   destino:=actual.estado;
   if ciclo.id is null then destino:='VENDIDA';
   elsif actual.estado='ARCHIVADA' and ciclo.decision='RETIRAR' then
     destino:=case when actual.fecha_venta is null then 'DISPONIBLE' else 'VENDIDA' end;
   end if;
   update public.cuentas set correo=nuevo,contrasena_cifrada=p_cifrada,estado=destino,
     proveedor=case when ciclo.id is null then actual.proveedor else ciclo.proveedor end,
     fecha_ingreso=coalesce(ciclo.cargado_at,actual.fecha_ingreso),
     fecha_vencimiento=coalesce(ciclo.fecha_vencimiento,actual.fecha_vencimiento),
     fecha_archivado=case when destino='ARCHIVADA' then actual.fecha_archivado end
   where id=actual.id returning * into actual;
 end if;
 if ciclo.id is not null then update public.ciclos_revision set cuenta_id=actual.id where id=ciclo.id; end if;
 -- Para una primera alta, también conserva como antecedente el correo que falló en la revisión.
 update public.movimientos set correo_anterior=coalesce(movimientos.correo_anterior,correo_previo)
 where referencia_id=r.id and tipo_movimiento='REEMPLAZAR_CORREO' and cuenta_id=actual.id;
 update public.reportes set estado='RESUELTO',fecha_resolucion=now(),cuenta_reemplazo_id=actual.id,reemplazo_en_registro=true
 where id=r.id returning * into r;
 insert into public.stock_eventos(plataforma_id) values(plataforma)
 on conflict(plataforma_id) do update set actualizado=clock_timestamp();
 return r;
end $$;

create function public.historial_cuenta(p_actor uuid,p_cuenta uuid)
returns setof public.movimientos language plpgsql stable set search_path='' as $$
declare usuario public.profiles;
begin
 usuario:=public.actor(p_actor);
 return query select m.* from public.movimientos m
 where (usuario.rol='ADMIN' or m.usuario_id=p_actor)
 and (m.cuenta_id=p_cuenta or exists(select 1 from public.ciclos_revision c
   where c.cuenta_id=p_cuenta and c.id in (m.cuenta_id,m.referencia_id)));
end $$;

revoke execute on function public.finalizar_seleccion_revision(uuid,uuid,uuid[],text,text,text),
 public.reemplazar_identidad_reportada(uuid,uuid,text,text),public.historial_cuenta(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finalizar_seleccion_revision(uuid,uuid,uuid[],text,text,text),
 public.reemplazar_identidad_reportada(uuid,uuid,text,text),public.historial_cuenta(uuid,uuid) to service_role;

commit;
