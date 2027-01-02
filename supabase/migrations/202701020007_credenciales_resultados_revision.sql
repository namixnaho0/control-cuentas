begin;

alter table public.ciclos_revision add column contrasena_resultado_cifrada text;

create function public.conservar_contrasena_resultado() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.estado='PENDIENTE' and new.estado in ('APROBADA','REPORTADA') then
   new.contrasena_resultado_cifrada:=old.contrasena_cifrada;
 end if;
 return new;
end $$;

create trigger conservar_contrasena_resultado before update of estado on public.ciclos_revision
 for each row execute function public.conservar_contrasena_resultado();

create function public.revelar_resultados_revision(p_actor uuid,p_ciclos uuid[])
returns table(id uuid,contrasena_cifrada text) language plpgsql set search_path='' as $$
begin
 perform public.actor(p_actor);
 if cardinality(p_ciclos)>10 then raise exception 'La página admite hasta diez credenciales'; end if;

 return query
 with resultados as materialized (
   select c.id,c.cuenta_id,c.plataforma_id,c.correo,c.contrasena_resultado_cifrada
   from public.ciclos_revision c join public.lotes_revision l on l.id=c.lote_id
   where l.revisor_id=p_actor and c.id=any(p_ciclos)
     and c.estado in ('APROBADA','REPORTADA') and c.contrasena_resultado_cifrada is not null
   for share of c,l
 ), auditoria as (
   insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id,correo_nuevo)
   select r.plataforma_id,coalesce(r.cuenta_id,r.id),p_actor,'REVELAR_REVISION',r.id,r.correo from resultados r
 )
 select r.id,r.contrasena_resultado_cifrada from resultados r;
end $$;

revoke all on function public.conservar_contrasena_resultado(),public.revelar_resultados_revision(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.revelar_resultados_revision(uuid,uuid[]) to service_role;
notify pgrst, 'reload schema';
commit;
