import { requireProfile } from "@/server/auth/profile";
import { Shell } from "@/components/layout/shell";
export const dynamic = "force-dynamic";
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <Shell profile={await requireProfile()}>{children}</Shell>;
}
