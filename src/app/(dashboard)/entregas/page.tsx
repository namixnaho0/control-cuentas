import { Deliveries } from "@/components/entregas/deliveries";
export default async function Page({ searchParams }: { searchParams: Promise<{ nueva?: string; plataforma?: string }> }) {
  const { nueva, plataforma } = await searchParams;
  return <Deliveries key={`${nueva}:${plataforma}`} create={nueva === "1"} platform={plataforma} />;
}
