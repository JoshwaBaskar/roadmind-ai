export interface StructuredAddress {
  formatted_address: string;
  street_name: string;
  locality: string;
  city: string;
  taluk: string;
  district: string;
  state: string;
  pin_code: string;
  country: string;
}

export interface GeocodedCandidate extends StructuredAddress {
  latitude: number;
  longitude: number;
  place_type?: string;
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_SIZE = 250;
const NOMINATIM_MIN_INTERVAL_MS = 1000;

const reverseCache = new Map<string, CacheEntry<{ available: boolean; location: StructuredAddress | null; error?: string }>>();
const searchCache = new Map<string, CacheEntry<{ available: boolean; results: GeocodedCandidate[]; error?: string }>>();
let lastNominatimCallMs = 0;

function setCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.size >= MAX_CACHE_SIZE) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

async function waitForNominatimSlot(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastNominatimCallMs;
  if (elapsed < NOMINATIM_MIN_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, NOMINATIM_MIN_INTERVAL_MS - elapsed));
  }
  lastNominatimCallMs = Date.now();
}

export function formatIndianAddressParts(parts: {
  street_name?: string;
  locality?: string;
  city?: string;
  taluk?: string;
  district?: string;
  state?: string;
  pin_code?: string;
  country?: string;
}): string {
  const ordered = [
    parts.street_name,
    parts.locality,
    parts.city,
    parts.taluk,
    parts.district,
    parts.state,
    parts.pin_code,
    parts.country || 'India',
  ]
    .map((s) => (s ?? '').trim())
    .filter((s) => s.length > 0);

  const deduped: string[] = [];
  for (const item of ordered) {
    if (deduped.some((existing) => existing.toLowerCase() === item.toLowerCase())) continue;
    deduped.push(item);
  }
  return deduped.join(', ');
}

function extractIndianAddressParts(
  addr: Record<string, string | undefined>,
  displayName: string
): StructuredAddress {
  const streetBase =
    addr.road ||
    addr.pedestrian ||
    addr.footway ||
    addr.highway ||
    addr.cycleway ||
    '';
  const house = addr.house_number ? `${addr.house_number} ` : '';
  const street_name = `${house}${streetBase}`.trim();

  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    '';

  const localityCandidate =
    addr.neighbourhood ||
    addr.suburb ||
    addr.quarter ||
    addr.hamlet ||
    addr.residential ||
    (addr.village && addr.village !== city ? addr.village : '') ||
    '';
  const locality =
    localityCandidate && localityCandidate.toLowerCase() !== city.toLowerCase()
      ? localityCandidate
      : '';

  const district = (addr.state_district || addr.district || addr.city_district || '').trim();
  const rawTaluk = (addr.subdistrict || addr.county || '').trim();
  const taluk =
    rawTaluk &&
    rawTaluk.toLowerCase() !== district.toLowerCase() &&
    rawTaluk.toLowerCase() !== city.toLowerCase()
      ? rawTaluk
      : '';

  const state = (addr.state || '').trim();
  const pin_code = (addr.postcode || '').trim();
  const country = (addr.country || 'India').trim();

  const formatted =
    formatIndianAddressParts({
      street_name,
      locality,
      city,
      taluk,
      district,
      state,
      pin_code,
      country,
    }) || displayName;

  return {
    formatted_address: formatted,
    street_name,
    locality,
    city,
    taluk,
    district,
    state,
    pin_code,
    country,
  };
}

export async function reverseGeocodeCoords(
  latitude: number,
  longitude: number
): Promise<{ available: boolean; location: StructuredAddress | null; error?: string }> {
  const cacheKey = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    await waitForNominatimSlot();

    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('accept-language', 'en');

    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'RoadMind-India-Platform/1.0 (civic-road-reporting)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return {
        available: false,
        location: null,
        error: `Reverse geocoding service returned HTTP ${res.status}. Coordinates are preserved; enter address details manually.`,
      };
    }

    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    if (!data || (!data.display_name && !data.address)) {
      return {
        available: false,
        location: null,
        error: 'No address matched these coordinates. Coordinates are preserved; enter address details manually.',
      };
    }

    const output = {
      available: true,
      location: extractIndianAddressParts(data.address || {}, data.display_name || ''),
    };
    setCache(reverseCache, cacheKey, output);
    return output;
  } catch {
    return {
      available: false,
      location: null,
      error: 'Reverse geocoding unavailable. Coordinates are preserved—you can enter address details manually or submit as-is.',
    };
  }
}

export async function geocodeAddressQuery(
  query: string
): Promise<{ available: boolean; results: GeocodedCandidate[]; error?: string }> {
  const normalized = query.trim().toLowerCase();
  const cached = searchCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    await waitForNominatimSlot();

    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('countrycodes', 'in');
    url.searchParams.set('limit', '6');
    url.searchParams.set('accept-language', 'en');
    url.searchParams.set('q', query.trim());

    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'RoadMind-India-Platform/1.0 (civic-road-reporting)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return {
        available: false,
        results: [],
        error: `India location search returned HTTP ${res.status}. Click the map or enter coordinates manually.`,
      };
    }

    const rows = (await res.json()) as Array<{
      lat: string;
      lon: string;
      addresstype?: string;
      type?: string;
      display_name?: string;
      address?: Record<string, string | undefined>;
    }>;

    const results: GeocodedCandidate[] = rows
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        const parts = extractIndianAddressParts(item.address || {}, item.display_name || '');
        return {
          latitude: lat,
          longitude: lng,
          place_type: item.addresstype || item.type || 'place',
          ...parts,
        };
      })
      .filter((r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude));

    const output = { available: true, results };
    setCache(searchCache, normalized, output);
    return output;
  } catch {
    return {
      available: false,
      results: [],
      error: 'India location search unavailable right now. Select a point directly on the map or enter coordinates manually.',
    };
  }
}
