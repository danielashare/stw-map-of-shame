import { fetchAndStoreSpillages, pollRainfallHistory } from "./spillages";

async function run() {
  await fetchAndStoreSpillages();
  await pollRainfallHistory(Date.now());
}

run().catch((err) => {
  console.error("Error running scheduled poll:", err);
  process.exit(1);
});