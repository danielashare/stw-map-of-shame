import { fetchAndStoreSpillages } from "./spillages";

fetchAndStoreSpillages().catch((err) => {
  console.error("Error running fetchAndStoreSpillages:", err);
  process.exit(1);
});