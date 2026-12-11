import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createApiApp } from '../server/app.ts';
import { getDb } from '../server/db.ts';
import { formatIndianAddress, INDIA_DEFAULT_CENTER, INDIA_DEFAULT_ZOOM } from '../src/utils/indiaAddress.ts';
import { assessHorizontalAccuracy, validateGpsReading } from '../src/utils/locationAccuracy.ts';
import type Database from 'better-sqlite3';

let db: Database.Database;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  db = getDb(':memory:');
  const app = createApiApp(db);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
});

async function apiFetch(path: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = await res.json();
  return { status: res.status, body };
}

describe('RoadMind End-to-End API & Role Workflows', () => {
  let citizenToken = '';
  let inspectorToken = '';
  let adminToken = '';
  let createdReportId = 0;

  it('registers a new citizen and enforces password hashing', async () => {
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Test Resident',
        email: 'resident.test@example.com',
        password: 'StrongPassword123',
        phone: '555-0100',
      }),
    });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('CITIZEN');
    expect(res.body.user.password_hash).toBeUndefined();
    citizenToken = res.body.token;
  });

  it('logs in seeded Inspector and Admin accounts', async () => {
    const insp = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'inspector@roadmind.gov', password: 'RoadMind2026!' }),
    });
    expect(insp.status).toBe(200);
    expect(insp.body.user.role).toBe('INSPECTOR');
    inspectorToken = insp.body.token;

    const adm = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@roadmind.gov', password: 'RoadMind2026!' }),
    });
    expect(adm.status).toBe(200);
    expect(adm.body.user.role).toBe('ADMIN');
    adminToken = adm.body.token;
  });

  it('blocks Citizens from Admin/Inspector governance endpoints', async () => {
    const res = await apiFetch('/api/users', {
      headers: { Authorization: `Bearer ${citizenToken}` },
    });
    expect(res.status).toBe(403);
  });

  it('executes Demo Mode AI analysis and submits a road report with duplicate check', async () => {
    const aiRes = await apiFetch('/api/ai/analyze', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        imageData: '/src/assets/images/sample_pothole_severe_1796977516470.jpg',
        mode: 'demo',
        hintText: 'deep pothole',
      }),
    });
    expect(aiRes.status).toBe(200);
    expect(aiRes.body.result.inferenceMode).toBe('DEMO_MODE');

    // Submit near existing Bengaluru report RM-2026-002 (12.9716, 77.5946) to trigger spatial duplicate flag
    const repRes = await apiFetch('/api/reports', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'Test Pothole near MG Road Bengaluru',
        description: 'Automated test pothole submission near MG Road',
        damageType: 'POTHOLE',
        severity: 'HIGH',
        latitude: 12.97165,
        longitude: 77.59462,
        address: 'MG Road, Ashok Nagar, Bengaluru, Karnataka, 560001, India',
        roadName: 'MG Road',
        city: 'Bengaluru',
        district: 'Bengaluru Urban',
        state: 'Karnataka',
        pinCode: '560001',
        country: 'India',
        imageData: '/src/assets/images/sample_pothole_severe_1796977516470.jpg',
        detectionResult: aiRes.body.result,
      }),
    });
    expect(repRes.status).toBe(201);
    expect(repRes.body.report.is_potential_duplicate).toBe(1);
    expect(repRes.body.duplicatesFound.length).toBeGreaterThan(0);
    createdReportId = repRes.body.report.id;
  });

  it('allows Inspector to verify report and records self-learning AI feedback', async () => {
    const insRes = await apiFetch(`/api/reports/${createdReportId}/inspections`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${inspectorToken}` },
      body: JSON.stringify({
        verifiedDamageType: 'ALLIGATOR_CRACK',
        verifiedSeverity: 'CRITICAL',
        statusDecision: 'VERIFIED',
        notes: 'Corrected classification after field review.',
      }),
    });
    expect(insRes.status).toBe(201);
    expect(insRes.body.aiAgreed).toBe(false);

    const dsRes = await apiFetch('/api/datasets', {
      method: 'POST',
      headers: { Authorization: `Bearer ${inspectorToken}` },
      body: JSON.stringify({
        versionTag: 'ds-test-snapshot',
        description: 'Snapshot from test run',
      }),
    });
    expect(dsRes.status).toBe(201);
    expect(dsRes.body.sampleCount).toBeGreaterThanOrEqual(3);
  });

  it('enforces Admin-only model approval & rollback without auto-deploying candidates', async () => {
    const trainRes = await apiFetch('/api/models/train', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        versionTag: 'roadmind-test-candidate',
        architecture: 'YOLOv8m',
      }),
    });
    expect(trainRes.status).toBe(201);
    expect(trainRes.body.status).toBe('CANDIDATE');

    const citizenApprove = await apiFetch(`/api/models/${trainRes.body.id}/decision`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({ decision: 'APPROVE_AND_ACTIVATE' }),
    });
    expect(citizenApprove.status).toBe(403);

    const adminApprove = await apiFetch(`/api/models/${trainRes.body.id}/decision`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ decision: 'APPROVE_AND_ACTIVATE', map50Score: 0.92 }),
    });
    expect(adminApprove.status).toBe(200);
    expect(adminApprove.body.status).toBe('ACTIVE');
  });

  it('tracks repair tasks, before/after evidence, and computes live analytics', async () => {
    const repairRes = await apiFetch('/api/repairs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        reportId: createdReportId,
        crewName: 'Crew Test Alpha',
        priority: 'URGENT',
        estimatedCost: 1200,
      }),
    });
    expect(repairRes.status).toBe(201);

    const evRes = await apiFetch(`/api/repairs/${repairRes.body.id}/evidence`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${inspectorToken}` },
      body: JSON.stringify({
        evidenceType: 'AFTER',
        imageData: '/src/assets/images/sample_repaired_asphalt_1796977518321.jpg',
        caption: 'Test patch completed',
      }),
    });
    expect(evRes.status).toBe(201);

    const patchRes = await apiFetch(`/api/repairs/${repairRes.body.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${inspectorToken}` },
      body: JSON.stringify({ status: 'COMPLETED', actualCost: 1150 }),
    });
    expect(patchRes.status).toBe(200);

    const analyticsRes = await apiFetch('/api/analytics', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.kpis.totalReports).toBeGreaterThanOrEqual(7);
    expect(analyticsRes.body.kpis.completedRepairs).toBeGreaterThanOrEqual(2);
  });

  it('persists structured Indian GPS and MANUAL location fields and rejects invalid coordinates', async () => {
    expect(INDIA_DEFAULT_CENTER).toEqual([20.5937, 78.9629]);
    expect(INDIA_DEFAULT_ZOOM).toBe(5);
    expect(
      formatIndianAddress({
        streetName: 'Kovai Main Road',
        locality: 'Vengamedu',
        city: 'Karur',
        taluk: '',
        district: 'Karur',
        state: 'Tamil Nadu',
        pinCode: '639001',
        country: 'India',
      })
    ).toBe('Kovai Main Road, Vengamedu, Karur, Tamil Nadu, 639001, India');

    const gpsReport = await apiFetch('/api/reports', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'GPS Verified Surface Crack in Karur',
        description: 'Automated test with structured Indian GPS location metadata',
        damageType: 'ALLIGATOR_CRACK',
        severity: 'HIGH',
        latitude: 10.9585,
        longitude: 78.0791,
        streetName: 'Jawahar Bazaar Road',
        locality: 'Jawahar Bazaar',
        city: 'Karur',
        taluk: 'Karur Taluk',
        district: 'Karur',
        state: 'Tamil Nadu',
        pinCode: '639001',
        country: 'India',
        locationSource: 'GPS',
        locationAccuracyMeters: 12,
        locationConfirmed: true,
        imageData: '/src/assets/images/sample_crack_alligator_1796977517163.jpg',
      }),
    });
    expect(gpsReport.status).toBe(201);
    expect(gpsReport.body.report.location_source).toBe('GPS');
    expect(gpsReport.body.report.location_accuracy_meters).toBe(12);
    expect(gpsReport.body.report.location_confirmed).toBe(1);
    expect(gpsReport.body.report.city).toBe('Karur');
    expect(gpsReport.body.report.state).toBe('Tamil Nadu');
    expect(gpsReport.body.report.pin_code).toBe('639001');
    expect(gpsReport.body.report.country).toBe('India');
    expect(gpsReport.body.report.formatted_address).toBe(
      'Jawahar Bazaar Road, Jawahar Bazaar, Karur, Karur Taluk, Tamil Nadu, 639001, India'
    );

    const manualReport = await apiFetch('/api/reports', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'Manual Address Entry Pothole in Kochi',
        description: 'Submitted manually after permission denied fallback',
        damageType: 'POTHOLE',
        severity: 'MEDIUM',
        latitude: 9.939,
        longitude: 76.2705,
        streetName: 'Banerji Road',
        locality: 'Kacheripady',
        city: 'Kochi',
        taluk: 'Kanayannur',
        district: 'Ernakulam',
        state: 'Kerala',
        pinCode: '682018',
        country: 'India',
        locationSource: 'MANUAL',
        locationAccuracyMeters: null,
        locationConfirmed: true,
        imageData: '/src/assets/images/sample_pothole_severe_1796977516470.jpg',
      }),
    });
    expect(manualReport.status).toBe(201);
    expect(manualReport.body.report.location_source).toBe('MANUAL');
    expect(manualReport.body.report.location_accuracy_meters).toBeNull();
    expect(manualReport.body.report.state).toBe('Kerala');

    // Verify State, District, and City filtering on India Road Damage Map API
    const stateFilterRes = await apiFetch('/api/reports?state=Kerala&city=Kochi', {
      headers: { Authorization: `Bearer ${citizenToken}` },
    });
    expect(stateFilterRes.status).toBe(200);
    expect(stateFilterRes.body.reports.every((r: { state: string }) => r.state === 'Kerala')).toBe(true);
    expect(stateFilterRes.body.reports.length).toBeGreaterThanOrEqual(2);

    const invalidLat = await apiFetch('/api/reports', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'Invalid Coordinates Report',
        description: 'Latitude out of bounds should fail validation',
        latitude: 95,
        longitude: 78.0,
        locationSource: 'MANUAL',
        imageData: '/src/assets/images/sample_pothole_severe_1796977516470.jpg',
      }),
    });
    expect(invalidLat.status).toBe(400);

    const invalidSource = await apiFetch('/api/reports', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'Invalid Location Source Report',
        description: 'Invalid locationSource enum should fail validation',
        latitude: 13.08,
        longitude: 80.27,
        locationSource: 'SATELLITE_GUESS',
        imageData: '/src/assets/images/sample_pothole_severe_1796977516470.jpg',
      }),
    });
    expect(invalidSource.status).toBe(400);

    const badReverse = await apiFetch('/api/location/reverse?lat=999&lng=78.9', {
      headers: { Authorization: `Bearer ${citizenToken}` },
    });
    expect(badReverse.status).toBe(400);

    const badSearch = await apiFetch('/api/location/search?q=a', {
      headers: { Authorization: `Bearer ${citizenToken}` },
    });
    expect(badSearch.status).toBe(400);
  });

  it('classifies accuracy tiers, rejects stale/invalid GPS readings, and preserves original GPS on manual adjustment', async () => {
    expect(assessHorizontalAccuracy(6).statusLabel).toBe('High accuracy');
    expect(assessHorizontalAccuracy(6).needsWarning).toBe(false);
    expect(assessHorizontalAccuracy(18).statusLabel).toBe('Good accuracy');
    expect(assessHorizontalAccuracy(18).needsWarning).toBe(false);
    expect(assessHorizontalAccuracy(32).statusLabel).toBe('Moderate accuracy');
    expect(assessHorizontalAccuracy(32).needsWarning).toBe(true);
    expect(assessHorizontalAccuracy(75).statusLabel).toBe('Low accuracy');
    expect(assessHorizontalAccuracy(75).needsWarning).toBe(true);
    expect(assessHorizontalAccuracy(null).statusLabel).toBe('GPS unavailable');
    expect(assessHorizontalAccuracy(null).displayMeters).toBe('Unavailable');

    const staleCheck = validateGpsReading(13.0827, 80.2707, 10, Date.now() - 180_000, 60_000);
    expect(staleCheck.valid).toBe(false);
    const nullIsland = validateGpsReading(0, 0, 5, Date.now(), 60_000);
    expect(nullIsland.valid).toBe(false);
    const freshCheck = validateGpsReading(12.9716, 77.5946, 9.4, Date.now(), 60_000);
    expect(freshCheck.valid).toBe(true);

    const gpsTimestamp = new Date().toISOString();
    const adjustedReport = await apiFetch('/api/reports', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'Marker Adjusted Across NH-44 Intersection',
        description: 'GPS fix recorded on footpath, pin moved to damaged highway lane; reverse geocode omitted.',
        damageType: 'POTHOLE',
        severity: 'HIGH',
        latitude: 17.386,
        longitude: 78.487,
        formattedAddress: '',
        locationSource: 'MANUAL',
        horizontalAccuracyMeters: null,
        locationTimestamp: gpsTimestamp,
        originalGpsLatitude: 17.3855,
        originalGpsLongitude: 78.4867,
        originalGpsAccuracyMeters: 8.2,
        originalGpsTimestamp: gpsTimestamp,
        locationConfirmed: true,
        imageData: '/src/assets/images/sample_pothole_severe_1796977516470.jpg',
      }),
    });

    expect(adjustedReport.status).toBe(201);
    expect(adjustedReport.body.report.latitude).toBe(17.386);
    expect(adjustedReport.body.report.longitude).toBe(78.487);
    expect(adjustedReport.body.report.original_gps_latitude).toBe(17.3855);
    expect(adjustedReport.body.report.original_gps_longitude).toBe(78.4867);
    expect(adjustedReport.body.report.original_gps_accuracy_meters).toBe(8.2);
    expect(adjustedReport.body.report.location_timestamp).toBe(gpsTimestamp);
    expect(adjustedReport.body.report.formatted_address).toBe('17.38600, 78.48700');
  });
});
