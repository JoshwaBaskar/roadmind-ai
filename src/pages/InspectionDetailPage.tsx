import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Upload } from 'lucide-react';
import { AnnotatedRoadImage } from '../components/AnnotatedRoadImage';
import { DashboardLayout } from '../components/DashboardLayout';
import { formatDamageType, SeverityLabel, StatusLabel } from '../components/StatusText';
import { api, extractErrorMessage } from '../services/api';
import type { BoundingBoxPrediction, DamageType, RoadReport, SeverityLevel } from '../types';

export function InspectionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [report, setReport] = useState<RoadReport | null>(null);
  const [bboxes, setBboxes] = useState<BoundingBoxPrediction[]>([]);
  const [aiSummary, setAiSummary] = useState<string>('');
  const [aiMode, setAiMode] = useState<string>('');

  const [verifiedDamageType, setVerifiedDamageType] = useState<DamageType>('POTHOLE');
  const [verifiedSeverity, setVerifiedSeverity] = useState<SeverityLevel>('HIGH');
  const [statusDecision, setStatusDecision] = useState('VERIFIED');
  const [notes, setNotes] = useState('');
  const [inspectionImageData, setInspectionImageData] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .get<{
        report: RoadReport;
        detections: Array<{
          inference_mode: string;
          summary: string;
          detections: BoundingBoxPrediction[];
        }>;
      }>(`/reports/${id}`)
      .then((res) => {
        const r = res.data.report;
        setReport(r);
        setVerifiedDamageType(r.damage_type);
        setVerifiedSeverity(r.severity);
        const det = res.data.detections[0];
        if (det) {
          setBboxes(det.detections);
          setAiSummary(det.summary);
          setAiMode(det.inference_mode);
        }
      })
      .catch(() => setError('Failed to load inspection record.'))
      .finally(() => setLoading(false));
  }, [id]);

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setInspectionImageData(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post(`/reports/${id}/inspections`, {
        verifiedDamageType,
        verifiedSeverity,
        statusDecision,
        notes,
        correctedBboxes: bboxes,
        inspectionImageData: inspectionImageData ?? undefined,
      });
      setSavedBanner(true);
      setTimeout(() => navigate(`/reports/${id}`), 900);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to submit inspection.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Inspection Workbench">
        <div className="p-6 text-sm text-slate-500">Loading inspection case...</div>
      </DashboardLayout>
    );
  }

  if (!report) {
    return (
      <DashboardLayout title="Inspection Workbench">
        <div className="p-6 text-sm text-red-600">{error || 'Report not found.'}</div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title={`Inspect ${report.tracking_code}`}>
      <div className="space-y-6">
        <Link
          to="/inspector"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Inspector Queue</span>
        </Link>

        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">AI Detection Evidence</h2>
                <span className="text-xs font-mono text-slate-500">{aiMode || 'MANUAL'}</span>
              </div>
              <AnnotatedRoadImage src={report.image_url} alt={report.title} detections={bboxes} />
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-3">
                  <SeverityLabel severity={report.severity} />
                  <StatusLabel status={report.status} />
                </div>
                <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">{report.title}</p>
                <p className="text-slate-600 dark:text-slate-300">{report.description}</p>
                {aiSummary && (
                  <p className="pt-2 text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800">
                    AI Observation: {aiSummary}
                  </p>
                )}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-semibold">Verify AI Classification & Record Feedback</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Confirm or correct the AI prediction. Your decision updates the report and adds a verified sample to the self-learning dataset.
              </p>
            </div>

            {savedBanner && (
              <div className="p-3 rounded-md border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Inspection saved and AI feedback sample recorded. Redirecting...</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-md border border-red-200 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Verified Damage Type (AI: {formatDamageType(report.damage_type)})
                </label>
                <select
                  value={verifiedDamageType}
                  onChange={(e) => setVerifiedDamageType(e.target.value as DamageType)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="POTHOLE">Pothole</option>
                  <option value="ALLIGATOR_CRACK">Alligator Crack</option>
                  <option value="LONGITUDINAL_CRACK">Longitudinal Crack</option>
                  <option value="TRANSVERSE_CRACK">Transverse Crack</option>
                  <option value="EDGE_BREAK">Edge Break</option>
                  <option value="SURFACE_EROSION">Surface Erosion</option>
                  <option value="NO_DAMAGE">No Damage</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Confirmed Severity (AI: {report.severity})
                </label>
                <select
                  value={verifiedSeverity}
                  onChange={(e) => setVerifiedSeverity(e.target.value as SeverityLevel)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Inspection Status Decision
              </label>
              <select
                value={statusDecision}
                onChange={(e) => setStatusDecision(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="VERIFIED">Verified — Approve for Repair Dispatch</option>
                <option value="UNDER_REVIEW">Keep Under Review</option>
                <option value="DUPLICATE">Mark as Duplicate Report</option>
                <option value="REJECTED">Reject — Not Road Damage</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Inspection Notes & Measurements
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note depth, perimeter dimensions, drainage conditions, or bounding box accuracy..."
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Attach Field Inspection Photograph (optional)
              </label>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{inspectionImageData ? 'Photo attached' : 'Upload Field Photo'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoUpload} className="hidden" />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {submitting ? 'Saving Verification...' : 'Submit Verification & AI Feedback'}
            </button>
          </form>
        </div>
      </div>
    </DashboardLayout>
  );
}
