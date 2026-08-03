import Database from "better-sqlite3";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dbPath = process.env.DB_PATH ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "local.db");
const db = new Database(dbPath);

// ExternalId (e.g. "SVT01998") is the stable sensor identifier from the ArcGIS
// feed. Its `id`/OBJECTID fields are just per-poll record ids and are not stable
// across polls, so they're kept as informational columns only, never as identity.
db.exec(`
    CREATE TABLE IF NOT EXISTS spillages (
        ExternalId TEXT PRIMARY KEY,
        id INTEGER,
        types TEXT,
        geometry_type TEXT,
        geometry_coordinates TEXT,
        OBJECTID INTEGER,
        Company TEXT,
        Status INTEGER,
        StatusStart INTEGER,
        LatestEventStart INTEGER,
        LatestEventEnd INTEGER,
        Latitude REAL,
        Longitude REAL,
        ReceivingWaterCourse TEXT,
        LastUpdated INTEGER
    )
`);

// status matches SpillageStatus: -1 = Offline, 0 = Stop (not spilling), 1 = Start (spilling)
// precipitation_mm: mm of rain at record time, null = no data (predates the weather feature, or fetch failed)
db.exec(`
    CREATE TABLE IF NOT EXISTS spillage_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        spillage_id TEXT,
        status INTEGER,
        recorded_at INTEGER,
        precipitation_mm REAL,
        FOREIGN KEY (spillage_id) REFERENCES spillages(ExternalId)
    );
    CREATE INDEX IF NOT EXISTS spillage_id_idx ON spillage_history (spillage_id);
`);

// grid_key groups nearby sensors into a shared ~2-mile bucket (see
// gridKeyForLocation in weather.server.ts) so continuous rainfall is captured
// once per area rather than once per sensor. Populated independently of
// spillage status changes - see pollRainfallHistory in spillages.ts - so
// there's a rainfall record for the days leading up to a spill, not just a
// single reading at the moment status changed.
db.exec(`
    CREATE TABLE IF NOT EXISTS rainfall_history (
        grid_key TEXT NOT NULL,
        recorded_at INTEGER NOT NULL,
        precipitation_mm REAL,
        PRIMARY KEY (grid_key, recorded_at)
    );
    CREATE INDEX IF NOT EXISTS rainfall_grid_idx ON rainfall_history (grid_key);
`);

// Tracks when pollRainfallHistory last ran so it can self-throttle instead of
// re-fetching the whole fleet's rainfall on every 15-minute poll tick.
db.exec(`
    CREATE TABLE IF NOT EXISTS rainfall_poll_meta (
        key TEXT PRIMARY KEY,
        value INTEGER
    )
`);

export default db;
