import { Administration } from "@/components/shared/administration";
import { requireProfile } from "@/server/auth/profile";
export default async function Page() { return <Administration kind="plataformas" actor={(await requireProfile(true)).id} />; }
