export type AccuracyStatusLabel =
  | 'High accuracy'
  | 'Good accuracy'
  | 'Moderate accuracy'
  | 'Low accuracy'
  | 'GPS unavailable';

export type AccuracyTier = 'high' | 'good' | 'moderate' | 'low' | 'unavailable';

export interface AccuracyAssessment {
  tier: AccuracyTier;
  statusLabel: AccuracyStatusLabel;
  displayMeters: string;
  needsWarning: boolean;
  advisoryMessage: string | null;
}

export function isValidCoordinatePair(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Rejects invalid coordinates, NaN/negative accuracy, or stale timestamps.
 */
export function validateGpsReading(
  lat: number,
  lng: number,
  accuracyMeters: number | null,
  timestampMs: number | null,
  maxAgeMs = 120_000
): { valid: boolean; reason?: string } {
  if (!isValidCoordinatePair(lat, lng)) {
    return { valid: false, reason: 'Received out-of-range or non-numeric coordinates from GPS.' };
  }
  if (lat === 0 && lng === 0) {
    return { valid: false, reason: 'Rejected uninitialized (0, 0) GPS reading.' };
  }
  if (accuracyMeters !== null && (!Number.isFinite(accuracyMeters) || accuracyMeters < 0)) {
    return { valid: false, reason: 'GPS horizontal accuracy measurement is invalid.' };
  }
  if (timestampMs !== null && Number.isFinite(timestampMs)) {
    const ageMs = Date.now() - timestampMs;
    if (ageMs > maxAgeMs) {
      return {
        valid: false,
        reason: `GPS reading is stale (${Math.round(ageMs / 1000)}s old). Please retry GPS acquisition.`,
      };
    }
  }
  return { valid: true };
}

/**
 * Classifies horizontal accuracy (application quality indicator, not guaranteed precision).
 * - 0–10m: High accuracy
 * - 11–25m: Good accuracy
 * - 26–50m: Moderate accuracy
 * - >50m: Low accuracy
 * - null / unavailable: GPS unavailable
 */
export function assessHorizontalAccuracy(accuracyMeters: number | null | undefined): AccuracyAssessment {
  if (accuracyMeters === null || accuracyMeters === undefined || !Number.isFinite(accuracyMeters) || accuracyMeters < 0) {
    return {
      tier: 'unavailable',
      statusLabel: 'GPS unavailable',
      displayMeters: 'Unavailable',
      needsWarning: false,
      advisoryMessage: null,
    };
  }

  const rounded = Math.round(accuracyMeters * 10) / 10;
  const displayMeters = `${rounded} m`;

  if (rounded <= 10) {
    return {
      tier: 'high',
      statusLabel: 'High accuracy',
      displayMeters,
      needsWarning: false,
      advisoryMessage: null,
    };
  }
  if (rounded <= 25) {
    return {
      tier: 'good',
      statusLabel: 'Good accuracy',
      displayMeters,
      needsWarning: false,
      advisoryMessage: null,
    };
  }
  if (rounded <= 50) {
    return {
      tier: 'moderate',
      statusLabel: 'Moderate accuracy',
      displayMeters,
      needsWarning: true,
      advisoryMessage:
        'Measured GPS accuracy exceeds 25 meters. Step into an open area away from tall buildings and retry GPS, or adjust the damaged road marker manually on the map.',
    };
  }

  return {
    tier: 'low',
    statusLabel: 'Low accuracy',
    displayMeters,
    needsWarning: true,
    advisoryMessage:
      'Low GPS accuracy (above 50 meters). Move to an open area for a stronger satellite fix and tap Retry GPS, or manually place the marker at the damaged road.',
  };
}
