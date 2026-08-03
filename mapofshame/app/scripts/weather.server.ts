export interface WeatherLocation {
    id: string;
    lat: number;
    lon: number;
}

export interface HourlyRainfall {
    recordedAt: number;
    precipitationMm: number | null;
}

const MAX_LOCATIONS_PER_REQUEST = 100;

// Sensors within this distance of each other share a single weather reading.
// Open-Meteo's underlying models are on a several-km grid anyway, so nearby
// sensors would likely get near-identical readings even if queried individually.
const CLUSTER_RADIUS_MILES = 2;
const EARTH_RADIUS_MILES = 3958.8;

// Same 2-mile idea as CLUSTER_RADIUS_MILES, but as a fixed grid rather than
// leader-clustering: leader-clustering's output depends on input order/set,
// which is fine for a one-off "changed sensors this poll" batch but unusable
// as a persistent key for a continuous rainfall time series - a sensor needs
// to map to the same bucket every run regardless of what else is in the feed.
const GRID_CELL_MILES = 2;
// Longitude step uses a fixed reference latitude (~52°N, center of the Severn
// Trent region) rather than per-point cos(lat) - fine at this regional scale.
const GRID_REFERENCE_LATITUDE = 52;

interface LocationCluster {
    leader: WeatherLocation;
    members: WeatherLocation[];
}

function haversineDistanceMiles(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);

    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

// Single-pass "leader" clustering: each location either joins the first existing
// cluster whose leader is within radiusMiles, or becomes the leader of a new
// cluster. Every member ends up within radiusMiles of its cluster's leader.
// O(n * clusters) - fine at the scale of a few thousand sensors, but would want
// a spatial index (e.g. grid bucketing) first if that grows by an order of magnitude.
function clusterByProximity(locations: WeatherLocation[], radiusMiles: number): LocationCluster[] {
    const clusters: LocationCluster[] = [];

    for (const location of locations) {
        const cluster = clusters.find((c) => haversineDistanceMiles(c.leader, location) <= radiusMiles);
        if (cluster) {
            cluster.members.push(location);
        } else {
            clusters.push({ leader: location, members: [location] });
        }
    }

    return clusters;
}

// Deterministic bucket key for a lat/lon, independent of poll order or which
// other sensors exist that run - unlike clusterByProximity above.
function gridKeyForLocation(lat: number, lon: number): string {
    const latStep = GRID_CELL_MILES / 69.0;
    const lonStep = GRID_CELL_MILES / (69.0 * Math.cos((GRID_REFERENCE_LATITUDE * Math.PI) / 180));
    return `${Math.round(lat / latStep)}:${Math.round(lon / lonStep)}`;
}

// Chunks locations into batches of MAX_LOCATIONS_PER_REQUEST, issues one
// Open-Meteo request per batch (URL built by buildUrl), and extracts a
// per-location result via extractValue. Shared 429/error handling: aborts all
// remaining batches on a 429 (no retry), logs and continues past other
// failures so one bad batch doesn't lose the rest of the run.
async function batchOpenMeteoRequest<T>(
    locations: WeatherLocation[],
    buildUrl: (batch: WeatherLocation[]) => URL,
    extractValue: (entry: any) => T
): Promise<Map<string, T>> {
    const results = new Map<string, T>();
    if (locations.length === 0) return results;

    for (let i = 0; i < locations.length; i += MAX_LOCATIONS_PER_REQUEST) {
        const batch = locations.slice(i, i + MAX_LOCATIONS_PER_REQUEST);
        try {
            const response = await fetch(buildUrl(batch).toString());
            if (response.status === 429) {
                const remaining = locations.length - i;
                const remainingRequests = Math.ceil(remaining / MAX_LOCATIONS_PER_REQUEST);
                console.error(
                    `Weather API rate limit hit (429) - abandoning remaining weather lookups this run ` +
                    `(${remaining} location(s) across ${remainingRequests} request(s) skipped)`
                );
                break;
            }
            if (!response.ok) {
                console.error(`Weather batch request failed: ${response.status} ${response.statusText}`);
                continue;
            }
            const data = await response.json();
            // Open-Meteo returns an array when multiple locations are requested, a single object for one.
            const entries = Array.isArray(data) ? data : [data];

            batch.forEach((location, index) => {
                results.set(location.id, extractValue(entries[index]));
            });
        } catch (err) {
            console.error("Error fetching weather batch:", err);
        }
    }

    return results;
}

async function fetchCurrentPrecipitation(locations: WeatherLocation[]): Promise<Map<string, number | null>> {
    const results = new Map<string, number | null>();
    if (locations.length === 0) return results;

    const clusters = clusterByProximity(locations, CLUSTER_RADIUS_MILES);
    console.log(
        `Grouped ${locations.length} location(s) into ${clusters.length} weather request(s) ` +
        `(within ${CLUSTER_RADIUS_MILES} miles of each other)`
    );

    const leaderResults = await batchOpenMeteoRequest(
        clusters.map((c) => c.leader),
        (batch) => {
            const url = new URL("https://api.open-meteo.com/v1/forecast");
            url.searchParams.set("latitude", batch.map((l) => l.lat.toString()).join(","));
            url.searchParams.set("longitude", batch.map((l) => l.lon.toString()).join(","));
            url.searchParams.set("current", "precipitation");
            url.searchParams.set("timezone", "UTC");
            return url;
        },
        (entry) => {
            const precipitationMm = entry?.current?.precipitation;
            return typeof precipitationMm === "number" ? precipitationMm : null;
        }
    );

    for (const cluster of clusters) {
        const value = leaderResults.get(cluster.leader.id) ?? null;
        for (const member of cluster.members) {
            results.set(member.id, value);
        }
    }

    return results;
}

// Fetches a rolling hourly precipitation history per grid bucket, decoupled
// from spillage status changes - so rainfall can be captured continuously
// rather than only at the moment a sensor's status flips. `pastDays` controls
// how far back Open-Meteo's forecast endpoint reaches (0-92).
async function fetchRainfallHistory(buckets: WeatherLocation[], pastDays: number): Promise<Map<string, HourlyRainfall[]>> {
    if (buckets.length === 0) return new Map();

    console.log(`Fetching ${pastDays}-day hourly rainfall history for ${buckets.length} grid cell(s)`);

    return batchOpenMeteoRequest(
        buckets,
        (batch) => {
            const url = new URL("https://api.open-meteo.com/v1/forecast");
            url.searchParams.set("latitude", batch.map((l) => l.lat.toString()).join(","));
            url.searchParams.set("longitude", batch.map((l) => l.lon.toString()).join(","));
            url.searchParams.set("hourly", "precipitation");
            url.searchParams.set("past_days", pastDays.toString());
            url.searchParams.set("forecast_days", "1");
            url.searchParams.set("timezone", "UTC");
            return url;
        },
        (entry) => {
            const times: string[] = entry?.hourly?.time ?? [];
            const values: number[] = entry?.hourly?.precipitation ?? [];
            return times.map((time, index) => ({
                // Open-Meteo returns naive local-format strings when timezone=UTC
                // is requested, i.e. UTC time without a "Z" suffix.
                recordedAt: Date.parse(`${time}Z`),
                precipitationMm: typeof values[index] === "number" ? values[index] : null,
            }));
        }
    );
}

export { fetchCurrentPrecipitation, fetchRainfallHistory, gridKeyForLocation };
