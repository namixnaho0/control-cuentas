import { notFound } from "next/navigation";
import { requireProfile } from "@/server/auth/profile";
import { findPlatform } from "@/server/repositories/inventory";
import { Inventory } from "@/components/inventario/inventory";
export default async function Page({ params, searchParams }: { params: Promise<{ plataforma: string }>; searchParams: Promise<{ agregar?: string }> }) {
  const actor = await requireProfile();
  const { plataforma } = await params;
  const platform = await findPlatform(plataforma, actor.rol === "ADMIN");
  if (!platform) notFound();
  return <Inventory platform={platform} profile={actor} add={(await searchParams).agregar === "1"} />;
}
