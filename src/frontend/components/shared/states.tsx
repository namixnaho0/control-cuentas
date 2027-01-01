"use client";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function Pending() {
  return <div className="skeletons" role="status" aria-label="Cargando"><i /><i /><i /></div>;
}
export function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return <div className="empty" role="alert"><p>{error.message}</p><Button variant="outline" onClick={retry}>Reintentar</Button></div>;
}
export function Empty({ text = "No hay registros con estos filtros." }: { text?: string }) {
  return <div className="empty">{text}</div>;
}
export function Pagination({ page, total, limit, change }: { page: number; total: number; limit: number; change: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / limit));
  return <nav className="pagination" aria-label="Paginación">
    <span>Página {page} de {last} · {total} registros</span>
    <div className="actions"><Button variant="outline" aria-label="Página anterior" disabled={page <= 1} onClick={() => change(page - 1)}><ChevronLeft size={17} /></Button>
    <Button variant="outline" aria-label="Página siguiente" disabled={page >= last} onClick={() => change(page + 1)}><ChevronRight size={17} /></Button></div>
  </nav>;
}
