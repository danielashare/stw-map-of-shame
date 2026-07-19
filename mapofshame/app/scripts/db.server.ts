import Database from "better-sqlite3";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dbPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "local.db");
const db = new Database(dbPath);

db.exec(`
    CREATE TABLE IF NOT EXISTS spillages (
        id INTEGER PRIMARY KEY,
        types TEXT,
        geometry_type TEXT,
        geometry_coordinates TEXT,
        OBJECTID INTEGER,
        ExternalId TEXT,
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

// 2 = offline(?), 1 = spilling, 0 = not spilling
db.exec(`
    CREATE TABLE IF NOT EXISTS spillage_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        spillage_id INTEGER,
        spilling INTEGER, 
        recorded_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS spillage_id_idx ON spillage_history (spillage_id);
`);

export default db;
