import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import type Database from 'better-sqlite3';
import {
  analyzeRoadImageWithGemini,
  isGeminiConfigured,
  runDemoModeDetection,
} from './ai.ts';
import { getDb } from './db.ts';
import { findPotentialDuplicates, haversineMeters } from './geo.ts';
import {
  formatIndianAddressParts,
  geocodeAddressQuery,
  reverseGeocodeCoords,
} from './location.ts';
import {
  computeImageSha256FromUrl,
  ensureUploadsDir,
  hashPassword,
  type JwtPayload,
  saveBase64Image,
  signJwt,
  UPLOADS_DIR,
  verifyJwt,
  verifyPassword,
} from './security.ts';

export interface AuthedRequest extends Request {
  user?: JwtPayload;
}

export function createApiApp(customDb?: Database.Database): express.Express {
  const app = express();
  const db = customDb ?? getDb();
  ensureUploadsDir();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  // Helper: write audit log
  const logAudit = (
    actorId: number | null,
    action: string,
    entityType: string,
    entityId: number | null,
    details: Record<string, unknown> = {}
  ) => {
    db.prepare(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details_json)
       VALUES (?, ?, ?, ?, ?)`
    ).run(actorId, action, entityType, entityId, JSON.stringify(details));
  };

  // Helper: read numeric setting
  const getSettingNumber = (key: string, fallback: number): number => {
    const row = db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined;
    const num = row ? Number(row.value) : NaN;
    return Number.isFinite(num) ? num : fallback;
  };

  // Auth middleware
  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = verifyJwt(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return;
    }
    const dbUser = db
      .prepare('SELECT id, email, name, role, is_active FROM users WHERE id = ?')
      .get(payload.sub) as
      | { id: number; email: string; name: string; role: 'ADMIN' | 'INSPECTOR' | 'CITIZEN'; is_active: number }
      | undefined;

    if (!dbUser || dbUser.is_active !== 1) {
      res.status(401).json({ error: 'User account is inactive or missing.' });
      return;
    }
    req.user = {
      ...payload,
      role: dbUser.role,
      name: dbUser.name,
      email: dbUser.email,
    };
    next();
  };

  const requireRole = (...roles: Array<'ADMIN' | 'INSPECTOR' | 'CITIZEN'>) => {
    return (req: AuthedRequest, res: Response, next: NextFunction) => {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!roles.includes(req.user.role)) {
        res.status(403).json({ error: `Access denied. Required role: ${roles.join(' or ')}.` });
        return;
      }
      next();
    };
  };

  // --------------------------------------------------------------------------
  // Health & Public Overview
  // --------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    const activeModel = db
      .prepare("SELECT version_tag, architecture, status FROM ai_model_versions WHERE status = 'ACTIVE' LIMIT 1")
      .get();
    res.json({
      status: 'ok',
      service: 'RoadMind API',
      geminiConfigured: isGeminiConfigured(),
      activeModel: activeModel ?? null,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/public/stats', (_req, res) => {
    const totals = db
      .prepare(
        `SELECT
          COUNT(*) AS totalReports,
          SUM(CASE WHEN status IN ('VERIFIED', 'REPAIR_ASSIGNED', 'IN_REPAIR', 'REPAIRED', 'CLOSED') THEN 1 ELSE 0 END) AS verifiedReports,
          SUM(CASE WHEN status IN ('REPAIRED', 'CLOSED') THEN 1 ELSE 0 END) AS repairedReports,
          SUM(CASE WHEN is_potential_duplicate = 1 OR status = 'DUPLICATE' THEN 1 ELSE 0 END) AS duplicatesFlagged
        FROM road_reports`
      )
      .get() as Record<string, number>;

    const activeModel = db
      .prepare(
        `SELECT version_tag, architecture, map50_score, inspector_agreement_rate
         FROM ai_model_versions WHERE status = 'ACTIVE' LIMIT 1`
      )
      .get() as Record<string, unknown> | undefined;

    res.json({
      totalReports: totals.totalReports || 0,
      verifiedReports: totals.verifiedReports || 0,
      repairedReports: totals.repairedReports || 0,
      duplicatesFlagged: totals.duplicatesFlagged || 0,
      activeModel: activeModel ?? null,
      isSampleDatasetIncluded: true,
    });
  });

  // --------------------------------------------------------------------------
  // Authentication & Profile
  // --------------------------------------------------------------------------
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, phone } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      phone?: string;
    };

    const cleanName = String(name ?? '').trim();
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const rawPassword = String(password ?? '');

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (rawPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(rawPassword);
    const result = db
      .prepare(
        `INSERT INTO users (email, name, password_hash, role, phone, department, is_active)
         VALUES (?, ?, ?, 'CITIZEN', ?, 'Public Reporter', 1)`
      )
      .run(cleanEmail, cleanName, passwordHash, String(phone ?? '').trim());

    const userId = Number(result.lastInsertRowid);
    const user = db
      .prepare('SELECT id, email, name, role, phone, department, is_active, created_at FROM users WHERE id = ?')
      .get(userId) as {
      id: number;
      email: string;
      name: string;
      role: 'CITIZEN';
      phone: string;
      department: string;
      is_active: number;
      created_at: string;
    };

    logAudit(userId, 'USER_REGISTERED', 'user', userId, { role: 'CITIZEN' });
    const token = signJwt({ sub: user.id, email: user.email, role: user.role, name: user.name });
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const rawPassword = String(password ?? '');

    if (!cleanEmail || !rawPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const userRow = db
      .prepare(
        'SELECT id, email, name, password_hash, role, phone, department, is_active, created_at FROM users WHERE email = ?'
      )
      .get(cleanEmail) as
      | {
          id: number;
          email: string;
          name: string;
          password_hash: string;
          role: 'ADMIN' | 'INSPECTOR' | 'CITIZEN';
          phone: string;
          department: string;
          is_active: number;
          created_at: string;
        }
      | undefined;

    if (!userRow || !verifyPassword(rawPassword, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (userRow.is_active !== 1) {
      res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
      return;
    }

    const token = signJwt({
      sub: userRow.id,
      email: userRow.email,
      role: userRow.role,
      name: userRow.name,
    });
    const { password_hash: _removed, ...safeUser } = userRow;
    logAudit(userRow.id, 'USER_LOGIN', 'user', userRow.id);
    res.json({ token, user: safeUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = db
      .prepare('SELECT id, email, name, role, phone, department, is_active, created_at FROM users WHERE id = ?')
      .get(req.user!.sub);
    res.json({ user });
  });

  app.patch('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const { name, phone, department, currentPassword, newPassword } = req.body as {
      name?: string;
      phone?: string;
      department?: string;
      currentPassword?: string;
      newPassword?: string;
    };

    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.sub) as {
      id: number;
      name: string;
      phone: string;
      department: string;
      password_hash: string;
    };

    let nextPasswordHash = existing.password_hash;
    if (newPassword) {
      if (!currentPassword || !verifyPassword(currentPassword, existing.password_hash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      nextPasswordHash = hashPassword(newPassword);
    }

    const nextName = name && name.trim().length >= 2 ? name.trim() : existing.name;
    const nextPhone = phone !== undefined ? String(phone).trim() : existing.phone;
    const nextDept = department !== undefined ? String(department).trim() : existing.department;

    db.prepare(
      `UPDATE users SET name = ?, phone = ?, department = ?, password_hash = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextName, nextPhone, nextDept, nextPasswordHash, req.user!.sub);

    const updated = db
      .prepare('SELECT id, email, name, role, phone, department, is_active, created_at FROM users WHERE id = ?')
      .get(req.user!.sub);
    res.json({ user: updated });
  });

  // --------------------------------------------------------------------------
  // User Management
  // --------------------------------------------------------------------------
  app.get('/api/users', requireAuth, requireRole('ADMIN', 'INSPECTOR'), (req: AuthedRequest, res) => {
    const roleFilter = req.query.role ? String(req.query.role) : null;
    const users = roleFilter
      ? db
          .prepare(
            `SELECT id, email, name, role, phone, department, is_active, created_at
             FROM users WHERE role = ? ORDER BY created_at DESC`
          )
          .all(roleFilter)
      : db
          .prepare(
            `SELECT id, email, name, role, phone, department, is_active, created_at
             FROM users ORDER BY created_at DESC`
          )
          .all();
    res.json({ users });
  });

  app.patch('/api/users/:id', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const { role, is_active, department } = req.body as {
      role?: 'ADMIN' | 'INSPECTOR' | 'CITIZEN';
      is_active?: boolean | number;
      department?: string;
    };

    const user = db.prepare('SELECT id, role, is_active, department FROM users WHERE id = ?').get(targetId) as
      | { id: number; role: string; is_active: number; department: string }
      | undefined;
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const nextRole =
      role && ['ADMIN', 'INSPECTOR', 'CITIZEN'].includes(role) ? role : user.role;
    const nextActive =
      is_active !== undefined ? (is_active ? 1 : 0) : user.is_active;
    const nextDept = department !== undefined ? String(department).trim() : user.department;

    if (targetId === req.user!.sub && nextActive === 0) {
      res.status(400).json({ error: 'Administrators cannot deactivate their own active account.' });
      return;
    }

    db.prepare(
      `UPDATE users SET role = ?, is_active = ?, department = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(nextRole, nextActive, nextDept, targetId);

    logAudit(req.user!.sub, 'USER_UPDATED', 'user', targetId, { role: nextRole, is_active: nextActive });
    const updated = db
      .prepare('SELECT id, email, name, role, phone, department, is_active, created_at FROM users WHERE id = ?')
      .get(targetId);
    res.json({ user: updated });
  });

  // --------------------------------------------------------------------------
  // AI Road Damage Detection
  // --------------------------------------------------------------------------
  app.post('/api/ai/analyze', requireAuth, async (req: AuthedRequest, res) => {
    const { imageData, mode, hintText } = req.body as {
      imageData?: string;
      mode?: 'live' | 'demo';
      hintText?: string;
    };

    if (!imageData) {
      res.status(400).json({ error: 'Image payload is required for AI analysis.' });
      return;
    }

    if (mode === 'demo') {
      const result = runDemoModeDetection(hintText ?? '');
      res.json({ result });
      return;
    }

    try {
      const result = await analyzeRoadImageWithGemini(imageData);
      res.json({ result });
    } catch (err) {
      const errorObj = err as Error & { code?: string; statusCode?: number };
      const status = errorObj.statusCode || 502;
      res.status(status).json({
        error: errorObj.message || 'AI image analysis failed.',
        code: errorObj.code || 'AI_UPSTREAM_ERROR',
        demoModeAvailable: true,
      });
    }
  });

  // --------------------------------------------------------------------------
  // Duplicate Check & Road Reports
  // --------------------------------------------------------------------------
  app.post('/api/reports/check-duplicates', requireAuth, (req, res) => {
    const { latitude, longitude, imageSha256 } = req.body as {
      latitude?: number;
      longitude?: number;
      imageSha256?: string;
    };
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid latitude and longitude are required.' });
      return;
    }

    const radius = getSettingNumber('duplicate_radius_meters', 75);
    const windowHours = getSettingNumber('duplicate_window_hours', 168);
    const candidates = findPotentialDuplicates(db, lat, lng, radius, windowHours, imageSha256 ?? null);
    res.json({
      radiusMeters: radius,
      windowHours,
      duplicates: candidates,
    });
  });

  // --------------------------------------------------------------------------
  // Location Geocoding & Reverse Geocoding
  // --------------------------------------------------------------------------
  app.get('/api/location/reverse', requireAuth, async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required.' });
      return;
    }
    const result = await reverseGeocodeCoords(lat, lng);
    res.json(result);
  });

  app.get('/api/location/search', requireAuth, async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) {
      res.status(400).json({ error: 'Search query must be at least 2 characters.' });
      return;
    }
    const result = await geocodeAddressQuery(q);
    res.json(result);
  });

  app.get('/api/reports', requireAuth, (req: AuthedRequest, res) => {
    const {
      status,
      severity,
      damageType,
      state,
      district,
      city,
      search,
      mine,
      assignedToMe,
      nearLat,
      nearLng,
      radiusMeters,
    } = req.query as Record<string, string | undefined>;

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (status && status !== 'ALL') {
      conditions.push('r.status = ?');
      params.push(status);
    }
    if (severity && severity !== 'ALL') {
      conditions.push('r.severity = ?');
      params.push(severity);
    }
    if (damageType && damageType !== 'ALL') {
      conditions.push('r.damage_type = ?');
      params.push(damageType);
    }
    if (state && state !== 'ALL') {
      conditions.push('LOWER(r.state) = LOWER(?)');
      params.push(state.trim());
    }
    if (district && district !== 'ALL') {
      conditions.push('LOWER(r.district) LIKE LOWER(?)');
      params.push(`%${district.trim()}%`);
    }
    if (city && city !== 'ALL') {
      conditions.push('LOWER(r.city) LIKE LOWER(?)');
      params.push(`%${city.trim()}%`);
    }
    if (mine === 'true') {
      conditions.push('r.citizen_id = ?');
      params.push(req.user!.sub);
    }
    if (assignedToMe === 'true') {
      conditions.push('r.assigned_inspector_id = ?');
      params.push(req.user!.sub);
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      conditions.push(
        '(r.title LIKE ? OR r.address LIKE ? OR r.formatted_address LIKE ? OR r.road_name LIKE ? OR r.city LIKE ? OR r.district LIKE ? OR r.state LIKE ? OR r.pin_code LIKE ? OR r.tracking_code LIKE ?)'
      );
      params.push(q, q, q, q, q, q, q, q, q);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT r.*,
                c.name AS citizen_name, c.email AS citizen_email,
                i.name AS inspector_name,
                d.inference_mode, d.confidence_score, d.bboxes_json
         FROM road_reports r
         JOIN users c ON c.id = r.citizen_id
         LEFT JOIN users i ON i.id = r.assigned_inspector_id
         LEFT JOIN damage_detections d ON d.id = (
           SELECT dd.id FROM damage_detections dd WHERE dd.report_id = r.id ORDER BY dd.id DESC LIMIT 1
         )
         ${whereClause}
         ORDER BY r.created_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    let filtered: Array<Record<string, unknown> & { distanceMeters?: number }> = rows.map((row) => ({
      ...row,
      bboxes: JSON.parse(String(row.bboxes_json || '[]')),
    }));

    if (nearLat && nearLng) {
      const nLat = Number(nearLat);
      const nLng = Number(nearLng);
      const rad = Number(radiusMeters || 1500);
      if (Number.isFinite(nLat) && Number.isFinite(nLng)) {
        filtered = filtered
          .map((item) => ({
            ...item,
            distanceMeters: Math.round(
              haversineMeters(nLat, nLng, Number(item.latitude), Number(item.longitude))
            ),
          }))
          .filter((item) => (item.distanceMeters ?? Infinity) <= rad)
          .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
      }
    }

    res.json({ reports: filtered });
  });

  app.get('/api/reports/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid report ID.' });
      return;
    }

    const report = db
      .prepare(
        `SELECT r.*, c.name AS citizen_name, c.email AS citizen_email, i.name AS inspector_name
         FROM road_reports r
         JOIN users c ON c.id = r.citizen_id
         LEFT JOIN users i ON i.id = r.assigned_inspector_id
         WHERE r.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!report) {
      res.status(404).json({ error: 'Road report not found.' });
      return;
    }

    const detections = (
      db
        .prepare(
          `SELECT d.*, m.version_tag AS model_version_tag
           FROM damage_detections d
           LEFT JOIN ai_model_versions m ON m.id = d.model_version_id
           WHERE d.report_id = ?
           ORDER BY d.id DESC`
        )
        .all(id) as Array<Record<string, unknown>>
    ).map((d) => ({
      ...d,
      detections: JSON.parse(String(d.bboxes_json || '[]')),
    }));

    const images = db
      .prepare('SELECT * FROM report_images WHERE report_id = ? ORDER BY id ASC')
      .all(id);

    const inspections = db
      .prepare(
        `SELECT ins.*, u.name AS inspector_name
         FROM inspections ins
         JOIN users u ON u.id = ins.inspector_id
         WHERE ins.report_id = ?
         ORDER BY ins.created_at DESC`
      )
      .all(id);

    const repairTasks = db
      .prepare('SELECT * FROM repair_tasks WHERE report_id = ? ORDER BY created_at DESC')
      .all(id) as Array<Record<string, unknown>>;

    const repairEvidence = db
      .prepare(
        `SELECT re.* FROM repair_evidence re
         JOIN repair_tasks rt ON rt.id = re.repair_task_id
         WHERE rt.report_id = ?
         ORDER BY re.created_at ASC`
      )
      .all(id);

    const duplicateTarget = report.duplicate_of_report_id
      ? db
          .prepare('SELECT id, tracking_code, title, status FROM road_reports WHERE id = ?')
          .get(Number(report.duplicate_of_report_id))
      : null;

    const nearbyDuplicates = findPotentialDuplicates(
      db,
      Number(report.latitude),
      Number(report.longitude),
      getSettingNumber('duplicate_radius_meters', 75),
      getSettingNumber('duplicate_window_hours', 168),
      null,
      id
    );

    res.json({
      report,
      detections,
      images,
      inspections,
      repairTasks,
      repairEvidence,
      duplicateTarget,
      nearbyDuplicates,
    });
  });

  app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
    const {
      title,
      description,
      damageType,
      severity,
      latitude,
      longitude,
      address,
      roadName,
      formattedAddress,
      streetName,
      locality,
      city,
      taluk,
      district,
      state,
      pinCode,
      country,
      locationSource,
      locationAccuracyMeters,
      horizontalAccuracyMeters,
      locationTimestamp,
      originalGpsLatitude,
      originalGpsLongitude,
      originalGpsAccuracyMeters,
      originalGpsTimestamp,
      locationConfirmed,
      imageData,
      detectionResult,
    } = req.body as {
      title?: string;
      description?: string;
      damageType?: string;
      severity?: string;
      latitude?: number;
      longitude?: number;
      address?: string;
      roadName?: string;
      formattedAddress?: string;
      streetName?: string;
      locality?: string;
      city?: string;
      taluk?: string;
      district?: string;
      state?: string;
      pinCode?: string;
      country?: string;
      locationSource?: string;
      locationAccuracyMeters?: number | null;
      horizontalAccuracyMeters?: number | null;
      locationTimestamp?: string | null;
      originalGpsLatitude?: number | null;
      originalGpsLongitude?: number | null;
      originalGpsAccuracyMeters?: number | null;
      originalGpsTimestamp?: string | null;
      locationConfirmed?: boolean;
      imageData?: string;
      detectionResult?: {
        inferenceMode?: 'GEMINI_VISION' | 'DEMO_MODE';
        primaryDamageType?: string;
        estimatedSeverity?: string;
        confidenceScore?: number;
        summary?: string;
        detections?: unknown[];
      };
    };

    const cleanTitle = String(title ?? '').trim();
    const cleanDesc = String(description ?? '').trim();
    const lat = Number(latitude);
    const lng = Number(longitude);

    if (cleanTitle.length < 4) {
      res.status(400).json({ error: 'Report title must be at least 4 characters.' });
      return;
    }
    if (cleanDesc.length < 6) {
      res.status(400).json({ error: 'Please include a short description of the road damage.' });
      return;
    }
    if (
      latitude === undefined ||
      longitude === undefined ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required.' });
      return;
    }
    const rawSource = String(locationSource ?? 'GPS').toUpperCase();
    if (rawSource !== 'GPS' && rawSource !== 'MANUAL') {
      res.status(400).json({ error: 'locationSource must be GPS or MANUAL.' });
      return;
    }
    const rawAccInput = horizontalAccuracyMeters ?? locationAccuracyMeters;
    const parsedAccuracy =
      rawAccInput !== undefined && rawAccInput !== null && Number.isFinite(Number(rawAccInput))
        ? Math.max(0, Number(rawAccInput))
        : null;

    const origLat =
      originalGpsLatitude !== undefined &&
      originalGpsLatitude !== null &&
      Number.isFinite(Number(originalGpsLatitude)) &&
      Number(originalGpsLatitude) >= -90 &&
      Number(originalGpsLatitude) <= 90
        ? Number(originalGpsLatitude)
        : null;
    const origLng =
      originalGpsLongitude !== undefined &&
      originalGpsLongitude !== null &&
      Number.isFinite(Number(originalGpsLongitude)) &&
      Number(originalGpsLongitude) >= -180 &&
      Number(originalGpsLongitude) <= 180
        ? Number(originalGpsLongitude)
        : null;
    const origAcc =
      originalGpsAccuracyMeters !== undefined &&
      originalGpsAccuracyMeters !== null &&
      Number.isFinite(Number(originalGpsAccuracyMeters))
        ? Math.max(0, Number(originalGpsAccuracyMeters))
        : null;
    const cleanLocationTs = locationTimestamp ? String(locationTimestamp).trim() : null;
    const cleanOrigTs = originalGpsTimestamp ? String(originalGpsTimestamp).trim() : null;

    if (!imageData) {
      res.status(400).json({ error: 'A road damage photograph is required.' });
      return;
    }

    let finalImageUrl = '';
    let sha256: string | null = null;
    if (imageData.startsWith('data:image/')) {
      try {
        const saved = saveBase64Image(imageData, 'report');
        finalImageUrl = saved.imageUrl;
        sha256 = saved.sha256;
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    } else if (imageData.startsWith('/src/assets/images/') || imageData.startsWith('/uploads/')) {
      finalImageUrl = imageData;
      sha256 = computeImageSha256FromUrl(imageData);
    } else {
      res.status(400).json({ error: 'Invalid image source provided.' });
      return;
    }

    const radius = getSettingNumber('duplicate_radius_meters', 75);
    const windowHours = getSettingNumber('duplicate_window_hours', 168);
    const duplicates = findPotentialDuplicates(db, lat, lng, radius, windowHours, sha256);
    const topDup = duplicates[0];

    const finalDamageType = String(
      damageType || detectionResult?.primaryDamageType || 'POTHOLE'
    ).toUpperCase();
    const validSeverities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    const rawSeverity = String(severity || detectionResult?.estimatedSeverity || 'MEDIUM').toUpperCase();
    const finalSeverity = validSeverities.includes(rawSeverity) ? rawSeverity : 'MEDIUM';

    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM road_reports').get() as { cnt: number };
    const trackingCode = `RM-2026-${String(countRow.cnt + 1).padStart(3, '0')}-${Math.floor(10 + Math.random() * 89)}`;

    // Optional auto-assign inspector if enabled
    const autoAssignRow = db
      .prepare("SELECT value FROM platform_settings WHERE key = 'auto_assign_inspectors'")
      .get() as { value: string } | undefined;
    let assignedInspectorId: number | null = null;
    if (autoAssignRow?.value === 'true') {
      const insp = db
        .prepare("SELECT id FROM users WHERE role = 'INSPECTOR' AND is_active = 1 ORDER BY id ASC LIMIT 1")
        .get() as { id: number } | undefined;
      assignedInspectorId = insp?.id ?? null;
    }

    const cleanStreet = String(streetName ?? roadName ?? '').trim();
    const cleanLocality = String(locality ?? '').trim();
    const cleanCity = String(city ?? '').trim();
    const cleanTaluk = String(taluk ?? '').trim();
    const cleanDistrict = String(district ?? '').trim();
    const cleanState = String(state ?? '').trim();
    const cleanPin = String(pinCode ?? '').trim();
    const cleanCountry = String(country ?? 'India').trim() || 'India';
    const hasStructuredParts = Boolean(
      cleanStreet || cleanLocality || cleanCity || cleanTaluk || cleanDistrict || cleanState || cleanPin
    );
    const formattedFromParts = hasStructuredParts
      ? formatIndianAddressParts({
          street_name: cleanStreet,
          locality: cleanLocality,
          city: cleanCity,
          taluk: cleanTaluk,
          district: cleanDistrict,
          state: cleanState,
          pin_code: cleanPin,
          country: cleanCountry,
        })
      : '';
    const cleanFormatted =
      String(formattedAddress ?? address ?? '').trim() ||
      formattedFromParts ||
      `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const isConfirmed = locationConfirmed === false ? 0 : 1;

    const insertRes = db
      .prepare(
        `INSERT INTO road_reports (
          tracking_code, citizen_id, assigned_inspector_id, title, description,
          damage_type, severity, status, latitude, longitude, address, road_name,
          formatted_address, street_name, locality, city, taluk, district, state, pin_code, country,
          location_source, location_accuracy_meters, horizontal_accuracy_meters,
          location_timestamp, original_gps_latitude, original_gps_longitude,
          original_gps_accuracy_meters, original_gps_timestamp, location_confirmed,
          image_url, is_potential_duplicate, duplicate_of_report_id, duplicate_score
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        trackingCode,
        req.user!.sub,
        assignedInspectorId,
        cleanTitle,
        cleanDesc,
        finalDamageType,
        finalSeverity,
        lat,
        lng,
        cleanFormatted,
        cleanStreet,
        cleanFormatted,
        cleanStreet,
        cleanLocality,
        cleanCity,
        cleanTaluk,
        cleanDistrict,
        cleanState,
        cleanPin,
        cleanCountry,
        rawSource,
        parsedAccuracy,
        parsedAccuracy,
        cleanLocationTs,
        origLat,
        origLng,
        origAcc,
        cleanOrigTs,
        isConfirmed,
        finalImageUrl,
        topDup ? 1 : 0,
        topDup ? topDup.reportId : null,
        topDup ? topDup.similarityScore : 0
      );

    const reportId = Number(insertRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO report_images (report_id, uploader_id, image_type, image_url, sha256_hash)
       VALUES (?, ?, 'REPORT', ?, ?)`
    ).run(reportId, req.user!.sub, finalImageUrl, sha256);

    const activeModel = db
      .prepare("SELECT id FROM ai_model_versions WHERE status = 'ACTIVE' LIMIT 1")
      .get() as { id: number } | undefined;

    if (detectionResult) {
      db.prepare(
        `INSERT INTO damage_detections (
          report_id, model_version_id, inference_mode, primary_damage_type,
          estimated_severity, confidence_score, summary, bboxes_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        reportId,
        activeModel?.id ?? null,
        detectionResult.inferenceMode === 'GEMINI_VISION' ? 'GEMINI_VISION' : 'DEMO_MODE',
        finalDamageType,
        finalSeverity,
        Number(detectionResult.confidenceScore ?? 0),
        String(detectionResult.summary ?? 'Road damage report submitted.'),
        JSON.stringify(detectionResult.detections ?? [])
      );
    }

    // Notify inspector/admin
    if (assignedInspectorId) {
      db.prepare(
        `INSERT INTO notifications (user_id, title, message, related_report_id)
         VALUES (?, ?, ?, ?)`
      ).run(
        assignedInspectorId,
        topDup ? `Duplicate Flagged — ${trackingCode}` : `New Assigned Report — ${trackingCode}`,
        topDup
          ? `${cleanTitle} (${topDup.distanceMeters}m from ${topDup.trackingCode}).`
          : `${cleanTitle} requires field verification.`,
        reportId
      );
    }

    logAudit(req.user!.sub, 'REPORT_CREATED', 'road_report', reportId, {
      trackingCode,
      isPotentialDuplicate: Boolean(topDup),
    });

    const createdReport = db.prepare('SELECT * FROM road_reports WHERE id = ?').get(reportId);
    res.status(201).json({
      report: createdReport,
      duplicatesFound: duplicates,
    });
  });

  app.patch('/api/reports/:id/assign', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { inspectorId } = req.body as { inspectorId?: number };
    const report = db.prepare('SELECT id, tracking_code, title FROM road_reports WHERE id = ?').get(id) as
      | { id: number; tracking_code: string; title: string }
      | undefined;
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    const insp = db
      .prepare("SELECT id, name FROM users WHERE id = ? AND role IN ('INSPECTOR', 'ADMIN')")
      .get(Number(inspectorId)) as { id: number; name: string } | undefined;
    if (!insp) {
      res.status(400).json({ error: 'Invalid inspector selected.' });
      return;
    }

    db.prepare(
      `UPDATE road_reports SET assigned_inspector_id = ?, status = CASE WHEN status = 'SUBMITTED' THEN 'UNDER_REVIEW' ELSE status END,
       updated_at = datetime('now') WHERE id = ?`
    ).run(insp.id, id);

    db.prepare(
      `INSERT INTO notifications (user_id, title, message, related_report_id)
       VALUES (?, ?, ?, ?)`
    ).run(insp.id, `Inspection Assigned — ${report.tracking_code}`, report.title, id);

    logAudit(req.user!.sub, 'REPORT_ASSIGNED', 'road_report', id, { inspectorId: insp.id });
    res.json({ success: true, inspectorName: insp.name });
  });

  app.patch('/api/reports/:id/status', requireAuth, requireRole('ADMIN', 'INSPECTOR'), (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { status, duplicateOfReportId } = req.body as {
      status?: string;
      duplicateOfReportId?: number | null;
    };
    const validStatuses = [
      'SUBMITTED',
      'UNDER_REVIEW',
      'VERIFIED',
      'REPAIR_ASSIGNED',
      'IN_REPAIR',
      'REPAIRED',
      'CLOSED',
      'DUPLICATE',
      'REJECTED',
    ];
    if (!status || !validStatuses.includes(status)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    const report = db
      .prepare('SELECT id, citizen_id, tracking_code FROM road_reports WHERE id = ?')
      .get(id) as { id: number; citizen_id: number; tracking_code: string } | undefined;
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    db.prepare(
      `UPDATE road_reports
       SET status = ?, duplicate_of_report_id = COALESCE(?, duplicate_of_report_id), updated_at = datetime('now')
       WHERE id = ?`
    ).run(status, duplicateOfReportId ?? null, id);

    db.prepare(
      `INSERT INTO notifications (user_id, title, message, related_report_id)
       VALUES (?, ?, ?, ?)`
    ).run(
      report.citizen_id,
      `Status Updated — ${report.tracking_code}`,
      `Your road damage report status changed to ${status.replaceAll('_', ' ')}.`,
      id
    );

    logAudit(req.user!.sub, 'REPORT_STATUS_UPDATED', 'road_report', id, { status });
    res.json({ success: true, status });
  });

  // --------------------------------------------------------------------------
  // Inspector Verification & Self-Learning AI Feedback
  // --------------------------------------------------------------------------
  app.post(
    '/api/reports/:id/inspections',
    requireAuth,
    requireRole('INSPECTOR', 'ADMIN'),
    (req: AuthedRequest, res) => {
      const reportId = Number(req.params.id);
      const {
        verifiedDamageType,
        verifiedSeverity,
        statusDecision,
        notes,
        correctedBboxes,
        inspectionImageData,
      } = req.body as {
        verifiedDamageType?: string;
        verifiedSeverity?: string;
        statusDecision?: string;
        notes?: string;
        correctedBboxes?: unknown[];
        inspectionImageData?: string;
      };

      const report = db.prepare('SELECT * FROM road_reports WHERE id = ?').get(reportId) as
        | {
            id: number;
            citizen_id: number;
            tracking_code: string;
            damage_type: string;
            severity: string;
          }
        | undefined;
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }

      const validSeverities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
      const finalSeverity =
        verifiedSeverity && validSeverities.includes(verifiedSeverity)
          ? verifiedSeverity
          : report.severity;
      const finalType = verifiedDamageType || report.damage_type;
      const finalDecision = statusDecision || 'VERIFIED';

      let inspImageUrl: string | null = null;
      if (inspectionImageData && inspectionImageData.startsWith('data:image/')) {
        try {
          const saved = saveBase64Image(inspectionImageData, 'inspection');
          inspImageUrl = saved.imageUrl;
          db.prepare(
            `INSERT INTO report_images (report_id, uploader_id, image_type, image_url, sha256_hash)
             VALUES (?, ?, 'INSPECTION', ?, ?)`
          ).run(reportId, req.user!.sub, saved.imageUrl, saved.sha256);
        } catch (err) {
          res.status(400).json({ error: (err as Error).message });
          return;
        }
      }

      const latestDetection = db
        .prepare('SELECT * FROM damage_detections WHERE report_id = ? ORDER BY id DESC LIMIT 1')
        .get(reportId) as
        | { id: number; primary_damage_type: string; estimated_severity: string; bboxes_json: string }
        | undefined;

      const aiAgreed =
        latestDetection &&
        latestDetection.primary_damage_type === finalType &&
        latestDetection.estimated_severity === finalSeverity
          ? 1
          : 0;

      const insRes = db
        .prepare(
          `INSERT INTO inspections (
            report_id, inspector_id, verified_damage_type, verified_severity,
            status_decision, notes, ai_agreement, inspection_image_url
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          reportId,
          req.user!.sub,
          finalType,
          finalSeverity,
          finalDecision,
          String(notes ?? '').trim(),
          aiAgreed,
          inspImageUrl
        );

      db.prepare(
        `UPDATE road_reports
         SET damage_type = ?, severity = ?, status = ?, assigned_inspector_id = COALESCE(assigned_inspector_id, ?),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(finalType, finalSeverity, finalDecision, req.user!.sub, reportId);

      // Record AI feedback training sample for self-learning pipeline
      db.prepare(
        `INSERT INTO ai_feedback (
          report_id, detection_id, inspector_id, predicted_type, corrected_type,
          predicted_severity, corrected_severity, corrected_bboxes_json, feedback_notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        reportId,
        latestDetection?.id ?? null,
        req.user!.sub,
        latestDetection?.primary_damage_type ?? report.damage_type,
        finalType,
        latestDetection?.estimated_severity ?? report.severity,
        finalSeverity,
        JSON.stringify(
          correctedBboxes ??
            (latestDetection ? JSON.parse(latestDetection.bboxes_json || '[]') : [])
        ),
        String(notes ?? '').trim()
      );

      db.prepare(
        `INSERT INTO notifications (user_id, title, message, related_report_id)
         VALUES (?, ?, ?, ?)`
      ).run(
        report.citizen_id,
        `Inspection Completed — ${report.tracking_code}`,
        `Inspector verified damage as ${finalType.replaceAll('_', ' ')} (${finalSeverity}). Status: ${finalDecision.replaceAll('_', ' ')}.`,
        reportId
      );

      logAudit(req.user!.sub, 'INSPECTION_SUBMITTED', 'inspection', Number(insRes.lastInsertRowid), {
        reportId,
        aiAgreed: Boolean(aiAgreed),
      });

      res.status(201).json({
        success: true,
        inspectionId: Number(insRes.lastInsertRowid),
        aiAgreed: Boolean(aiAgreed),
      });
    }
  );

  // --------------------------------------------------------------------------
  // Repair Management & Before/After Evidence
  // --------------------------------------------------------------------------
  app.get('/api/repairs', requireAuth, (_req, res) => {
    const tasks = db
      .prepare(
        `SELECT rt.*, r.tracking_code, r.title AS report_title, r.address, r.severity,
                r.damage_type, r.image_url AS report_image_url, u.name AS assigned_by_name
         FROM repair_tasks rt
         JOIN road_reports r ON r.id = rt.report_id
         JOIN users u ON u.id = rt.assigned_by
         ORDER BY rt.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const evidenceRows = db
      .prepare('SELECT * FROM repair_evidence ORDER BY created_at ASC')
      .all() as Array<Record<string, unknown>>;

    const enriched = tasks.map((task) => ({
      ...task,
      evidence: evidenceRows.filter((e) => e.repair_task_id === task.id),
    }));

    res.json({ repairs: enriched });
  });

  app.post('/api/repairs', requireAuth, requireRole('ADMIN', 'INSPECTOR'), (req: AuthedRequest, res) => {
    const { reportId, crewName, priority, estimatedCost, scheduledDate, notes } = req.body as {
      reportId?: number;
      crewName?: string;
      priority?: string;
      estimatedCost?: number;
      scheduledDate?: string;
      notes?: string;
    };

    const rId = Number(reportId);
    const report = db
      .prepare('SELECT id, citizen_id, tracking_code, image_url FROM road_reports WHERE id = ?')
      .get(rId) as { id: number; citizen_id: number; tracking_code: string; image_url: string } | undefined;
    if (!report) {
      res.status(404).json({ error: 'Road report not found.' });
      return;
    }

    const cleanCrew = String(crewName ?? '').trim();
    if (cleanCrew.length < 2) {
      res.status(400).json({ error: 'Crew name is required.' });
      return;
    }

    const validPriorities = ['URGENT', 'HIGH', 'NORMAL', 'LOW'];
    const finalPriority = priority && validPriorities.includes(priority) ? priority : 'NORMAL';

    const insertRes = db
      .prepare(
        `INSERT INTO repair_tasks (
          report_id, assigned_by, crew_name, priority, status, estimated_cost, scheduled_date, notes
        ) VALUES (?, ?, ?, ?, 'SCHEDULED', ?, ?, ?)`
      )
      .run(
        rId,
        req.user!.sub,
        cleanCrew,
        finalPriority,
        Number(estimatedCost || 0),
        scheduledDate || new Date().toISOString().slice(0, 10),
        String(notes ?? '').trim()
      );

    const taskId = Number(insertRes.lastInsertRowid);

    // Automatically link original report image as BEFORE evidence if available
    db.prepare(
      `INSERT INTO repair_evidence (repair_task_id, uploaded_by, evidence_type, image_url, caption)
       VALUES (?, ?, 'BEFORE', ?, ?)`
    ).run(taskId, req.user!.sub, report.image_url, 'Initial reported road condition');

    db.prepare(
      `UPDATE road_reports SET status = 'REPAIR_ASSIGNED', updated_at = datetime('now') WHERE id = ?`
    ).run(rId);

    db.prepare(
      `INSERT INTO notifications (user_id, title, message, related_report_id)
       VALUES (?, ?, ?, ?)`
    ).run(
      report.citizen_id,
      `Repair Crew Scheduled — ${report.tracking_code}`,
      `${cleanCrew} assigned for ${scheduledDate || 'upcoming dispatch'}.`,
      rId
    );

    logAudit(req.user!.sub, 'REPAIR_CREATED', 'repair_task', taskId, { reportId: rId, crewName: cleanCrew });
    res.status(201).json({ id: taskId, success: true });
  });

  app.patch('/api/repairs/:id', requireAuth, requireRole('ADMIN', 'INSPECTOR'), (req: AuthedRequest, res) => {
    const taskId = Number(req.params.id);
    const { status, actualCost, completedDate, notes } = req.body as {
      status?: string;
      actualCost?: number;
      completedDate?: string;
      notes?: string;
    };

    const task = db
      .prepare(
        `SELECT rt.*, r.citizen_id, r.tracking_code
         FROM repair_tasks rt
         JOIN road_reports r ON r.id = rt.report_id
         WHERE rt.id = ?`
      )
      .get(taskId) as
      | { id: number; report_id: number; citizen_id: number; tracking_code: string; status: string; actual_cost: number; completed_date: string | null; notes: string }
      | undefined;

    if (!task) {
      res.status(404).json({ error: 'Repair task not found.' });
      return;
    }

    const validStatuses = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'VERIFIED'];
    const nextStatus = status && validStatuses.includes(status) ? status : task.status;
    const nextCost = actualCost !== undefined ? Number(actualCost) : task.actual_cost;
    const nextCompleted =
      completedDate !== undefined
        ? completedDate
        : nextStatus === 'COMPLETED' || nextStatus === 'VERIFIED'
        ? task.completed_date || new Date().toISOString().slice(0, 10)
        : task.completed_date;
    const nextNotes = notes !== undefined ? String(notes).trim() : task.notes;

    db.prepare(
      `UPDATE repair_tasks
       SET status = ?, actual_cost = ?, completed_date = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, nextCost, nextCompleted, nextNotes, taskId);

    const reportStatusMap: Record<string, string> = {
      SCHEDULED: 'REPAIR_ASSIGNED',
      IN_PROGRESS: 'IN_REPAIR',
      COMPLETED: 'REPAIRED',
      VERIFIED: 'REPAIRED',
    };
    const nextReportStatus = reportStatusMap[nextStatus];
    if (nextReportStatus) {
      db.prepare(`UPDATE road_reports SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextReportStatus,
        task.report_id
      );
    }

    db.prepare(
      `INSERT INTO notifications (user_id, title, message, related_report_id)
       VALUES (?, ?, ?, ?)`
    ).run(
      task.citizen_id,
      `Repair ${nextStatus.replaceAll('_', ' ')} — ${task.tracking_code}`,
      `Repair work status updated to ${nextStatus.replaceAll('_', ' ')}.`,
      task.report_id
    );

    logAudit(req.user!.sub, 'REPAIR_UPDATED', 'repair_task', taskId, { status: nextStatus });
    res.json({ success: true, status: nextStatus });
  });

  app.post(
    '/api/repairs/:id/evidence',
    requireAuth,
    requireRole('ADMIN', 'INSPECTOR'),
    (req: AuthedRequest, res) => {
      const taskId = Number(req.params.id);
      const { evidenceType, imageData, caption } = req.body as {
        evidenceType?: 'BEFORE' | 'AFTER';
        imageData?: string;
        caption?: string;
      };

      const task = db.prepare('SELECT id, report_id FROM repair_tasks WHERE id = ?').get(taskId) as
        | { id: number; report_id: number }
        | undefined;
      if (!task) {
        res.status(404).json({ error: 'Repair task not found.' });
        return;
      }

      const type = evidenceType === 'BEFORE' ? 'BEFORE' : 'AFTER';
      let imageUrl = '';
      let sha256: string | null = null;
      if (imageData && imageData.startsWith('data:image/')) {
        try {
          const saved = saveBase64Image(imageData, `repair_${type.toLowerCase()}`);
          imageUrl = saved.imageUrl;
          sha256 = saved.sha256;
        } catch (err) {
          res.status(400).json({ error: (err as Error).message });
          return;
        }
      } else if (imageData && (imageData.startsWith('/src/assets/images/') || imageData.startsWith('/uploads/'))) {
        imageUrl = imageData;
      } else {
        res.status(400).json({ error: 'Valid image is required for repair evidence.' });
        return;
      }

      const evRes = db
        .prepare(
          `INSERT INTO repair_evidence (repair_task_id, uploaded_by, evidence_type, image_url, caption)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(taskId, req.user!.sub, type, imageUrl, String(caption ?? '').trim());

      db.prepare(
        `INSERT INTO report_images (report_id, uploader_id, image_type, image_url, sha256_hash)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        task.report_id,
        req.user!.sub,
        type === 'BEFORE' ? 'BEFORE_REPAIR' : 'AFTER_REPAIR',
        imageUrl,
        sha256
      );

      logAudit(req.user!.sub, 'REPAIR_EVIDENCE_UPLOADED', 'repair_evidence', Number(evRes.lastInsertRowid), {
        taskId,
        type,
      });

      res.status(201).json({
        id: Number(evRes.lastInsertRowid),
        image_url: imageUrl,
        evidence_type: type,
      });
    }
  );

  // --------------------------------------------------------------------------
  // Self-Learning AI: Datasets, Feedback & Model Governance
  // --------------------------------------------------------------------------
  app.get('/api/datasets', requireAuth, requireRole('ADMIN', 'INSPECTOR'), (_req, res) => {
    const datasets = db
      .prepare(
        `SELECT d.*, u.name AS created_by_name
         FROM dataset_versions d
         LEFT JOIN users u ON u.id = d.created_by
         ORDER BY d.id DESC`
      )
      .all();

    const feedbackSamples = (
      db
        .prepare(
          `SELECT f.*, r.tracking_code, r.image_url, r.title, u.name AS inspector_name
           FROM ai_feedback f
           JOIN road_reports r ON r.id = f.report_id
           JOIN users u ON u.id = f.inspector_id
           ORDER BY f.created_at DESC`
        )
        .all() as Array<Record<string, unknown>>
    ).map((s) => ({
      ...s,
      correctedBboxes: JSON.parse(String(s.corrected_bboxes_json || '[]')),
    }));

    res.json({ datasets, feedbackSamples });
  });

  app.post('/api/datasets', requireAuth, requireRole('ADMIN', 'INSPECTOR'), (req: AuthedRequest, res) => {
    const { versionTag, description } = req.body as { versionTag?: string; description?: string };
    const cleanTag = String(versionTag ?? '').trim();
    if (cleanTag.length < 3) {
      res.status(400).json({ error: 'Dataset version tag is required (e.g., ds-v1.1-feedback).' });
      return;
    }

    const exists = db.prepare('SELECT id FROM dataset_versions WHERE version_tag = ?').get(cleanTag);
    if (exists) {
      res.status(409).json({ error: 'Dataset version tag already exists.' });
      return;
    }

    const allFeedback = db
      .prepare(
        `SELECT f.id, f.report_id, f.corrected_type, f.corrected_severity, f.corrected_bboxes_json, r.image_url
         FROM ai_feedback f
         JOIN road_reports r ON r.id = f.report_id`
      )
      .all() as Array<Record<string, unknown>>;

    const insertRes = db
      .prepare(
        `INSERT INTO dataset_versions (version_tag, description, sample_count, created_by, status, manifest_json)
         VALUES (?, ?, ?, ?, 'READY', ?)`
      )
      .run(
        cleanTag,
        String(description ?? 'Curated inspector-verified road damage training snapshot.').trim(),
        allFeedback.length,
        req.user!.sub,
        JSON.stringify(allFeedback)
      );

    const dsId = Number(insertRes.lastInsertRowid);
    db.prepare('UPDATE ai_feedback SET included_in_dataset_id = ? WHERE included_in_dataset_id IS NULL').run(dsId);

    logAudit(req.user!.sub, 'DATASET_CREATED', 'dataset_version', dsId, {
      versionTag: cleanTag,
      sampleCount: allFeedback.length,
    });

    res.status(201).json({ id: dsId, versionTag: cleanTag, sampleCount: allFeedback.length });
  });

  app.get('/api/datasets/:id/export', requireAuth, requireRole('ADMIN', 'INSPECTOR'), (req, res) => {
    const id = Number(req.params.id);
    const dataset = db.prepare('SELECT * FROM dataset_versions WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!dataset) {
      res.status(404).json({ error: 'Dataset version not found.' });
      return;
    }
    res.json({
      versionTag: dataset.version_tag,
      sampleCount: dataset.sample_count,
      format: 'RoadMind-YOLO-JSON-v1',
      samples: JSON.parse(String(dataset.manifest_json || '[]')),
    });
  });

  app.get('/api/models', requireAuth, (_req, res) => {
    const models = db
      .prepare(
        `SELECT m.*, d.version_tag AS dataset_version_tag, u.name AS approved_by_name
         FROM ai_model_versions m
         LEFT JOIN dataset_versions d ON d.id = m.dataset_version_id
         LEFT JOIN users u ON u.id = m.approved_by
         ORDER BY m.id DESC`
      )
      .all();
    res.json({ models });
  });

  app.post('/api/models/train', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
    const { versionTag, architecture, datasetVersionId, notes } = req.body as {
      versionTag?: string;
      architecture?: string;
      datasetVersionId?: number;
      notes?: string;
    };

    const cleanTag = String(versionTag ?? '').trim();
    if (cleanTag.length < 3) {
      res.status(400).json({ error: 'Model version tag is required.' });
      return;
    }

    const exists = db.prepare('SELECT id FROM ai_model_versions WHERE version_tag = ?').get(cleanTag);
    if (exists) {
      res.status(409).json({ error: 'Model version tag already exists.' });
      return;
    }

    // Compute real inspector agreement rate from existing verified feedback!
    const agreementStats = db
      .prepare(
        `SELECT COUNT(*) AS total, SUM(ai_agreement) AS agreed
         FROM inspections`
      )
      .get() as { total: number; agreed: number | null };

    const agreementRate =
      agreementStats.total > 0
        ? Number(((agreementStats.agreed || 0) / agreementStats.total).toFixed(2))
        : null;

    // Candidate models are ALWAYS registered as CANDIDATE (never auto-deployed)
    // Evaluation metrics remain null until evaluated by ai-engine/evaluation/evaluate.py or admin benchmark entry.
    const insertRes = db
      .prepare(
        `INSERT INTO ai_model_versions (
          version_tag, architecture, dataset_version_id, status,
          precision_score, recall_score, map50_score, inspector_agreement_rate, notes
        ) VALUES (?, ?, ?, 'CANDIDATE', NULL, NULL, NULL, ?, ?)`
      )
      .run(
        cleanTag,
        String(architecture || 'YOLOv8m Fine-Tuned').trim(),
        datasetVersionId ? Number(datasetVersionId) : null,
        agreementRate,
        String(
          notes ||
            'Candidate training job registered. Execute ai-engine/training/train.py and evaluate.py to populate mAP@50 benchmarks before approval.'
        ).trim()
      );

    const modelId = Number(insertRes.lastInsertRowid);
    logAudit(req.user!.sub, 'MODEL_CANDIDATE_REGISTERED', 'ai_model', modelId, { versionTag: cleanTag });
    res.status(201).json({ id: modelId, status: 'CANDIDATE' });
  });

  app.patch('/api/models/:id/decision', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
    const modelId = Number(req.params.id);
    const { decision, precisionScore, recallScore, map50Score, notes } = req.body as {
      decision?: 'APPROVE_AND_ACTIVATE' | 'REJECT' | 'ROLLBACK_ACTIVATE';
      precisionScore?: number;
      recallScore?: number;
      map50Score?: number;
      notes?: string;
    };

    const model = db.prepare('SELECT * FROM ai_model_versions WHERE id = ?').get(modelId) as
      | Record<string, unknown>
      | undefined;
    if (!model) {
      res.status(404).json({ error: 'Model version not found.' });
      return;
    }

    if (decision === 'REJECT') {
      if (model.status === 'ACTIVE') {
        res.status(400).json({ error: 'Cannot reject the currently active production model. Roll back first.' });
        return;
      }
      db.prepare(
        `UPDATE ai_model_versions
         SET status = 'REJECTED', approved_by = ?, notes = COALESCE(?, notes), updated_at = datetime('now')
         WHERE id = ?`
      ).run(req.user!.sub, notes ?? null, modelId);
      logAudit(req.user!.sub, 'MODEL_REJECTED', 'ai_model', modelId);
      res.json({ success: true, status: 'REJECTED' });
      return;
    }

    if (decision === 'APPROVE_AND_ACTIVATE' || decision === 'ROLLBACK_ACTIVATE') {
      const tx = db.transaction(() => {
        db.prepare("UPDATE ai_model_versions SET status = 'ARCHIVED', updated_at = datetime('now') WHERE status = 'ACTIVE'").run();
        db.prepare(
          `UPDATE ai_model_versions
           SET status = 'ACTIVE',
               approved_by = ?,
               precision_score = COALESCE(?, precision_score),
               recall_score = COALESCE(?, recall_score),
               map50_score = COALESCE(?, map50_score),
               notes = COALESCE(?, notes),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          req.user!.sub,
          precisionScore ?? null,
          recallScore ?? null,
          map50Score ?? null,
          notes ?? null,
          modelId
        );
      });
      tx();

      logAudit(req.user!.sub, decision === 'ROLLBACK_ACTIVATE' ? 'MODEL_ROLLED_BACK' : 'MODEL_APPROVED', 'ai_model', modelId);
      res.json({ success: true, status: 'ACTIVE' });
      return;
    }

    res.status(400).json({ error: 'Invalid model governance decision.' });
  });

  // --------------------------------------------------------------------------
  // Analytics (100% Real DB Queries)
  // --------------------------------------------------------------------------
  app.get('/api/analytics', requireAuth, (_req, res) => {
    const kpis = db
      .prepare(
        `SELECT
          COUNT(*) AS totalReports,
          SUM(CASE WHEN status IN ('SUBMITTED', 'UNDER_REVIEW') THEN 1 ELSE 0 END) AS pendingReports,
          SUM(CASE WHEN status IN ('VERIFIED', 'REPAIR_ASSIGNED', 'IN_REPAIR') THEN 1 ELSE 0 END) AS verifiedActiveReports,
          SUM(CASE WHEN status IN ('REPAIRED', 'CLOSED') THEN 1 ELSE 0 END) AS completedRepairs,
          SUM(CASE WHEN is_potential_duplicate = 1 OR status = 'DUPLICATE' THEN 1 ELSE 0 END) AS duplicateFlagged
        FROM road_reports`
      )
      .get();

    const byCategory = db
      .prepare(
        `SELECT damage_type AS category, COUNT(*) AS count
         FROM road_reports
         GROUP BY damage_type
         ORDER BY count DESC`
      )
      .all();

    const bySeverity = db
      .prepare(
        `SELECT severity, COUNT(*) AS count
         FROM road_reports
         GROUP BY severity`
      )
      .all();

    const byStatus = db
      .prepare(
        `SELECT status, COUNT(*) AS count
         FROM road_reports
         GROUP BY status`
      )
      .all();

    const monthlyTrends = db
      .prepare(
        `SELECT substr(created_at, 1, 7) AS month,
                COUNT(*) AS total,
                SUM(CASE WHEN status IN ('REPAIRED', 'CLOSED') THEN 1 ELSE 0 END) AS repaired
         FROM road_reports
         GROUP BY substr(created_at, 1, 7)
         ORDER BY month ASC`
      )
      .all();

    const hotspots = db
      .prepare(
        `SELECT COALESCE(NULLIF(road_name, ''), 'Unspecified Corridor') AS corridor,
                COUNT(*) AS reportCount,
                SUM(CASE WHEN severity IN ('CRITICAL', 'HIGH') THEN 1 ELSE 0 END) AS highSeverityCount,
                AVG(latitude) AS avgLat,
                AVG(longitude) AS avgLng
         FROM road_reports
         GROUP BY corridor
         ORDER BY reportCount DESC
         LIMIT 8`
      )
      .all();

    const repairPerformance = db
      .prepare(
        `SELECT
          COUNT(*) AS totalTasks,
          SUM(CASE WHEN status IN ('COMPLETED', 'VERIFIED') THEN 1 ELSE 0 END) AS finishedTasks,
          ROUND(AVG(estimated_cost), 2) AS avgEstimatedCost,
          ROUND(AVG(CASE WHEN actual_cost > 0 THEN actual_cost ELSE NULL END), 2) AS avgActualCost
         FROM repair_tasks`
      )
      .get();

    const aiPerformance = db
      .prepare(
        `SELECT
          COUNT(*) AS totalInspections,
          SUM(ai_agreement) AS agreedCount
         FROM inspections`
      )
      .get() as { totalInspections: number; agreedCount: number | null };

    const agreementRate =
      aiPerformance.totalInspections > 0
        ? Math.round(((aiPerformance.agreedCount || 0) / aiPerformance.totalInspections) * 100)
        : 0;

    res.json({
      kpis,
      byCategory,
      bySeverity,
      byStatus,
      monthlyTrends,
      hotspots,
      repairPerformance,
      aiPerformance: {
        totalInspections: aiPerformance.totalInspections,
        agreedCount: aiPerformance.agreedCount || 0,
        agreementRatePercent: agreementRate,
      },
    });
  });

  // --------------------------------------------------------------------------
  // Notifications & Platform Settings
  // --------------------------------------------------------------------------
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT * FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 30`
      )
      .all(req.user!.sub);
    res.json({ notifications: rows });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.sub);
    res.json({ success: true });
  });

  app.patch('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.sub);
    res.json({ success: true });
  });

  app.get('/api/settings', requireAuth, (_req, res) => {
    const rows = db.prepare('SELECT key, value FROM platform_settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const settings: Record<string, string> = {};
    for (const r of rows) settings[r.key] = r.value;
    res.json({ settings });
  });

  app.patch('/api/settings', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
    const updates = req.body as Record<string, string | number | boolean>;
    const allowedKeys = [
      'duplicate_radius_meters',
      'duplicate_window_hours',
      'auto_assign_inspectors',
      'require_admin_model_approval',
    ];

    const upsert = db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    );

    for (const key of allowedKeys) {
      if (updates[key] !== undefined) {
        upsert.run(key, String(updates[key]));
      }
    }

    logAudit(req.user!.sub, 'SETTINGS_UPDATED', 'platform_settings', null, updates);
    const rows = db.prepare('SELECT key, value FROM platform_settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const settings: Record<string, string> = {};
    for (const r of rows) settings[r.key] = r.value;
    res.json({ settings });
  });

  app.get('/api/audit-logs', requireAuth, requireRole('ADMIN'), (_req, res) => {
    const logs = db
      .prepare(
        `SELECT a.*, u.name AS actor_name, u.role AS actor_role
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.created_at DESC
         LIMIT 100`
      )
      .all();
    res.json({ logs });
  });

  // Fallback for unknown API routes
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}

export function attachFrontendMiddleware(app: express.Express): void {
  const distDir = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}
