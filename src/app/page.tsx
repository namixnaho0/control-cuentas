import { currentProfile } from "@/server/auth/profile";
import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function Home() {
  redirect(await currentProfile() ? "/dashboard" : "/login");
}
