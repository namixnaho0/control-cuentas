"use client";
import { useDeferredValue, useState } from "react";
import { ArrowDownUp, CalendarDays, CircleCheck, Copy, Eye, EyeOff, Layers3, Lock, MoreHorizontal, Pencil, Search, ShoppingCart, Trash2, TriangleAlert, UserRound } from "lucide-react";
import { toast } from "sonner";
import { api,useApi } from "@/hooks/api";
import { Button } from "@/components/ui/button";
import { Empty,Failure,Pagination,Pending } from "@/components/shared/states";
import { states } from "@/lib/validations/schemas";
import { calendarDate,mexicoDay,stateLabel } from "@/lib/utils/format";
import type { Account,Page,Platform,Secret } from "@/types/data";
import "./inventory-table.css";

export type InventoryRow=Account & {panel:string|null;capacidad:number;vendidos:number[];reportados:number[];perfiles_libres:number;completa_disponible:boolean;completa_vendida:boolean;completa_entrega_id:string|null;completamente_vendida:boolean;eliminable:boolean};
const cards=[
  ["total","Total de cuentas",Layers3,"neutral"],["completas","Completas disponibles",CircleCheck,"green"],
  ["perfiles","Perfiles disponibles",UserRound,"green"],["vendidos","Perfiles vendidos",UserRound,"red"],
  ["ventas","Completas vendidas",Layers3,"purple"],["reportadas","Reportadas",TriangleAlert,"yellow"],["vencen","Por vencer",CalendarDays,"neutral"],
] as const;
type Metric=typeof cards[number][0];
type Stats=Record<Metric,number>&{proveedores:string[];paneles:string[]};
type Action=(mode:"detail"|"edit"|"report"|"sell"|"sale"|"delete",row:InventoryRow,profile?:number|null)=>void;
const salesStates=["DISPONIBLE","VENDIDA"];
async function copy(value:string) {
  try { await navigator.clipboard.writeText(value); toast.success("Copiado"); }
  catch { toast.error("No se pudo copiar al portapapeles."); }
}

export function InventoryTable({platform,admin,reveal,action}:{platform:Platform;admin:boolean;reveal:boolean;action:Action}) {
  const [metric,setMetric]=useState<Metric>("total");
  const [filters,setFilters]=useState({q:"",proveedor:"",panel:"",estado:"",vence:""});
  const [sort,setSort]=useState({key:"fecha_ingreso",asc:false});
  const [page,setPage]=useState(1);
  const [selection,setSelection]=useState<string[]>([]);
  const q=useDeferredValue(filters.q.trim());
  const base=new URLSearchParams({plataforma_id:platform.id});
  const params=new URLSearchParams({...Object.fromEntries(base),indicador:metric,orden:sort.key,asc:sort.asc?"1":"0",page:String(page)});
  for(const [key,value] of Object.entries({...filters,q})) if(value) params.set(key,value);
  const metrics=useApi<Stats>(`inventario/metricas?${base}`);
  const rows=useApi<Page<InventoryRow>>(`inventario?${params}`);
  const entries=rows.data?.items??[];
  const all=entries.length>0&&entries.every(row=>selection.includes(row.id));
  const markAll=()=>setSelection(all?[]:entries.map(row=>row.id));
  function filter(key:keyof typeof filters,value:string) {
    setFilters(current=>({...current,[key]:value})); setPage(1); setSelection([]);
  }
  function order(key:string) {setSort(current=>({key,asc:current.key===key?!current.asc:true}));setPage(1);setSelection([]);}
  const sortButton=(label:string,key:string)=><button type="button" onClick={()=>order(key)} title={`Ordenar por ${label}: ${sort.key===key&&sort.asc?"descendente":"ascendente"}`}>{label}<ArrowDownUp size={12} aria-hidden="true"/></button>;
  return <>
    {metrics.error ? <Failure error={metrics.error} retry={()=>void metrics.refetch()}/> : <section className="inv-metrics" aria-label="Indicadores de plataforma">
      {cards.map(([key,label,Icon,tone])=><button key={key} type="button" data-tone={tone} aria-pressed={metric===key} onClick={()=>{setMetric(metric===key?"total":key);setPage(1);setSelection([]);}}>
        <Icon size={19} aria-hidden="true"/><span>{label}<strong>{metrics.data?.[key]??"—"}</strong></span>
      </button>)}
    </section>}
    <div className="inv-filters">
      <label className="inv-search"><span className="sr-only">Buscar por correo</span><Search size={17}/><input type="search" placeholder="Buscar por correo…" value={filters.q} onChange={event=>filter("q",event.target.value)}/></label>
      <label>Proveedor<select value={filters.proveedor} onChange={event=>filter("proveedor",event.target.value)}><option value="">Todos</option><option value="__sin__">Sin proveedor</option>{metrics.data?.proveedores.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Panel<select value={filters.panel} onChange={event=>filter("panel",event.target.value)}><option value="">Todos</option><option value="__sin__">Sin panel</option>{metrics.data?.paneles.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Disponibilidad<select value={filters.estado} onChange={event=>filter("estado",event.target.value)}><option value="">Todas</option>{states.map(value=><option key={value} value={value}>{stateLabel(value)}</option>)}</select></label>
      <label>Vencimiento<select value={filters.vence} onChange={event=>filter("vence",event.target.value)}><option value="">Todos</option><option value="pronto">Próximos 7 días</option><option value="vencida">Vencidas</option><option value="vigente">Vigentes</option><option value="sin">Sin fecha</option></select></label>
      <Button variant="outline" onClick={()=>{setFilters({q:"",proveedor:"",panel:"",estado:"",vence:""});setMetric("total");setSelection([]);setPage(1);}}>Limpiar</Button>
    </div>
    {rows.error?<Failure error={rows.error} retry={()=>void rows.refetch()}/>:!rows.data?<Pending/>:<>
      <div className="inv-results"><p role="status">{rows.data.total} cuentas (de {metrics.data?.total??"—"}){selection.length>0&&` · ${selection.length} seleccionadas`}</p>
        <div className="actions">{admin&&<a className="text-link" href={`/api/exportaciones?${new URLSearchParams({plataforma_id:platform.id,page:String(page),q,...(filters.estado&&{estado:filters.estado})})}`}>Exportar CSV general</a>}
          <label className="check"><input type="checkbox" checked={all} disabled={!entries.length} onChange={markAll}/>Seleccionar múltiples</label></div>
      </div>
      {entries.length?<div className="inv-scroll" tabIndex={0} aria-label="Tabla de inventario"><table className="inv-table">
        <thead><tr><th><input type="checkbox" aria-label="Seleccionar página" checked={all} onChange={markAll}/></th><th>{sortButton("Correo de la cuenta","correo")}</th><th>Panel</th>
          <th>{sortButton("Ingreso","fecha_ingreso")}</th><th>{sortButton("Vencimiento","fecha_vencimiento")}</th><th>{sortButton("Días","fecha_vencimiento")}</th><th>Perfiles</th><th>Acciones</th></tr></thead>
        <tbody>{entries.map(row=><InventoryLine key={row.id} row={row} platform={platform} admin={admin} reveal={reveal} action={action} checked={selection.includes(row.id)}
          toggle={()=>setSelection(current=>current.includes(row.id)?current.filter(id=>id!==row.id):[...current,row.id])}/>)}</tbody>
      </table></div>:<Empty text="No hay cuentas con estos filtros."/>}
      <Pagination {...rows.data} change={value=>{setPage(value);setSelection([]);}}/>
    </>}
  </>;
}

function InventoryLine({row,platform,admin,reveal,action,checked,toggle}:{row:InventoryRow;platform:Platform;admin:boolean;reveal:boolean;action:Action;checked:boolean;toggle:()=>void}) {
  const [secret,setSecret]=useState<string|null>(null);
  const [loading,setLoading]=useState(false);
  async function revealPassword(copyOnly=false) {
    if(secret!==null) {if(copyOnly) await copy(secret); else setSecret(null);return;}
    setLoading(true);
    try {
      const [credential]=await api<Secret[]>(`cuentas/${row.id}/revelar`,"POST");
      if(copyOnly) await copy(credential.contrasena);else setSecret(credential.contrasena);
    } catch(error) {toast.error((error as Error).message);}
    finally {setLoading(false);}
  }
  const days=row.fecha_vencimiento?(Date.parse(row.fecha_vencimiento)-Date.parse(mexicoDay()))/86400000:null;
  const sold=new Set(row.vendidos);const reported=new Set(row.reportados);
  const canReport=salesStates.includes(row.estado);
  const baseEditable=platform.activa&&salesStates.includes(row.estado)&&reported.size===0;
  const completeEditable=baseEditable&&row.completa_vendida&&Boolean(row.completa_entrega_id);
  const profileEditableBase=baseEditable&&!row.completa_vendida;
  const next=Array.from({length:row.capacidad},(_,i)=>i+1).find(n=>!sold.has(n)&&!reported.has(n));
  return <tr data-selected={checked}>
    <td className="inv-check"><input type="checkbox" checked={checked} onChange={toggle} aria-label={`Seleccionar ${row.correo}`}/></td>
    <td className="inv-identity"><strong>{row.correo}</strong><div className="inv-credentials"><Lock size={12}/><code>{secret??"••••••••"}</code>
      {reveal&&<button type="button" title={secret===null?"Mostrar contraseña":"Ocultar contraseña"} aria-label={secret===null?"Mostrar contraseña":"Ocultar contraseña"} disabled={loading} onClick={()=>void revealPassword()}>{secret===null?<Eye size={14}/>:<EyeOff size={14}/>}</button>}
      <button type="button" title="Copiar correo" aria-label="Copiar correo" onClick={()=>void copy(row.correo)}><Copy size={13}/></button>
      {reveal&&<button type="button" title="Copiar contraseña" aria-label="Copiar contraseña" disabled={loading} onClick={()=>void revealPassword(true)}><Copy size={13}/><Lock size={8}/></button>}
    </div></td>
    <td className="inv-meta">{row.panel||"Sin panel"}</td>
    <td className="inv-meta">{calendarDate(row.fecha_ingreso.slice(0,10))}</td><td className="inv-meta">{row.fecha_vencimiento?calendarDate(row.fecha_vencimiento):"—"}</td>
    <td className="inv-days"><span className="inv-tag" data-tone={days===null?"neutral":days<0?"red":days<=7?"yellow":"green"}>{days===null?"—":`${days} d`}</span></td>
    <td className="inv-profile-cell"><div className="inv-profiles">{Array.from({length:row.capacidad},(_,i)=>{
      const n=i+1;
      const state=reported.has(n)?"Reportado":sold.has(n)||row.completa_vendida?"Vendido":row.estado==="DISPONIBLE"&&platform.activa?"Disponible":"Bloqueado";
      const available=state==="Disponible";
      const editable=state==="Vendido"&&profileEditableBase;
      return <button key={n} type="button" data-profile-state={state} data-next={available&&n===next} data-editable={editable}
        title={`Perfil ${n} · ${state}${editable?" · Editar venta":""}`} aria-label={`Perfil ${n}: ${state}${editable?" · Editar venta":""}`} disabled={!available&&!editable}
        onClick={()=>editable?action("sale",row,n):action("sell",row,n)}><UserRound size={11} aria-hidden="true"/>{n}</button>;
    })}</div></td>
    <td className="inv-actions"><div className="actions">
      {admin&&row.estado==="DISPONIBLE"&&<button type="button" title="Editar cuenta" aria-label="Editar cuenta" onClick={()=>action("edit",row)}><Pencil size={15}/></button>}
      {admin&&row.eliminable&&<button type="button" className="inv-delete-account" title="Eliminar cuenta" aria-label="Eliminar cuenta" onClick={()=>action("delete",row)}><Trash2 size={15} aria-hidden="true"/></button>}
      {row.completa_disponible&&<button type="button" className="inv-sell-complete" title="Vender cuenta completa con todos los perfiles" onClick={()=>action("sell",row)}><ShoppingCart size={15} aria-hidden="true"/>Vender completa</button>}
      {completeEditable&&<button type="button" className="inv-edit-sale" title="Editar venta completa" onClick={()=>action("sale",row)}><Pencil size={14} aria-hidden="true"/>Editar venta</button>}
      {canReport&&<button type="button" title="Reportar cuenta" aria-label="Reportar cuenta" onClick={()=>action("report",row)}><TriangleAlert size={15}/></button>}
      <button type="button" title="Más opciones" aria-label="Más opciones" onClick={()=>action("detail",row)}><MoreHorizontal size={16}/></button>
    </div></td>
  </tr>;
}
