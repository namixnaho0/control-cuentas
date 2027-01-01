import Papa from "papaparse";
import { account } from "@/lib/validations/schemas";

export function parseText(text: string, csv = false) {
  if (csv) {
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
    if (parsed.errors.length) throw new Error("El CSV contiene filas mal formadas.");
    return parsed.data;
  }
  return text.split(/\r?\n/).filter((line) => line.trim()).map((line) => {
    const index = line.includes("\t") ? line.indexOf("\t") : line.indexOf(":");
    return index < 0 ? [line] : [line.slice(0, index), line.slice(index + 1)];
  });
}

type PreviewRow = { index: number; correo: string; estado: "Inválida" | "Duplicada" | "Válida" };
export function previewRows(input: unknown[][], existing: string[] = []) {
  const seen = new Set(existing);
  return input.flatMap<PreviewRow>((row, index) => {
    const correo = String(row[0] ?? "").trim().toLowerCase();
    if (index === 0 && /^(correo|email|e-mail)$/.test(correo)) return [];
    const result = account.safeParse({ correo, contrasena: row[1] });
    if (!result.success || row.length !== 2) return [{ index: index + 1, correo, estado: "Inválida" as const }];
    if (seen.has(correo)) return [{ index: index + 1, correo, estado: "Duplicada" as const }];
    seen.add(correo);
    return [{ index: index + 1, correo, estado: "Válida" as const }];
  });
}
