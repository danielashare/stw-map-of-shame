import type { Feature } from "geojson";
import { URL } from "url";
import db from "./db.server";
import { SpillageStatus, type Spillage, type SpillageHistoryEntry, type RainfallEntry } from "./spillage-types";
import { fetchCurrentPrecipitation, fetchRainfallHistory, gridKeyForLocation, type WeatherLocation } from "./weather.server";

// Only run the full-fleet rainfall poll this often - hourly data doesn't
// change on a 15-minute cadence, so there's no need to hit Open-Meteo every
// cron tick. past_days=2 gives comfortable overlap in case a run is missed.
const RAINFALL_POLL_INTERVAL_MS = 3 * 60 * 60 * 1000;
const RAINFALL_PAST_DAYS = 2;

// Sanity bounds for the ArcGIS feed's lat/lon - the feed occasionally has a
// bad row (e.g. a sensor reported at ~75°N, nowhere near the Severn Trent
// service area) that would otherwise waste a request and pollute
// rainfall_history with a meaningless reading.
const UK_LAT_RANGE: [number, number] = [49, 61];
const UK_LON_RANGE: [number, number] = [-8, 2];

function isPlausibleUkLocation(lat: number, lon: number): boolean {
    return lat >= UK_LAT_RANGE[0] && lat <= UK_LAT_RANGE[1] && lon >= UK_LON_RANGE[0] && lon <= UK_LON_RANGE[1];
}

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
            ExternalId, id, types, geometry_type, geometry_coordinates, OBJECTID, Company, Status, StatusStart, LatestEventStart, LatestEventEnd, Latitude, Longitude, ReceivingWaterCourse, LastUpdated
        ) VALUES (
            @ExternalId, @id, @types, @geometry_type, @geometry_coordinates, @OBJECTID, @Company, @Status, @StatusStart, @LatestEventStart, @LatestEventEnd, @Latitude, @Longitude, @ReceivingWaterCourse, @LastUpdated
        )
        ON CONFLICT(ExternalId) DO UPDATE SET
            id = excluded.id,
            types = excluded.types,
            geometry_type = excluded.geometry_type,
            geometry_coordinates = excluded.geometry_coordinates,
            OBJECTID = excluded.OBJECTID,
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
                ExternalId: spillage.properties.Id,
                id: spillage.id,
                types: spillage.type,
                geometry_type: spillage.geometry.type,
                geometry_coordinates: JSON.stringify(spillage.geometry.coordinates),
                OBJECTID: spillage.properties.OBJECTID,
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

async function writeSpillageHistory(spillages: Spillage[], recordedAt: number) {
    const latestStatus = db.prepare(`
        SELECT status FROM spillage_history WHERE spillage_id = ? ORDER BY recorded_at DESC LIMIT 1
    `);
    const insert = db.prepare(`
        INSERT INTO spillage_history (spillage_id, status, recorded_at, precipitation_mm) VALUES (?, ?, ?, ?)
    `);

    const changed = spillages.filter((spillage) => {
        const previous = latestStatus.get(spillage.properties.Id) as { status: SpillageStatus } | undefined;
        return !previous || previous.status !== spillage.properties.Status;
    });

    console.log(`${changed.length} spillage(s) changed status since last run`);

    // better-sqlite3 transactions must run synchronously, so the async weather
    // fetch has to complete before the insert transaction opens.
    const precipitationByExternalId = await fetchCurrentPrecipitation(
        changed.map((spillage) => ({
            id: spillage.properties.Id,
            lat: spillage.properties.Latitude,
            lon: spillage.properties.Longitude,
        }))
    );

    const withWeatherData = [...precipitationByExternalId.values()].filter((v) => v !== null).length;
    console.log(`Weather lookup returned data for ${withWeatherData}/${changed.length} changed spillage(s)`);

    const insertChanged = db.transaction((changed: Spillage[]) => {
        for (const spillage of changed) {
            insert.run(
                spillage.properties.Id,
                spillage.properties.Status,
                recordedAt,
                precipitationByExternalId.get(spillage.properties.Id) ?? null
            );
        }
    });

    insertChanged(changed);
}

function fetchSpillageHistory(spillageId: string, since: number | null, until: number | null): SpillageHistoryEntry[] {
    const priorState = since !== null
        ? db.prepare(`
            SELECT status, recorded_at, precipitation_mm FROM spillage_history
            WHERE spillage_id = ? AND recorded_at < ?
            ORDER BY recorded_at DESC LIMIT 1
        `).get(spillageId, since) as SpillageHistoryEntry | undefined
        : undefined;

    const conditions = ["spillage_id = ?"];
    const params: (string | number)[] = [spillageId];
    if (since !== null) { conditions.push("recorded_at >= ?"); params.push(since); }
    if (until !== null) { conditions.push("recorded_at <= ?"); params.push(until); }

    const withinWindow = db.prepare(`
        SELECT status, recorded_at, precipitation_mm FROM spillage_history
        WHERE ${conditions.join(" AND ")}
        ORDER BY recorded_at ASC
    `).all(...params) as SpillageHistoryEntry[];

    return priorState ? [priorState, ...withinWindow] : withinWindow;
}

async function pollRainfallHistory(now: number): Promise<void> {
    const lastRun = db.prepare(`SELECT value FROM rainfall_poll_meta WHERE key = 'last_run'`).get() as
        | { value: number }
        | undefined;
    if (lastRun && now - lastRun.value < RAINFALL_POLL_INTERVAL_MS) {
        console.log(`Skipping rainfall poll - last ran ${Math.round((now - lastRun.value) / 60000)} minute(s) ago`);
        return;
    }

    const locations = db.prepare(`
        SELECT Latitude, Longitude FROM spillages WHERE Latitude IS NOT NULL AND Longitude IS NOT NULL
    `).all() as { Latitude: number; Longitude: number }[];

    const buckets = new Map<string, WeatherLocation>();
    for (const { Latitude, Longitude } of locations) {
        if (!isPlausibleUkLocation(Latitude, Longitude)) continue;
        const gridKey = gridKeyForLocation(Latitude, Longitude);
        if (!buckets.has(gridKey)) {
            buckets.set(gridKey, { id: gridKey, lat: Latitude, lon: Longitude });
        }
    }

    console.log(`Polling rainfall history for ${buckets.size} grid cell(s) covering ${locations.length} sensor(s)`);

    const rainfallByGridKey = await fetchRainfallHistory([...buckets.values()], RAINFALL_PAST_DAYS);

    const upsert = db.prepare(`
        INSERT INTO rainfall_history (grid_key, recorded_at, precipitation_mm) VALUES (?, ?, ?)
        ON CONFLICT(grid_key, recorded_at) DO UPDATE SET precipitation_mm = excluded.precipitation_mm
    `);
    // fetchRainfallHistory requests forecast_days=1 so today-so-far is covered
    // (past_days only reaches back through full days before today), but that
    // also returns Open-Meteo's *predicted* precipitation for the rest of
    // today. Drop anything past "now" here so a forecast guess never gets
    // persisted as if it were an actual recorded reading - the next poll,
    // once those hours are genuinely in the past, will fill them in for real.
    const upsertAll = db.transaction((entries: [string, { recordedAt: number; precipitationMm: number | null }[]][]) => {
        for (const [gridKey, hourly] of entries) {
            for (const point of hourly) {
                if (point.recordedAt > now) continue;
                upsert.run(gridKey, point.recordedAt, point.precipitationMm);
            }
        }
    });
    upsertAll([...rainfallByGridKey.entries()]);

    db.prepare(`
        INSERT INTO rainfall_poll_meta (key, value) VALUES ('last_run', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(now);
}

// Sums precipitation_mm across rainfall, optionally restricted to entries
// with recorded_at in (windowStart, windowEnd]. Returns null only when there's
// no data at all in range - a partial gap (e.g. one missed hour) still
// contributes a (lower-bound) sum rather than reporting "no data" outright.
function sumRainfall(rainfall: RainfallEntry[], windowStart?: number, windowEnd?: number): number | null {
    const inWindow = rainfall.filter(
        (r) =>
            r.precipitation_mm !== null &&
            (windowStart === undefined || r.recorded_at > windowStart) &&
            (windowEnd === undefined || r.recorded_at <= windowEnd)
    );
    if (inWindow.length === 0) return null;
    return inWindow.reduce((sum, r) => sum + (r.precipitation_mm as number), 0);
}

function fetchRainfallForSpillage(externalId: string, since: number, until: number): RainfallEntry[] {
    const spillage = db.prepare(`SELECT Latitude, Longitude FROM spillages WHERE ExternalId = ?`).get(externalId) as
        | { Latitude: number; Longitude: number }
        | undefined;
    if (!spillage) return [];

    const gridKey = gridKeyForLocation(spillage.Latitude, spillage.Longitude);
    return db.prepare(`
        SELECT recorded_at, precipitation_mm FROM rainfall_history
        WHERE grid_key = ? AND recorded_at >= ? AND recorded_at <= ?
        ORDER BY recorded_at ASC
    `).all(gridKey, since, until) as RainfallEntry[];
}

function describeStatusCounts(spillages: Spillage[]): string {
    const counts = new Map<SpillageStatus, number>();
    for (const spillage of spillages) {
        counts.set(spillage.properties.Status, (counts.get(spillage.properties.Status) ?? 0) + 1);
    }
    return [SpillageStatus.Start, SpillageStatus.Stop, SpillageStatus.Offline]
        .map((status) => `${SpillageStatus[status]}: ${counts.get(status) ?? 0}`)
        .join(", ");
}

async function fetchAndStoreSpillages() {
    const spillages = await fetchSpillages();
    console.log(`Fetched ${spillages.length} spillages (${describeStatusCounts(spillages)})`);

    writeSpillagesToDB(spillages);
    await writeSpillageHistory(spillages, Date.now());
}

export {
    fetchSpillages,
    fetchSpillagesFromDB,
    fetchAndStoreSpillages,
    fetchSpillageHistory,
    pollRainfallHistory,
    fetchRainfallForSpillage,
    sumRainfall,
    SpillageStatus,
    type Spillage,
    type SpillageHistoryEntry,
    type RainfallEntry,
};