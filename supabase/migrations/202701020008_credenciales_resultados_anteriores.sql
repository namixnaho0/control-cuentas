begin;

-- Solo se recupera la credencial cuando la cuenta sigue vinculada a esa misma aprobación.
update public.ciclos_revision c set contrasena_resultado_cifrada=a.contrasena_cifrada
from public.cuentas a
where c.estado='APROBADA' and c.contrasena_resultado_cifrada is null
  and c.cuenta_id=a.id and c.plataforma_id=a.plataforma_id
  and c.correo=a.correo_normalizado and c.cargado_at=a.fecha_ingreso;

create function public.registrar_contrasena_resultado_revision(p_actor uuid,p_ciclo uuid,p_cifrada text)
returns uuid language plpgsql set search_path='' as $$
declare ciclo public.ciclos_revision;
begin
 perform public.actor(p_actor);
 if nullif(p_cifrada,'') is null then raise exception 'Indica la contraseña'; end if;
 update public.ciclos_revision c set contrasena_resultado_cifrada=p_cifrada
 from public.lotes_revision l where c.id=p_ciclo and c.lote_id=l.id and l.revisor_id=p_actor
   and c.estado in ('APROBADA','REPORTADA') and c.contrasena_resultado_cifrada is null
 returning c.* into ciclo;
 if not found then raise exception 'El resultado ya tiene contraseña o no está asignado a este usuario'; end if;
 insert into public.movimientos(plataforma_id,cuenta_id,usuario_id,tipo_movimiento,referencia_id,descripcion,correo_nuevo)
 values(ciclo.plataforma_id,coalesce(ciclo.cuenta_id,ciclo.id),p_actor,'EDITAR_CONTRASENA_REVISION',ciclo.id,
   'Contraseña registrada en un resultado anterior',ciclo.correo);
 return ciclo.id;
end $$;

revoke all on function public.registrar_contrasena_resultado_revision(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.registrar_contrasena_resultado_revision(uuid,uuid,text) to service_role;
notify pgrst, 'reload schema';
commit;
