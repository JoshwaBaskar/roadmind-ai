import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ClipboardCheck } from 'lucide-react';
import { AnnotatedRoadImage } from '../components/AnnotatedRoadImage';
import { BeforeAfterCompare } from '../components/BeforeAfterCompare';
import { DashboardLayout } from '../components/DashboardLayout';
import { RoadMap } from '../components/RoadMap';
import { formatDamageType, formatStatusLabel, SeverityLabel, StatusLabel } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import type {
  BoundingBoxPrediction,
  DuplicateCandidate,
  InspectionRecord,
  RepairEvidence,
  RepairTask,
  RoadReport,
} from '../types';

interface ReportDetailResponse {
  report: RoadReport;
  detections: Array<{
    id: number;
    inference_mode: string;
    primary_damage_type: string;
    estimated_severity: string;
    confidence_score: number;
    summary: string;
    model_version_tag: string | null;
    detections: BoundingBoxPrediction[];
    created_at: string;
  }>;
  inspections: InspectionRecord[];
  repairTasks: RepairTask[];
  repairEvidence: RepairEvidence[];
  duplicateTarget: { id: number; tracking_code: string; title: string; status: string } | null;
  nearbyDuplicates: DuplicateCandidate[];
}

export function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [data, setData] = useState<ReportDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .get<ReportDetailResponse>(`/reports/${id}`)
      .then((res) => setData(res.data))
      .catch(() => setError('Report could not be loaded.'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <DashboardLayout title="Report Details">
        <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-500">
          Loading report telemetry...
        </div>
      </DashboardLayout>
    );
  }

  if (error || !data) {
    return (
      <DashboardLayout title="Report Details">
        <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <p className="text-sm text-red-600 dark:text-red-400">{error || 'Report not found.'}</p>
          <Link to="/my-reports" className="text-xs font-medium text-blue-700 hover:underline">
            Return to reports
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  const { report, detections, inspections, repairTasks, repairEvidence, duplicateTarget, nearbyDuplicates } = data;
  const latestDetection = detections[0];
  const beforeEvidence = repairEvidence.find((e) => e.evidence_type === 'BEFORE');
  const afterEvidence = repairEvidence.find((e) => e.evidence_type === 'AFTER');

  return (
    <DashboardLayout
      title={`Report ${report.tracking_code}`}
      actionButton={
        (user?.role === 'INSPECTOR' || user?.role === 'ADMIN') && (
          <Link
            to={`/inspections/${report.id}`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Open Inspection Workbench</span>
          </Link>
        )
      }
    >
      <div className="space-y-6">
        <Link
          to="/my-reports"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Reports Registry</span>
        </Link>

        {/* Header Summary */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {report.tracking_code} · Submitted {new Date(report.created_at).toLocaleString()} · Reporter: {report.citizen_name}
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">{report.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">{report.description}</p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <SeverityLabel severity={report.severity} />
              <StatusLabel status={report.status} />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Damage Type</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{formatDamageType(report.damage_type)}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Indian Road Address</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {report.formatted_address || report.address || report.road_name || 'GPS Pin'}
              </span>
              {(report.locality || report.city || report.taluk || report.district || report.state || report.pin_code) && (
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {[report.locality, report.city, report.taluk, report.district, report.state, report.pin_code, report.country]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Coordinates & GPS Telemetry</span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
              </span>
              <span className="block text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                {report.location_source === 'MANUAL' ? 'Manual Entry' : 'Device GPS'}
                {report.horizontal_accuracy_meters !== null && report.horizontal_accuracy_meters !== undefined
                  ? ` · ±${report.horizontal_accuracy_meters}m`
                  : report.location_accuracy_meters !== null && report.location_accuracy_meters !== undefined
                  ? ` · ±${report.location_accuracy_meters}m`
                  : ' · Accuracy unavailable'}
                {report.location_confirmed ? ' · Confirmed' : ''}
              </span>
              {report.location_timestamp && (
                <span className="block text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Acquired: {new Date(report.location_timestamp).toLocaleString()}
                </span>
              )}
              {report.original_gps_latitude !== null &&
                report.original_gps_latitude !== undefined &&
                report.original_gps_longitude !== null &&
                report.original_gps_longitude !== undefined && (
                  <span className="block text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Device GPS: {report.original_gps_latitude.toFixed(5)}, {report.original_gps_longitude.toFixed(5)}
                  </span>
                )}
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Assigned Inspector</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{report.inspector_name || 'Unassigned'}</span>
            </div>
          </div>

          {(duplicateTarget || report.is_potential_duplicate === 1 || nearbyDuplicates.length > 0) && (
            <div className="p-3.5 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Duplicate Detection Notice</span>
              </div>
              {duplicateTarget && (
                <p>
                  Linked to primary report{' '}
                  <Link to={`/reports/${duplicateTarget.id}`} className="underline font-mono font-semibold">
                    {duplicateTarget.tracking_code}
                  </Link>{' '}
                  ({duplicateTarget.title})
                </p>
              )}
              {nearbyDuplicates.map((nd) => (
                <p key={nd.reportId}>
                  Nearby open report:{' '}
                  <Link to={`/reports/${nd.reportId}`} className="underline font-mono">
                    {nd.trackingCode}
                  </Link>{' '}
                  · {nd.distanceMeters}m away · {Math.round(nd.similarityScore * 100)}% spatial-temporal match
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Imagery & AI Detection + Map */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Reported Damage & AI Bounding Boxes</h3>
              {latestDetection && (
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {latestDetection.inference_mode === 'DEMO_MODE'
                    ? 'DEMO MODE'
                    : `Confidence ${Math.round(latestDetection.confidence_score * 100)}%`}
                </span>
              )}
            </div>
            <AnnotatedRoadImage
              src={report.image_url}
              alt={report.title}
              detections={latestDetection?.detections ?? []}
            />
            {latestDetection && (
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p>{latestDetection.summary}</p>
                <p className="text-slate-500 dark:text-slate-400 font-mono">
                  Prediction: {formatDamageType(latestDetection.primary_damage_type)} · Severity: {latestDetection.estimated_severity}
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">GPS Location Pin</h3>
            <RoadMap
              reports={[report]}
              center={[report.latitude, report.longitude]}
              zoom={16}
              heightClass="h-[340px]"
            />
          </div>
        </div>

        {/* Before & After Comparison + Repair & Inspection History */}
        <div className="grid lg:grid-cols-12 gap-6">
          {beforeEvidence && afterEvidence && (
            <div className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h3 className="font-display text-base font-semibold">Before & After Repair Verification</h3>
              <BeforeAfterCompare
                beforeUrl={beforeEvidence.image_url}
                afterUrl={afterEvidence.image_url}
                beforeCaption={beforeEvidence.caption}
                afterCaption={afterEvidence.caption}
              />
            </div>
          )}

          <div className={`${beforeEvidence && afterEvidence ? 'lg:col-span-6' : 'lg:col-span-12'} space-y-6`}>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="font-display text-base font-semibold">Inspector Verification History</h3>
              {inspections.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No field inspections recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {inspections.map((ins) => (
                    <div key={ins.id} className="py-3 first:pt-0 last:pb-0 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {ins.inspector_name} · {formatStatusLabel(ins.status_decision)}
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {new Date(ins.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        Verified as {formatDamageType(ins.verified_damage_type)} ({ins.verified_severity}) ·{' '}
                        {ins.ai_agreement ? 'AI prediction confirmed' : 'Inspector corrected AI prediction'}
                      </p>
                      {ins.notes && <p className="text-slate-500 dark:text-slate-400">{ins.notes}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="font-display text-base font-semibold">Repair Tasks</h3>
              {repairTasks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No repair tasks dispatched yet.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {repairTasks.map((t) => (
                    <div key={t.id} className="py-3 first:pt-0 last:pb-0 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{t.crew_name}</span>
                        <StatusLabel status={t.status} />
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        Scheduled: {t.scheduled_date} · Est. Cost: ${t.estimated_cost}
                        {t.actual_cost > 0 ? ` · Actual: $${t.actual_cost}` : ''}
                      </p>
                      {t.notes && <p className="text-slate-500 dark:text-slate-400">{t.notes}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
