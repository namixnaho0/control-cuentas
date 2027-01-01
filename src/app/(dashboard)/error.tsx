"use client";
import { Failure } from "@/components/shared/states";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <Failure error={new Error("No se pudo cargar esta página.")} retry={reset} />;
}
