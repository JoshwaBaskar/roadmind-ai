export type UserRole = 'ADMIN' | 'INSPECTOR' | 'CITIZEN';

export type DamageType =
  | 'POTHOLE'
  | 'ALLIGATOR_CRACK'
  | 'LONGITUDINAL_CRACK'
  | 'TRANSVERSE_CRACK'
  | 'EDGE_BREAK'
  | 'SURFACE_EROSION'
  | 'NO_DAMAGE';

export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type ReportStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'REPAIR_ASSIGNED'
  | 'IN_REPAIR'
  | 'REPAIRED'
  | 'CLOSED'
  | 'DUPLICATE'
  | 'REJECTED';

export interface User {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  phone: string;
  department: string;
  is_active: number;
  created_at: string;
}

export interface BoundingBoxPrediction {
  label: DamageType;
  confidence: number;
  severity: SeverityLevel;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectionResult {
  inferenceMode: 'GEMINI_VISION' | 'DEMO_MODE';
  modelName: string;
  primaryDamageType: DamageType;
  estimatedSeverity: SeverityLevel;
  confidenceScore: number;
  summary: string;
  detections: BoundingBoxPrediction[];
  disclaimer: string | null;
}

export type LocationSource = 'GPS' | 'MANUAL';

export interface LocationSelection {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  streetName: string;
  locality: string;
  city: string;
  taluk: string;
  district: string;
  state: string;
  pinCode: string;
  country: string;
  locationSource: LocationSource;
  locationAccuracyMeters: number | null;
  horizontalAccuracyMeters: number | null;
  locationTimestamp: string | null;
  originalGpsLatitude: number | null;
  originalGpsLongitude: number | null;
  originalGpsAccuracyMeters: number | null;
  originalGpsTimestamp: string | null;
  locationConfirmed: boolean;
}

export interface GeocodedCandidate {
  latitude: number;
  longitude: number;
  formatted_address: string;
  street_name: string;
  locality: string;
  city: string;
  taluk?: string;
  district: string;
  state?: string;
  pin_code?: string;
  country?: string;
  place_type?: string;
}

export interface RoadReport {
  id: number;
  tracking_code: string;
  citizen_id: number;
  assigned_inspector_id: number | null;
  title: string;
  description: string;
  damage_type: DamageType;
  severity: SeverityLevel;
  status: ReportStatus;
  latitude: number;
  longitude: number;
  address: string;
  road_name: string;
  formatted_address?: string;
  street_name?: string;
  locality?: string;
  city?: string;
  taluk?: string;
  district?: string;
  state?: string;
  pin_code?: string;
  country?: string;
  location_source?: LocationSource;
  location_accuracy_meters?: number | null;
  horizontal_accuracy_meters?: number | null;
  location_timestamp?: string | null;
  original_gps_latitude?: number | null;
  original_gps_longitude?: number | null;
  original_gps_accuracy_meters?: number | null;
  original_gps_timestamp?: string | null;
  location_confirmed?: number;
  image_url: string;
  is_potential_duplicate: number;
  duplicate_of_report_id: number | null;
  duplicate_score: number;
  created_at: string;
  updated_at: string;
  citizen_name?: string;
  citizen_email?: string;
  inspector_name?: string | null;
  inference_mode?: string;
  confidence_score?: number;
  bboxes?: BoundingBoxPrediction[];
  distanceMeters?: number;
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

export interface InspectionRecord {
  id: number;
  report_id: number;
  inspector_id: number;
  inspector_name: string;
  verified_damage_type: string;
  verified_severity: SeverityLevel;
  status_decision: string;
  notes: string;
  ai_agreement: number;
  inspection_image_url: string | null;
  created_at: string;
}

export interface RepairEvidence {
  id: number;
  repair_task_id: number;
  uploaded_by: number;
  evidence_type: 'BEFORE' | 'AFTER';
  image_url: string;
  caption: string;
  created_at: string;
}

export interface RepairTask {
  id: number;
  report_id: number;
  assigned_by: number;
  assigned_by_name?: string;
  tracking_code?: string;
  report_title?: string;
  address?: string;
  severity?: SeverityLevel;
  damage_type?: string;
  report_image_url?: string;
  crew_name: string;
  priority: 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW';
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'VERIFIED';
  estimated_cost: number;
  actual_cost: number;
  scheduled_date: string;
  completed_date: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  evidence?: RepairEvidence[];
}

export interface DatasetVersion {
  id: number;
  version_tag: string;
  description: string;
  sample_count: number;
  created_by: number;
  created_by_name?: string;
  status: 'DRAFT' | 'READY' | 'ARCHIVED';
  created_at: string;
}

export interface AiFeedbackSample {
  id: number;
  report_id: number;
  tracking_code: string;
  title: string;
  image_url: string;
  inspector_name: string;
  predicted_type: string;
  corrected_type: string;
  predicted_severity: string;
  corrected_severity: string;
  feedback_notes: string;
  included_in_dataset_id: number | null;
  created_at: string;
}

export interface AiModelVersion {
  id: number;
  version_tag: string;
  architecture: string;
  dataset_version_id: number | null;
  dataset_version_tag?: string | null;
  status: 'CANDIDATE' | 'APPROVED' | 'ACTIVE' | 'REJECTED' | 'ARCHIVED';
  precision_score: number | null;
  recall_score: number | null;
  map50_score: number | null;
  inspector_agreement_rate: number | null;
  notes: string;
  approved_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: number;
  user_id: number;
  title: string;
  message: string;
  related_report_id: number | null;
  is_read: number;
  created_at: string;
}
