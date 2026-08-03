export enum SpillageStatus {
    Offline = -1,
    Stop = 0,
    Start = 1,
}

export interface Spillage {
    id: number,
    type: string,
    geometry: {
        type: string,
        coordinates: [number, number]
    },
    properties: {
        OBJECTID: number,
        Id: string,
        Company: string,
        Status: SpillageStatus,
        StatusStart: number,
        LatestEventStart: number,
        LatestEventEnd: number,
        Latitude: number,
        Longitude: number,
        ReceivingWaterCourse: string,
        LastUpdated: number,
    }
}

export interface SpillageHistoryEntry {
    status: SpillageStatus;
    recorded_at: number;
    precipitation_mm: number | null;
}

// One hourly reading from the continuous rainfall capture (see
// pollRainfallHistory in spillages.ts) - independent of spillage status
// changes, unlike SpillageHistoryEntry.precipitation_mm above.
export interface RainfallEntry {
    recorded_at: number;
    precipitation_mm: number | null;
}

// How many hours of rainfall lead-up to show/sum for a spillage - e.g. the
// "Rainfall preceding Nh" figure in details.tsx and the export CSV.
export const RAINFALL_LOOKBACK_HOURS = 48;

export const STATUS_META: Record<SpillageStatus, { label: string; color: string }> = {
    [SpillageStatus.Start]: { label: "Spilling", color: "#d03b3b" },
    [SpillageStatus.Stop]: { label: "Not spilling", color: "#2a78d6" },
    [SpillageStatus.Offline]: { label: "Offline", color: "#898781" },
};
