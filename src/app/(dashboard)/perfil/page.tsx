import { ProfileForm } from "@/components/shared/administration";
import { requireProfile } from "@/server/auth/profile";
export default async function Page() { return <ProfileForm profile={await requireProfile()} />; }
