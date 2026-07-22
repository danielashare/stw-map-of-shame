export interface WeatherLocation {
    id: string;
    lat: number;
    lon: number;
}

const MAX_LOCATIONS_PER_REQUEST = 100;

// Sensors within this distance of each other share a single weather reading.
// Open-Meteo's underlying models are on a several-km grid anyway, so nearby
// sensors would likely get near-identical readings even if queried individually.
const CLUSTER_RADIUS_MILES = 2;
const EARTH_RADIUS_MILES = 3958.8;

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

async function fetchCurrentPrecipitation(locations: WeatherLocation[]): Promise<Map<string, number | null>> {
    const results = new Map<string, number | null>();
    if (locations.length === 0) return results;

    const clusters = clusterByProximity(locations, CLUSTER_RADIUS_MILES);
    console.log(
        `Grouped ${locations.length} location(s) into ${clusters.length} weather request(s) ` +
        `(within ${CLUSTER_RADIUS_MILES} miles of each other)`
    );

    for (let i = 0; i < clusters.length; i += MAX_LOCATIONS_PER_REQUEST) {
        const batch = clusters.slice(i, i + MAX_LOCATIONS_PER_REQUEST);
        try {
            const url = new URL("https://api.open-meteo.com/v1/forecast");
            url.searchParams.set("latitude", batch.map((c) => c.leader.lat.toString()).join(","));
            url.searchParams.set("longitude", batch.map((c) => c.leader.lon.toString()).join(","));
            url.searchParams.set("current", "precipitation");
            url.searchParams.set("timezone", "UTC");

            const response = await fetch(url.toString());
            if (response.status === 429) {
                const remainingClusters = clusters.length - i;
                const remainingRequests = Math.ceil(remainingClusters / MAX_LOCATIONS_PER_REQUEST);
                console.error(
                    `Weather API rate limit hit (429) - abandoning remaining weather lookups this run ` +
                    `(${remainingClusters} cluster(s) across ${remainingRequests} request(s) skipped)`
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

            batch.forEach((cluster, index) => {
                const precipitationMm = entries[index]?.current?.precipitation;
                const value = typeof precipitationMm === "number" ? precipitationMm : null;
                for (const member of cluster.members) {
                    results.set(member.id, value);
                }
            });
        } catch (err) {
            console.error("Error fetching weather batch:", err);
        }
    }

    return results;
}

export { fetchCurrentPrecipitation };
