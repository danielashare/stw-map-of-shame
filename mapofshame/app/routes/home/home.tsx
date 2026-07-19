// app/routes/home.tsx
import { lazy, Suspense } from "react";
import { useLoaderData } from "react-router";
import { fetchSpillagesFromDB } from "../../scripts/spillages";
import type { Spillage } from "../../scripts/spillages";
import ClientOnly from "~/components/ClientOnly";

const Map = lazy(() => import("./map"));

export async function loader(): Promise<{ spillages: Spillage[] }> {
  const spillages = await fetchSpillagesFromDB();
  return { spillages };
}

export default function Home() {
  const { spillages } = useLoaderData<{ spillages: Spillage[] }>();

  return (
    <ClientOnly>
      {() => (
        <Suspense fallback={<div>Loading map...</div>}>
          <Map data={spillages} />
        </Suspense>
      )}
    </ClientOnly>
  );
}
