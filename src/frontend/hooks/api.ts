"use client";
import { useQuery } from "@tanstack/react-query";

export async function api<T>(path: string, method = "GET", body?: object): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(`/api/${path}`, {
    method, cache: "no-store",
    ...(body && { body: form ? body : JSON.stringify(body), headers: form ? undefined : { "Content-Type": "application/json" } }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "No se pudo conectar con el servidor.");
  return result;
}

export function useApi<T>(path: string, enabled = true, refetchInterval?: number) {
  return useQuery({ queryKey: [path], queryFn: () => api<T>(path), enabled, refetchInterval });
}
