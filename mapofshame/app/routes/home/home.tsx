// app/routes/home.tsx
import { lazy, Suspense } from "react";
import { useLoaderData } from "react-router";
import { fetchSpillages, fetchSpillagesFromDB } from "../../scripts/spillages";
import type { Spillage } from "../../scripts/spillages";
import { env } from "process";
import ClientOnly from "~/components/ClientOnly";

const Map = lazy(() => import("./map"));

export async function loader(): Promise<{ spillages: Spillage[] }> {
  let spillages: Spillage[];
  if (env.NODE_ENV === "development") {
    spillages = await fetchSpillages();
  } else {
    spillages = await fetchSpillagesFromDB();
  }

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
