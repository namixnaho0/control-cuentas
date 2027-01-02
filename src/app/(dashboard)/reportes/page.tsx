import { Reports } from "@/components/reportes/reports";
import { requireProfile } from "@/server/auth/profile";
export default async function Page() {
  const profile = await requireProfile();
  return <Reports admin={profile.rol === "ADMIN"} actorId={profile.id} />;
}
