import { fetchSpillageHistory, type SpillageHistoryEntry } from "../scripts/spillages";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export async function loader({ params }: { params: { id: string } }): Promise<{ history: SpillageHistoryEntry[] }> {
  const spillageId = Number(params.id);
  const since = Date.now() - THIRTY_DAYS_MS;
  const history = fetchSpillageHistory(spillageId, since);

  return { history };
}
