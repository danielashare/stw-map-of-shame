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
}
