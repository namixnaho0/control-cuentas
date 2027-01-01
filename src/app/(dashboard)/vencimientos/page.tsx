import { requireProfile } from "@/server/auth/profile";
import { Expirations } from "@/components/dashboard/expirations";

export default async function Page() {
  await requireProfile(true);
  return <Expirations />;
}
