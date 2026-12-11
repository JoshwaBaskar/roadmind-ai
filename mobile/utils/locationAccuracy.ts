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

export function validateMobileGpsReading(
  lat: number,
  lng: number,
  accuracyMeters: number | null,
  timestampMs: number | null,
  maxAgeMs = 60_000
): { valid: boolean; reason?: string } {
  if (!isValidCoordinatePair(lat, lng)) {
    return { valid: false, reason: 'Invalid GPS coordinates received from device sensor.' };
  }
  if (lat === 0 && lng === 0) {
    return { valid: false, reason: 'Rejected uninitialized (0, 0) GPS reading.' };
  }
  if (accuracyMeters !== null && (!Number.isFinite(accuracyMeters) || accuracyMeters < 0)) {
    return { valid: false, reason: 'Device returned an invalid horizontal accuracy value.' };
  }
  if (timestampMs !== null && Number.isFinite(timestampMs)) {
    const ageMs = Date.now() - timestampMs;
    if (ageMs > maxAgeMs) {
      return {
        valid: false,
        reason: `GPS reading is stale (${Math.round(ageMs / 1000)}s old). Retrying fresh GPS fix is recommended.`,
      };
    }
  }
  return { valid: true };
}

export function assessMobileAccuracy(accuracyMeters: number | null | undefined): AccuracyAssessment {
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
        'Measured accuracy is above 25 meters. Move to an open area away from overhead obstructions and tap Retry GPS, or switch to manual entry.',
    };
  }

  return {
    tier: 'low',
    statusLabel: 'Low accuracy',
    displayMeters,
    needsWarning: true,
    advisoryMessage:
      'Low GPS accuracy (above 50 meters). Move to an open area to improve satellite reception and retry GPS, or select the road damage location manually.',
  };
}
