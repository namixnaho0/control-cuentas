"use client";
import { useState } from "react";
import { Copy, Download, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/hooks/api";
import { Button } from "@/components/ui/button";
import type { Secret } from "@/types/data";

function format(rows: Secret[]) {
  const title = `${rows[0].plataforma.toLocaleUpperCase("es-MX")}${rows[0].perfil == null ? " COMPLETA" : ""}`;
  return `${title}\n\n${rows.map((row) => {
    const profile = row.perfil == null ? "" : `Perfil ${String(row.perfil).padStart(2, "0")}\n`;
    return `${profile}Correo: ${row.correo}\nPass: ${row.contrasena}`;
  }).join("\n\n")}`;
}

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); toast.success("Texto copiado"); }
  catch { toast.error("El navegador no permitió copiar."); }
}

export function Secrets({ endpoint, label = "Revelar credenciales" }: { endpoint: string; label?: string }) {
  const [rows, setRows] = useState<Secret[]>([]);
  const [busy, setBusy] = useState(false);
  async function reveal() {
    setBusy(true);
    try { setRows(await api<Secret[]>(endpoint, "POST")); }
    catch (error) { toast.error((error as Error).message); }
    finally { setBusy(false); }
  }
  return rows.length ? <section className="secret">
    <div className="actions"><Button variant="outline" onClick={() => setRows([])}><EyeOff size={16} />Ocultar</Button>
      <Button onClick={() => void copy(format(rows))}><Copy size={16} />Copiar todo</Button>
      <Button variant="outline" onClick={() => {
        const url = URL.createObjectURL(new Blob([format(rows)], { type: "text/plain;charset=utf-8" }));
        const anchor = document.createElement("a");
        anchor.href = url; anchor.download = "cuentas.txt"; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}><Download size={16} />Descargar TXT</Button></div>
    {rows.map((row) => <div className="secret-row" key={`${row.correo}:${row.perfil ?? "completa"}`}>
      <pre>{format([row])}</pre><Button variant="outline" onClick={() => void copy(format([row]))}>{row.perfil == null ? "Copiar cuenta" : "Copiar perfil"}</Button>
    </div>)}
  </section> : <Button variant="outline" disabled={busy} onClick={() => void reveal()}><Eye size={16} />{busy ? "Consultando…" : label}</Button>;
}
