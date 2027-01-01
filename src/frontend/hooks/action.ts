"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "./api";

export function useAction() {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function run<T>(endpoint: string, method: string, body?: object, message = "Cambios guardados") {
    setBusy(true);
    try {
      const result = await api<T>(endpoint, method, body);
      void cache.invalidateQueries();
      toast.success(message);
      return result;
    } catch (error) { toast.error((error as Error).message); return null; }
    finally { setBusy(false); }
  }
  return { run, busy };
}
