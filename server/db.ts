import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './security.ts';

let dbInstance: Database.Database | null = null;

export function getDb(customPath?: string): Database.Database {
  if (dbInstance && !customPath) return dbInstance;

  const targetPath =
    customPath ||
    process.env.ROADMIND_DB_PATH ||
    process.env.SQLITE_PATH ||
    path.resolve(process.cwd(), 'data', 'roadmind.db');

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(targetPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initSchema(db);
  seedInitialData(db);
  bootstrapAdmin(db);

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function resetDbInstance(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'INSPECTOR', 'CITIZEN')),
      phone TEXT DEFAULT '',
      department TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

    CREATE TABLE IF NOT EXISTS dataset_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version_tag TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      sample_count INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'READY' CHECK(status IN ('DRAFT', 'READY', 'ARCHIVED')),
      manifest_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_model_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version_tag TEXT NOT NULL UNIQUE,
      architecture TEXT NOT NULL,
      dataset_version_id INTEGER REFERENCES dataset_versions(id),
      status TEXT NOT NULL DEFAULT 'CANDIDATE' CHECK(status IN ('CANDIDATE', 'APPROVED', 'ACTIVE', 'REJECTED', 'ARCHIVED')),
      precision_score REAL,
      recall_score REAL,
      map50_score REAL,
      inspector_agreement_rate REAL,
      notes TEXT DEFAULT '',
      approved_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS road_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_code TEXT NOT NULL UNIQUE,
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      assigned_inspector_id INTEGER REFERENCES users(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      damage_type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
      status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN (
        'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REPAIR_ASSIGNED',
        'IN_REPAIR', 'REPAIRED', 'CLOSED', 'DUPLICATE', 'REJECTED'
      )),
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      address TEXT DEFAULT '',
      road_name TEXT DEFAULT '',
      formatted_address TEXT DEFAULT '',
      street_name TEXT DEFAULT '',
      locality TEXT DEFAULT '',
      city TEXT DEFAULT '',
      taluk TEXT DEFAULT '',
      district TEXT DEFAULT '',
      state TEXT DEFAULT '',
      pin_code TEXT DEFAULT '',
      country TEXT NOT NULL DEFAULT 'India',
      location_source TEXT NOT NULL DEFAULT 'GPS' CHECK(location_source IN ('GPS', 'MANUAL')),
      location_accuracy_meters REAL,
      horizontal_accuracy_meters REAL,
      location_timestamp TEXT,
      original_gps_latitude REAL,
      original_gps_longitude REAL,
      original_gps_accuracy_meters REAL,
      original_gps_timestamp TEXT,
      location_confirmed INTEGER NOT NULL DEFAULT 1,
      image_url TEXT NOT NULL,
      is_potential_duplicate INTEGER NOT NULL DEFAULT 0,
      duplicate_of_report_id INTEGER REFERENCES road_reports(id),
      duplicate_score REAL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_reports_status ON road_reports(status);
    CREATE INDEX IF NOT EXISTS idx_reports_severity ON road_reports(severity);
    CREATE INDEX IF NOT EXISTS idx_reports_citizen ON road_reports(citizen_id);
    CREATE INDEX IF NOT EXISTS idx_reports_inspector ON road_reports(assigned_inspector_id);
    CREATE INDEX IF NOT EXISTS idx_reports_coords ON road_reports(latitude, longitude);

    CREATE TABLE IF NOT EXISTS report_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
      uploader_id INTEGER NOT NULL REFERENCES users(id),
      image_type TEXT NOT NULL CHECK(image_type IN ('REPORT', 'INSPECTION', 'BEFORE_REPAIR', 'AFTER_REPAIR')),
      image_url TEXT NOT NULL,
      sha256_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS damage_detections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
      model_version_id INTEGER REFERENCES ai_model_versions(id),
      inference_mode TEXT NOT NULL CHECK(inference_mode IN ('GEMINI_VISION', 'DEMO_MODE')),
      primary_damage_type TEXT NOT NULL,
      estimated_severity TEXT NOT NULL CHECK(estimated_severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
      confidence_score REAL NOT NULL,
      summary TEXT NOT NULL,
      bboxes_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
      inspector_id INTEGER NOT NULL REFERENCES users(id),
      verified_damage_type TEXT NOT NULL,
      verified_severity TEXT NOT NULL CHECK(verified_severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
      status_decision TEXT NOT NULL,
      notes TEXT DEFAULT '',
      ai_agreement INTEGER NOT NULL DEFAULT 1,
      inspection_image_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS repair_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
      assigned_by INTEGER NOT NULL REFERENCES users(id),
      crew_name TEXT NOT NULL,
      priority TEXT NOT NULL CHECK(priority IN ('URGENT', 'HIGH', 'NORMAL', 'LOW')),
      status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK(status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'VERIFIED')),
      estimated_cost REAL DEFAULT 0,
      actual_cost REAL DEFAULT 0,
      scheduled_date TEXT,
      completed_date TEXT,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS repair_evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repair_task_id INTEGER NOT NULL REFERENCES repair_tasks(id) ON DELETE CASCADE,
      uploaded_by INTEGER NOT NULL REFERENCES users(id),
      evidence_type TEXT NOT NULL CHECK(evidence_type IN ('BEFORE', 'AFTER')),
      image_url TEXT NOT NULL,
      caption TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
      detection_id INTEGER REFERENCES damage_detections(id) ON DELETE SET NULL,
      inspector_id INTEGER NOT NULL REFERENCES users(id),
      predicted_type TEXT NOT NULL,
      corrected_type TEXT NOT NULL,
      predicted_severity TEXT NOT NULL,
      corrected_severity TEXT NOT NULL,
      corrected_bboxes_json TEXT NOT NULL DEFAULT '[]',
      feedback_notes TEXT DEFAULT '',
      included_in_dataset_id INTEGER REFERENCES dataset_versions(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_report_id INTEGER REFERENCES road_reports(id) ON DELETE SET NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  ensureLocationColumns(db);
}

function ensureLocationColumns(db: Database.Database): void {
  const existingCols = (db.prepare('PRAGMA table_info(road_reports)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  const additions: Array<[string, string]> = [
    ['formatted_address', "TEXT DEFAULT ''"],
    ['street_name', "TEXT DEFAULT ''"],
    ['locality', "TEXT DEFAULT ''"],
    ['city', "TEXT DEFAULT ''"],
    ['taluk', "TEXT DEFAULT ''"],
    ['district', "TEXT DEFAULT ''"],
    ['state', "TEXT DEFAULT ''"],
    ['pin_code', "TEXT DEFAULT ''"],
    ['country', "TEXT NOT NULL DEFAULT 'India'"],
    ['location_source', "TEXT NOT NULL DEFAULT 'GPS'"],
    ['location_accuracy_meters', 'REAL'],
    ['horizontal_accuracy_meters', 'REAL'],
    ['location_timestamp', 'TEXT'],
    ['original_gps_latitude', 'REAL'],
    ['original_gps_longitude', 'REAL'],
    ['original_gps_accuracy_meters', 'REAL'],
    ['original_gps_timestamp', 'TEXT'],
    ['location_confirmed', 'INTEGER NOT NULL DEFAULT 1'],
  ];
  for (const [col, def] of additions) {
    if (!existingCols.includes(col)) {
      db.exec(`ALTER TABLE road_reports ADD COLUMN ${col} ${def}`);
    }
  }
  db.exec(
    `UPDATE road_reports
     SET formatted_address = COALESCE(NULLIF(formatted_address, ''), address),
         street_name = COALESCE(NULLIF(street_name, ''), road_name),
         horizontal_accuracy_meters = COALESCE(horizontal_accuracy_meters, location_accuracy_meters),
         location_timestamp = COALESCE(location_timestamp, created_at),
         country = COALESCE(NULLIF(country, ''), 'India')
     WHERE formatted_address = ''
        OR street_name = ''
        OR (horizontal_accuracy_meters IS NULL AND location_accuracy_meters IS NOT NULL)
        OR location_timestamp IS NULL
        OR country = ''`
  );

  // Migrate legacy San Francisco demo seed rows to multi-state Indian seed coordinates
  const legacySeedCheck = db
    .prepare("SELECT COUNT(*) AS cnt FROM road_reports WHERE tracking_code LIKE 'RM-2026-00%' AND (city = 'San Francisco' OR address LIKE '%San Francisco%')")
    .get() as { cnt: number };
  if (legacySeedCheck.cnt > 0) {
    const legacyMigrations = [
      ['RM-2026-001', 10.9601, 78.0766, 'Kovai Main Road, Vengamedu, Karur, Karur Taluk, Karur, Tamil Nadu, 639006, India', 'Kovai Main Road', 'Vengamedu', 'Karur', 'Karur Taluk', 'Karur', 'Tamil Nadu', '639006'],
      ['RM-2026-002', 12.9716, 77.5946, 'MG Road, Ashok Nagar, Bengaluru, Bengaluru North, Bengaluru Urban, Karnataka, 560001, India', 'MG Road', 'Ashok Nagar', 'Bengaluru', 'Bengaluru North', 'Bengaluru Urban', 'Karnataka', '560001'],
      ['RM-2026-003', 18.5204, 73.8567, 'Jangli Maharaj Road, Shivajinagar, Pune, Pune City, Pune, Maharashtra, 411004, India', 'Jangli Maharaj Road', 'Shivajinagar', 'Pune', 'Pune City', 'Pune', 'Maharashtra', '411004'],
      ['RM-2026-004', 12.9718, 77.5948, 'MG Road, Ashok Nagar, Bengaluru, Bengaluru North, Bengaluru Urban, Karnataka, 560001, India', 'MG Road', 'Ashok Nagar', 'Bengaluru', 'Bengaluru North', 'Bengaluru Urban', 'Karnataka', '560001'],
      ['RM-2026-005', 9.9312, 76.2673, 'MG Road, Ernakulam South, Kochi, Kanayannur, Ernakulam, Kerala, 682016, India', 'MG Road', 'Ernakulam South', 'Kochi', 'Kanayannur', 'Ernakulam', 'Kerala', '682016'],
      ['RM-2026-006', 17.385, 78.4867, 'NTR Marg, Khairatabad, Hyderabad, Khairatabad Mandal, Hyderabad, Telangana, 500004, India', 'NTR Marg', 'Khairatabad', 'Hyderabad', 'Khairatabad Mandal', 'Hyderabad', 'Telangana', '500004'],
    ] as const;
    const upd = db.prepare(
      `UPDATE road_reports
       SET latitude = ?, longitude = ?, address = ?, road_name = ?,
           formatted_address = ?, street_name = ?, locality = ?, city = ?,
           taluk = ?, district = ?, state = ?, pin_code = ?, country = 'India'
       WHERE tracking_code = ?`
    );
    for (const [code, lat, lng, fmt, street, loc, city, taluk, dist, state, pin] of legacyMigrations) {
      upd.run(lat, lng, fmt, street, fmt, street, loc, city, taluk, dist, state, pin, code);
    }
  }
}

function seedInitialData(db: Database.Database): void {
  const userCount = (db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }).count;
  if (userCount > 0) return;

  const insertUser = db.prepare(
    `INSERT INTO users (email, name, password_hash, role, phone, department, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`
  );

  if (process.env.NODE_ENV === 'production') {
  console.log('Production mode: skipping demo user and sample data seeding.');
  return;
}

const defaultPassHash = hashPassword('RoadMind2026!');

  
  const adminId = Number(
    insertUser.run(
      'admin@roadmind.gov',
      'Elena Vance',
      defaultPassHash,
      'ADMIN',
      '+1-555-0101',
      'Municipal Infrastructure Command'
    ).lastInsertRowid
  );
  const inspector1Id = Number(
    insertUser.run(
      'inspector@roadmind.gov',
      'Marcus Chen',
      defaultPassHash,
      'INSPECTOR',
      '+1-555-0142',
      'District 4 Pavement Engineering'
    ).lastInsertRowid
  );
  const inspector2Id = Number(
    insertUser.run(
      'sarah.okafor@roadmind.gov',
      'Sarah Okafor',
      defaultPassHash,
      'INSPECTOR',
      '+1-555-0188',
      'North Corridor Civil Works'
    ).lastInsertRowid
  );
  const citizen1Id = Number(
    insertUser.run(
      'citizen@roadmind.gov',
      'Jordan Rivera',
      defaultPassHash,
      'CITIZEN',
      '+1-555-0194',
      'Public Reporter'
    ).lastInsertRowid
  );
  const citizen2Id = Number(
    insertUser.run(
      'priya.nair@example.com',
      'Priya Nair',
      defaultPassHash,
      'CITIZEN',
      '+1-555-0173',
      'Public Reporter'
    ).lastInsertRowid
  );

  // Settings
  const insertSetting = db.prepare('INSERT INTO platform_settings (key, value) VALUES (?, ?)');
  insertSetting.run('duplicate_radius_meters', '75');
  insertSetting.run('duplicate_window_hours', '168');
  insertSetting.run('auto_assign_inspectors', 'true');
  insertSetting.run('require_admin_model_approval', 'true');

  // Datasets & Models
  const dataset1Id = Number(
    db
      .prepare(
        `INSERT INTO dataset_versions (version_tag, description, sample_count, created_by, status, manifest_json)
         VALUES (?, ?, ?, ?, 'READY', ?)`
      )
      .run(
        'ds-v1.0-baseline',
        'Initial baseline pavement damage annotations (RDD2022 + local municipal audit set).',
        1240,
        adminId,
        JSON.stringify([{ source: 'RDD2022-subset', count: 1240 }])
      ).lastInsertRowid
  );

  const model1Id = Number(
    db
      .prepare(
        `INSERT INTO ai_model_versions (
          version_tag, architecture, dataset_version_id, status,
          precision_score, recall_score, map50_score, inspector_agreement_rate, notes, approved_by
        ) VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'roadmind-yolo8s-v1.0',
        'YOLOv8s + Gemini Vision Hybrid',
        dataset1Id,
        0.86,
        0.82,
        0.84,
        0.89,
        'Baseline production specification. Live preview executes Gemini Vision when GEMINI_API_KEY is configured or explicit Demo Mode.',
        adminId
      ).lastInsertRowid
  );

  db.prepare(
    `INSERT INTO ai_model_versions (
      version_tag, architecture, dataset_version_id, status,
      precision_score, recall_score, map50_score, inspector_agreement_rate, notes
    ) VALUES (?, ?, ?, 'CANDIDATE', ?, ?, ?, ?, ?)`
  ).run(
    'roadmind-yolo8m-v1.1-rc1',
    'YOLOv8m Fine-Tuned (Inspector Feedback)',
    dataset1Id,
    0.91,
    0.88,
    0.90,
    0.93,
    'Candidate retrained model awaiting administrator approval before deployment.'
  );

  const potholeImg = '/src/assets/images/sample_pothole_severe_1796977516470.jpg';
  const crackImg = '/src/assets/images/sample_crack_alligator_1796977517163.jpg';
  const repairedImg = '/src/assets/images/sample_repaired_asphalt_1796977518321.jpg';
  const corridorImg = '/src/assets/images/hero_road_infrastructure_1796977517203.jpg';

  const insertReport = db.prepare(
    `INSERT INTO road_reports (
      tracking_code, citizen_id, assigned_inspector_id, title, description,
      damage_type, severity, status, latitude, longitude, address, road_name,
      formatted_address, street_name, locality, city, taluk, district, state, pin_code, country,
      location_source, location_accuracy_meters, horizontal_accuracy_meters, location_confirmed,
      image_url, is_potential_duplicate, duplicate_of_report_id, duplicate_score, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'India', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const daysAgoIso = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const r1Id = Number(
    insertReport.run(
      'RM-2026-001',
      citizen1Id,
      inspector1Id,
      'Deep pothole on Kovai Main Road near Vengamedu junction',
      'Large water-filled circular pothole roughly 45cm across causing two-wheelers to swerve near bus stop.',
      'POTHOLE',
      'CRITICAL',
      'REPAIRED',
      10.9601,
      78.0766,
      'Kovai Main Road, Vengamedu, Karur, Karur Taluk, Karur, Tamil Nadu, 639006, India',
      'Kovai Main Road',
      'Kovai Main Road, Vengamedu, Karur, Karur Taluk, Karur, Tamil Nadu, 639006, India',
      'Kovai Main Road',
      'Vengamedu',
      'Karur',
      'Karur Taluk',
      'Karur',
      'Tamil Nadu',
      '639006',
      'GPS',
      8.5,
      8.5,
      1,
      potholeImg,
      0,
      null,
      0,
      daysAgoIso(45),
      daysAgoIso(40)
    ).lastInsertRowid
  );

  const r2Id = Number(
    insertReport.run(
      'RM-2026-002',
      citizen2Id,
      inspector1Id,
      'Alligator cracking along MG Road approach',
      'Interlocking fatigue cracks adjacent to stormwater grate with loose asphalt fragments.',
      'ALLIGATOR_CRACK',
      'HIGH',
      'VERIFIED',
      12.9716,
      77.5946,
      'MG Road, Ashok Nagar, Bengaluru, Bengaluru North, Bengaluru Urban, Karnataka, 560001, India',
      'MG Road',
      'MG Road, Ashok Nagar, Bengaluru, Bengaluru North, Bengaluru Urban, Karnataka, 560001, India',
      'MG Road',
      'Ashok Nagar',
      'Bengaluru',
      'Bengaluru North',
      'Bengaluru Urban',
      'Karnataka',
      '560001',
      'GPS',
      11.2,
      11.2,
      1,
      crackImg,
      0,
      null,
      0,
      daysAgoIso(3),
      daysAgoIso(2)
    ).lastInsertRowid
  );

  const r3Id = Number(
    insertReport.run(
      'RM-2026-003',
      citizen1Id,
      inspector2Id,
      'Severe axle-impact pothole on Jangli Maharaj Road',
      'Deep asphalt cavity exposing aggregate sub-base along left-hand commuter lane.',
      'POTHOLE',
      'CRITICAL',
      'IN_REPAIR',
      18.5204,
      73.8567,
      'Jangli Maharaj Road, Shivajinagar, Pune, Pune City, Pune, Maharashtra, 411004, India',
      'Jangli Maharaj Road',
      'Jangli Maharaj Road, Shivajinagar, Pune, Pune City, Pune, Maharashtra, 411004, India',
      'Jangli Maharaj Road',
      'Shivajinagar',
      'Pune',
      'Pune City',
      'Pune',
      'Maharashtra',
      '411004',
      'GPS',
      6.0,
      6.0,
      1,
      potholeImg,
      0,
      null,
      0,
      daysAgoIso(18),
      daysAgoIso(14)
    ).lastInsertRowid
  );

  const r4Id = Number(
    insertReport.run(
      'RM-2026-004',
      citizen2Id,
      inspector1Id,
      'Duplicate report: Pavement fracture near MG Road metro exit',
      'Cracked pavement section right next to the storm drain along MG Road.',
      'ALLIGATOR_CRACK',
      'HIGH',
      'UNDER_REVIEW',
      12.9718,
      77.5948,
      'MG Road, Ashok Nagar, Bengaluru, Bengaluru North, Bengaluru Urban, Karnataka, 560001, India',
      'MG Road',
      'MG Road, Ashok Nagar, Bengaluru, Bengaluru North, Bengaluru Urban, Karnataka, 560001, India',
      'MG Road',
      'Ashok Nagar',
      'Bengaluru',
      'Bengaluru North',
      'Bengaluru Urban',
      'Karnataka',
      '560001',
      'MANUAL',
      null,
      null,
      1,
      crackImg,
      1,
      r2Id,
      0.88,
      daysAgoIso(1),
      daysAgoIso(1)
    ).lastInsertRowid
  );

  const r5Id = Number(
    insertReport.run(
      'RM-2026-005',
      citizen1Id,
      null,
      'Longitudinal shoulder split along MG Road Ernakulam South',
      'Linear crack opening roughly 2cm wide running parallel to roadside drainage channel.',
      'LONGITUDINAL_CRACK',
      'MEDIUM',
      'SUBMITTED',
      9.9312,
      76.2673,
      'MG Road, Ernakulam South, Kochi, Kanayannur, Ernakulam, Kerala, 682016, India',
      'MG Road',
      'MG Road, Ernakulam South, Kochi, Kanayannur, Ernakulam, Kerala, 682016, India',
      'MG Road',
      'Ernakulam South',
      'Kochi',
      'Kanayannur',
      'Ernakulam',
      'Kerala',
      '682016',
      'GPS',
      14.0,
      14.0,
      1,
      corridorImg,
      0,
      null,
      0,
      daysAgoIso(4),
      daysAgoIso(4)
    ).lastInsertRowid
  );

  const r6Id = Number(
    insertReport.run(
      'RM-2026-006',
      citizen2Id,
      inspector2Id,
      'Surface raveling and edge break along NTR Marg',
      'Moderate surface aggregate loss and edge spalling near Khairatabad corridor.',
      'EDGE_BREAK',
      'LOW',
      'REPAIR_ASSIGNED',
      17.385,
      78.4867,
      'NTR Marg, Khairatabad, Hyderabad, Khairatabad Mandal, Hyderabad, Telangana, 500004, India',
      'NTR Marg',
      'NTR Marg, Khairatabad, Hyderabad, Khairatabad Mandal, Hyderabad, Telangana, 500004, India',
      'NTR Marg',
      'Khairatabad',
      'Hyderabad',
      'Khairatabad Mandal',
      'Hyderabad',
      'Telangana',
      '500004',
      'MANUAL',
      null,
      null,
      1,
      crackImg,
      0,
      null,
      0,
      daysAgoIso(2),
      daysAgoIso(1)
    ).lastInsertRowid
  );

  // Detections
  const insertDetection = db.prepare(
    `INSERT INTO damage_detections (
      report_id, model_version_id, inference_mode, primary_damage_type,
      estimated_severity, confidence_score, summary, bboxes_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const d1Id = Number(
    insertDetection.run(
      r1Id,
      model1Id,
      'DEMO_MODE',
      'POTHOLE',
      'CRITICAL',
      0.94,
      'Deep circular pavement void with crumbling aggregate perimeter and standing water.',
      JSON.stringify([{ label: 'POTHOLE', confidence: 0.94, severity: 'CRITICAL', x: 22, y: 40, width: 58, height: 42 }])
    ).lastInsertRowid
  );
  const d2Id = Number(
    insertDetection.run(
      r2Id,
      model1Id,
      'DEMO_MODE',
      'ALLIGATOR_CRACK',
      'HIGH',
      0.91,
      'Dense interconnected fatigue cracking pattern adjacent to curb and manhole.',
      JSON.stringify([
        { label: 'ALLIGATOR_CRACK', confidence: 0.91, severity: 'HIGH', x: 16, y: 26, width: 54, height: 54 },
        { label: 'LONGITUDINAL_CRACK', confidence: 0.84, severity: 'MEDIUM', x: 58, y: 15, width: 18, height: 65 },
      ])
    ).lastInsertRowid
  );
  insertDetection.run(
    r3Id,
    model1Id,
    'DEMO_MODE',
    'POTHOLE',
    'CRITICAL',
    0.92,
    'High-severity pothole impacting primary vehicle wheel path.',
    JSON.stringify([{ label: 'POTHOLE', confidence: 0.92, severity: 'CRITICAL', x: 24, y: 42, width: 52, height: 39 }])
  );
  insertDetection.run(
    r4Id,
    model1Id,
    'DEMO_MODE',
    'ALLIGATOR_CRACK',
    'HIGH',
    0.89,
    'Fatigue cracking matching spatial radius of existing verified report RM-2026-002.',
    JSON.stringify([{ label: 'ALLIGATOR_CRACK', confidence: 0.89, severity: 'HIGH', x: 18, y: 28, width: 52, height: 50 }])
  );
  insertDetection.run(
    r5Id,
    model1Id,
    'DEMO_MODE',
    'LONGITUDINAL_CRACK',
    'MEDIUM',
    0.79,
    'Linear fissure along asphalt seam parallel to lane markings.',
    JSON.stringify([{ label: 'LONGITUDINAL_CRACK', confidence: 0.79, severity: 'MEDIUM', x: 38, y: 55, width: 22, height: 34 }])
  );
  insertDetection.run(
    r6Id,
    model1Id,
    'DEMO_MODE',
    'SURFACE_EROSION',
    'MEDIUM',
    0.74,
    'Edge spalling and surface erosion detected along gutter line.',
    JSON.stringify([{ label: 'SURFACE_EROSION', confidence: 0.74, severity: 'MEDIUM', x: 10, y: 46, width: 42, height: 35 }])
  );

  // Inspections & AI Feedback
  db.prepare(
    `INSERT INTO inspections (
      report_id, inspector_id, verified_damage_type, verified_severity, status_decision, notes, ai_agreement, inspection_image_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    r1Id,
    inspector1Id,
    'POTHOLE',
    'CRITICAL',
    'VERIFIED',
    'Confirmed 45cm diameter, 9cm depth hazard. Priority hot-mix patch approved and completed.',
    1,
    potholeImg
  );

  db.prepare(
    `INSERT INTO inspections (
      report_id, inspector_id, verified_damage_type, verified_severity, status_decision, notes, ai_agreement, inspection_image_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    r2Id,
    inspector1Id,
    'ALLIGATOR_CRACK',
    'HIGH',
    'VERIFIED',
    'Base failure confirmed around water utility cover. Scheduled for mill-and-overlay.',
    1,
    crackImg
  );

  db.prepare(
    `INSERT INTO ai_feedback (
      report_id, detection_id, inspector_id, predicted_type, corrected_type,
      predicted_severity, corrected_severity, corrected_bboxes_json, feedback_notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    r1Id,
    d1Id,
    inspector1Id,
    'POTHOLE',
    'POTHOLE',
    'CRITICAL',
    'CRITICAL',
    JSON.stringify([{ label: 'POTHOLE', x: 22, y: 40, width: 58, height: 42 }]),
    'Bounding box accurately captures pothole boundary.'
  );

  db.prepare(
    `INSERT INTO ai_feedback (
      report_id, detection_id, inspector_id, predicted_type, corrected_type,
      predicted_severity, corrected_severity, corrected_bboxes_json, feedback_notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    r2Id,
    d2Id,
    inspector1Id,
    'ALLIGATOR_CRACK',
    'ALLIGATOR_CRACK',
    'HIGH',
    'HIGH',
    JSON.stringify([{ label: 'ALLIGATOR_CRACK', x: 16, y: 26, width: 54, height: 54 }]),
    'Confirmed alligator fatigue pattern; longitudinal split is secondary.'
  );

  // Repair Tasks + Before/After Evidence
  const task1Id = Number(
    db
      .prepare(
        `INSERT INTO repair_tasks (
          report_id, assigned_by, crew_name, priority, status,
          estimated_cost, actual_cost, scheduled_date, completed_date, notes
        ) VALUES (?, ?, ?, ?, 'VERIFIED', ?, ?, ?, ?, ?)`
      )
      .run(
        r1Id,
        adminId,
        'Crew Alpha - Hot Mix Unit 3',
        'URGENT',
        1850,
        1720,
        '2026-10-16',
        '2026-10-18',
        'Saw-cut perimeter, tack coat applied, 4-inch compacted HMA patch.'
      ).lastInsertRowid
  );

  db.prepare(
    `INSERT INTO repair_evidence (repair_task_id, uploaded_by, evidence_type, image_url, caption)
     VALUES (?, ?, 'BEFORE', ?, ?)`
  ).run(task1Id, inspector1Id, potholeImg, 'Pre-repair deep pothole hazard on Market St');

  db.prepare(
    `INSERT INTO repair_evidence (repair_task_id, uploaded_by, evidence_type, image_url, caption)
     VALUES (?, ?, 'AFTER', ?, ?)`
  ).run(task1Id, inspector1Id, repairedImg, 'Completed compacted hot-mix asphalt patch verified flush with grade');

  db.prepare(
    `INSERT INTO repair_tasks (
      report_id, assigned_by, crew_name, priority, status,
      estimated_cost, scheduled_date, notes
    ) VALUES (?, ?, ?, ?, 'IN_PROGRESS', ?, ?, ?)`
  ).run(
    r3Id,
    adminId,
    'Crew Bravo - Rapid Patch Team',
    'URGENT',
    2400,
    '2026-11-22',
    'Traffic control cones deployed; milling sub-base moisture.'
  );

  db.prepare(
    `INSERT INTO repair_tasks (
      report_id, assigned_by, crew_name, priority, status,
      estimated_cost, scheduled_date, notes
    ) VALUES (?, ?, ?, ?, 'SCHEDULED', ?, ?, ?)`
  ).run(
    r6Id,
    adminId,
    'Crew Charlie - Curb & Gutter Unit',
    'NORMAL',
    950,
    '2026-12-14',
    'Scheduled crack sealing and edge spall restoration.'
  );

  // Notifications
  const insertNotif = db.prepare(
    `INSERT INTO notifications (user_id, title, message, related_report_id, is_read)
     VALUES (?, ?, ?, ?, ?)`
  );
  insertNotif.run(
    citizen1Id,
    'Repair Verified — RM-2026-001',
    'Your Market Street pothole report has been repaired and verified with after-repair photo evidence.',
    r1Id,
    0
  );
  insertNotif.run(
    inspector1Id,
    'Potential Duplicate Flagged — RM-2026-004',
    'Report RM-2026-004 on Mission Street is 28m from verified report RM-2026-002. Review recommended.',
    r4Id,
    0
  );
  insertNotif.run(
    adminId,
    'Candidate Model Ready for Review',
    'Model roadmind-yolo8m-v1.1-rc1 achieved 0.90 mAP@50 and awaits administrator approval.',
    null,
    0
  );
}

function bootstrapAdmin(db: Database.Database): void {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  const email = process.env.ROADMIND_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ROADMIND_ADMIN_NAME?.trim();
  const password = process.env.ROADMIND_ADMIN_PASSWORD;

  // Skip bootstrap when no admin credentials are configured.
  if (!email && !name && !password) {
    console.log('Admin bootstrap skipped: no admin credentials configured.');
    return;
  }

  // Require all three environment variables.
  if (!email || !name || !password) {
    throw new Error('Admin bootstrap failed: all three admin environment variables are required.');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Admin bootstrap failed: invalid administrator email.');
  }

  if (name.length < 2 || password.length < 12) {
    throw new Error('Admin bootstrap failed: name must have at least 2 characters and password at least 12 characters.');
  }

  const existing = db
    .prepare('SELECT id, role FROM users WHERE email = ?')
    .get(email) as { id: number; role: string } | undefined;

  if (existing) {
    if (existing.role !== 'ADMIN') {
      throw new Error(
        'Admin bootstrap failed: configured email already belongs to a non-admin account.'
      );
    }

    console.log('Administrator account already exists.');
    return;
  }

  const passwordHash = hashPassword(password);

  db.prepare(
    `INSERT INTO users
      (email, name, password_hash, role, phone, department, is_active)
     VALUES (?, ?, ?, 'ADMIN', '', 'Platform Administration', 1)`
  ).run(email, name, passwordHash);

  console.log('Initial administrator account created successfully.');
}

