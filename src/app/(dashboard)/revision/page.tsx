import { requireProfile } from "@/server/auth/profile";
import { RevisionBoard } from "@/components/dashboard/revision-board";

export default async function Page() {
  return <RevisionBoard profile={await requireProfile()} />;
}
