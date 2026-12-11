import type Database from 'better-sqlite3';

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface DuplicateCandidate {
  reportId: number;
  trackingCode: string;
  title: string;
  status: string;
  damageType: string;
  distanceMeters: number;
  hoursApart: number;
  sameImageHash: boolean;
  similarityScore: number;
}

export function findPotentialDuplicates(
  db: Database.Database,
  latitude: number,
  longitude: number,
  radiusMeters = 75,
  windowHours = 168,
  imageSha256: string | null = null,
  excludeReportId?: number
): DuplicateCandidate[] {
  const rows = db
    .prepare(
      `SELECT r.id, r.tracking_code, r.title, r.status, r.damage_type, r.latitude, r.longitude, r.created_at,
              (SELECT ri.sha256_hash FROM report_images ri WHERE ri.report_id = r.id ORDER BY ri.id ASC LIMIT 1) AS sha256_hash
       FROM road_reports r
       WHERE r.status NOT IN ('REJECTED', 'DUPLICATE', 'CLOSED')
       ORDER BY r.created_at DESC
       LIMIT 250`
    )
    .all() as Array<{
    id: number;
    tracking_code: string;
    title: string;
    status: string;
    damage_type: string;
    latitude: number;
    longitude: number;
    created_at: string;
    sha256_hash: string | null;
  }>;

  const nowMs = Date.now();
  const candidates: DuplicateCandidate[] = [];

  for (const row of rows) {
    if (excludeReportId && row.id === excludeReportId) continue;
    const distance = haversineMeters(latitude, longitude, row.latitude, row.longitude);
    const createdMs = new Date(row.created_at).getTime();
    const hoursApart = Math.max(0, (nowMs - createdMs) / (1000 * 60 * 60));
    const sameImageHash = Boolean(imageSha256 && row.sha256_hash && imageSha256 === row.sha256_hash);

    if ((distance <= radiusMeters && hoursApart <= windowHours) || sameImageHash) {
      const spatialScore = Math.max(0, 1 - distance / Math.max(radiusMeters, 1));
      const temporalScore = Math.max(0, 1 - hoursApart / Math.max(windowHours, 1));
      const baseScore = 0.65 * spatialScore + 0.35 * temporalScore;
      const similarityScore = Number(Math.min(1, sameImageHash ? Math.max(0.95, baseScore) : baseScore).toFixed(2));

      candidates.push({
        reportId: row.id,
        trackingCode: row.tracking_code,
        title: row.title,
        status: row.status,
        damageType: row.damage_type,
        distanceMeters: Math.round(distance * 10) / 10,
        hoursApart: Math.round(hoursApart * 10) / 10,
        sameImageHash,
        similarityScore,
      });
    }
  }

  return candidates.sort((a, b) => b.similarityScore - a.similarityScore);
}
