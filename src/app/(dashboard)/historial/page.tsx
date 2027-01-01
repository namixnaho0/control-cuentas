import { History } from "@/components/shared/administration";
import { requireProfile } from "@/server/auth/profile";
export default async function Page() { return <History admin={(await requireProfile()).rol === "ADMIN"} />; }
