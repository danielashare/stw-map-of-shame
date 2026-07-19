import type { Feature } from "geojson";
import { URL } from "url";
import db from "./db.server";

enum SpillageStatus {
    Offline = -1,
    Stop = 0,
    Start = 1,
}

interface Spillage{
    id: number,
    types: string,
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
                types: spillage.types,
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

function fetchSpillagesFromDB(): Spillage[] {
    const spillages: Spillage[] = [];

    const stmt = db.prepare(`SELECT * FROM spillages`);
    for (const row of stmt.all() as Spillage[]) {
        spillages.push(row);
    }

    return spillages;
}

async function fetchAndStoreSpillages() {
    const spillages = await fetchSpillages();
    writeSpillagesToDB(spillages);
}

export { fetchSpillages, fetchSpillagesFromDB, fetchAndStoreSpillages, SpillageStatus, type Spillage };