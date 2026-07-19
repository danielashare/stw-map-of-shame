import type { Feature } from "geojson";
import { URL } from "url";
import db from "./db.server";
import { SpillageStatus, type Spillage, type SpillageHistoryEntry } from "./spillage-types";

async function fetchSpillages(): Promise<Spillage[]> {
    let allData: Spillage[] = [];
    let offset = 0;
    const recordsPerRequest = 2000;
    const host = "https://services1.arcgis.com";
    const path = "/NO7lTIlnxRMMG9Gw/arcgis/rest/services/Severn_Trent_Water_Storm_Overflow_Activity/FeatureServer/0/query";
    const params = {
        where: "1=1",
        outFields: "*",
        f: "geojson",
        orderByFields: "OBJECTID",
        resultOffset: offset.toString(),
        resultRecordCount: recordsPerRequest.toString(),
    };

    while (allData.length % recordsPerRequest === 0) {
        const initialUrl = new URL(path, host);
        Object.entries(params).forEach(
            ([key, value]) => initialUrl.searchParams.append(key, value)
        );

        const response = await fetch(initialUrl.toString());
        const data = await response.json();

        allData.push(...data.features);
        offset += recordsPerRequest;
        params.resultOffset = offset.toString();
    }

    return allData;
}

function writeSpillagesToDB(spillages: Spillage[]) {
    const insert = db.prepare(`
        INSERT INTO spillages (
            id, types, geometry_type, geometry_coordinates, OBJECTID, ExternalId, Company, Status, StatusStart, LatestEventStart, LatestEventEnd, Latitude, Longitude, ReceivingWaterCourse, LastUpdated
        ) VALUES (
            @id, @types, @geometry_type, @geometry_coordinates, @OBJECTID, @ExternalId, @Company, @Status, @StatusStart, @LatestEventStart, @LatestEventEnd, @Latitude, @Longitude, @ReceivingWaterCourse, @LastUpdated
        )
        ON CONFLICT(id) DO UPDATE SET
            types = excluded.types,
            geometry_type = excluded.geometry_type,
            geometry_coordinates = excluded.geometry_coordinates,
            OBJECTID = excluded.OBJECTID,
            ExternalId = excluded.ExternalId,
            Company = excluded.Company,
            Status = excluded.Status,
            StatusStart = excluded.StatusStart,
            LatestEventStart = excluded.LatestEventStart,
            LatestEventEnd = excluded.LatestEventEnd,
            Latitude = excluded.Latitude,
            Longitude = excluded.Longitude,
            ReceivingWaterCourse = excluded.ReceivingWaterCourse,
            LastUpdated = excluded.LastUpdated
    `);

    const insertMany = db.transaction((spillages: Spillage[]) => {
        for (const spillage of spillages) {
            insert.run({
                id: spillage.id,
                types: spillage.type,
                geometry_type: spillage.geometry.type,
                geometry_coordinates: JSON.stringify(spillage.geometry.coordinates),
                OBJECTID: spillage.properties.OBJECTID,
                ExternalId: spillage.properties.Id,
                Company: spillage.properties.Company,
                Status: spillage.properties.Status,
                StatusStart: spillage.properties.StatusStart,
                LatestEventStart: spillage.properties.LatestEventStart,
                LatestEventEnd: spillage.properties.LatestEventEnd,
                Latitude: spillage.properties.Latitude,
                Longitude: spillage.properties.Longitude,
                ReceivingWaterCourse: spillage.properties.ReceivingWaterCourse,
                LastUpdated: spillage.properties.LastUpdated,
            });
        }
    });

    insertMany(spillages);
}

interface SpillageRow {
    id: number;
    types: string;
    geometry_type: string;
    geometry_coordinates: string;
    OBJECTID: number;
    ExternalId: string;
    Company: string;
    Status: SpillageStatus;
    StatusStart: number;
    LatestEventStart: number;
    LatestEventEnd: number;
    Latitude: number;
    Longitude: number;
    ReceivingWaterCourse: string;
    LastUpdated: number;
}

function rowToSpillage(row: SpillageRow): Spillage {
    return {
        id: row.id,
        type: row.types,
        geometry: {
            type: row.geometry_type,
            coordinates: JSON.parse(row.geometry_coordinates),
        },
        properties: {
            OBJECTID: row.OBJECTID,
            Id: row.ExternalId,
            Company: row.Company,
            Status: row.Status,
            StatusStart: row.StatusStart,
            LatestEventStart: row.LatestEventStart,
            LatestEventEnd: row.LatestEventEnd,
            Latitude: row.Latitude,
            Longitude: row.Longitude,
            ReceivingWaterCourse: row.ReceivingWaterCourse,
            LastUpdated: row.LastUpdated,
        },
    };
}

function fetchSpillagesFromDB(): Spillage[] {
    const stmt = db.prepare(`SELECT * FROM spillages`);
    return (stmt.all() as SpillageRow[]).map(rowToSpillage);
}

function writeSpillageHistory(spillages: Spillage[], recordedAt: number) {
    const latestStatus = db.prepare(`
        SELECT status FROM spillage_history WHERE spillage_id = ? ORDER BY recorded_at DESC LIMIT 1
    `);
    const insert = db.prepare(`
        INSERT INTO spillage_history (spillage_id, status, recorded_at) VALUES (?, ?, ?)
    `);

    const insertChanged = db.transaction((spillages: Spillage[]) => {
        for (const spillage of spillages) {
            const previous = latestStatus.get(spillage.id) as { status: SpillageStatus } | undefined;
            if (!previous || previous.status !== spillage.properties.Status) {
                insert.run(spillage.id, spillage.properties.Status, recordedAt);
            }
        }
    });

    insertChanged(spillages);
}

function fetchSpillageHistory(spillageId: number, since: number): SpillageHistoryEntry[] {
    const priorState = db.prepare(`
        SELECT status, recorded_at FROM spillage_history
        WHERE spillage_id = ? AND recorded_at < ?
        ORDER BY recorded_at DESC LIMIT 1
    `).get(spillageId, since) as SpillageHistoryEntry | undefined;

    const withinWindow = db.prepare(`
        SELECT status, recorded_at FROM spillage_history
        WHERE spillage_id = ? AND recorded_at >= ?
        ORDER BY recorded_at ASC
    `).all(spillageId, since) as SpillageHistoryEntry[];

    return priorState ? [priorState, ...withinWindow] : withinWindow;
}

async function fetchAndStoreSpillages() {
    const spillages = await fetchSpillages();
    writeSpillagesToDB(spillages);
    writeSpillageHistory(spillages, Date.now());
}

export {
    fetchSpillages,
    fetchSpillagesFromDB,
    fetchAndStoreSpillages,
    fetchSpillageHistory,
    SpillageStatus,
    type Spillage,
    type SpillageHistoryEntry,
};