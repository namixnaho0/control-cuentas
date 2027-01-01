import { DeliveryDetail } from "@/components/entregas/deliveries";
import { requireProfile } from "@/server/auth/profile";
import { id } from "@/lib/validations/schemas";
import { notFound } from "next/navigation";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireProfile();
  const row = id.safeParse((await params).id);
  if (!row.success) notFound();
  return <DeliveryDetail id={row.data} reveal={actor.rol === "ADMIN" || actor.puede_revelar} />;
}
