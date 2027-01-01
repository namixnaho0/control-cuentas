import { Overview } from "@/components/dashboard/overview";
import { requireProfile } from "@/server/auth/profile";
export default async function Page() { return <Overview admin={(await requireProfile()).rol === "ADMIN"} />; }
