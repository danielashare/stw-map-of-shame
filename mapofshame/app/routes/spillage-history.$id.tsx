import { fetchSpillageHistory, fetchRainfallForSpillage, sumRainfall, type SpillageHistoryEntry } from "../scripts/spillages";
import { RAINFALL_LOOKBACK_HOURS } from "../scripts/spillage-types";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const RAINFALL_LOOKBACK_MS = RAINFALL_LOOKBACK_HOURS * 60 * 60 * 1000;

export async function loader({
  params,
}: {
  params: { id: string };
}): Promise<{ history: SpillageHistoryEntry[]; rainfallPrecedingMm: number | null }> {
  const since = Date.now() - THIRTY_DAYS_MS;
  const history = fetchSpillageHistory(params.id, since, null);

  // Rainfall in the lookback window before the current status began (not
  // before "now") - more meaningful for a spill that's been ongoing a while.
  const latest = history[history.length - 1];
  const rainfallPrecedingMm = latest
    ? sumRainfall(fetchRainfallForSpillage(params.id, latest.recorded_at - RAINFALL_LOOKBACK_MS, latest.recorded_at))
    : null;

  return { history, rainfallPrecedingMm };
}
