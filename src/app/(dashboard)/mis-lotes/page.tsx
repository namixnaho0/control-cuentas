import { requireProfile } from "@/server/auth/profile";
import { AssignedLots } from "@/components/dashboard/assigned-lots";
import { id } from "@/lib/validations/schemas";

export default async function Page({ searchParams }: { searchParams: Promise<{ lote?: string }> }) {
  const profile = await requireProfile();
  const lot = id.safeParse((await searchParams).lote).data;
  return <AssignedLots key={lot} profile={profile} initialLot={lot} />;
}
