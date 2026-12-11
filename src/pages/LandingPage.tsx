import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Layers, MapPin, ShieldCheck, Wrench } from 'lucide-react';
import { AnnotatedRoadImage } from '../components/AnnotatedRoadImage';
import { api } from '../services/api';

interface PublicStats {
  totalReports: number;
  verifiedReports: number;
  repairedReports: number;
  duplicatesFlagged: number;
  activeModel: {
    version_tag: string;
    architecture: string;
    map50_score: number | null;
    inspector_agreement_rate: number | null;
  } | null;
  isSampleDatasetIncluded: boolean;
}

export function LandingPage() {
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    api
      .get<PublicStats>('/public/stats')
      .then((res) => setStats(res.data))
      .catch(() => {
        // Keep clean null fallback
      });
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            RoadMind
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#workflow" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#detection" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              AI Detection
            </a>
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#sample-metrics" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Sample Metrics
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <Link
              to="/login"
              className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 pt-14 pb-16">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
              Self-Learning Road Damage Intelligence System
            </p>
            <h1 className="font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.1] tracking-tight text-slate-900 dark:text-white text-balance">
              Detect pavement hazards early, verify in the field, and govern municipal repairs.
            </h1>
            <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
              RoadMind connects citizen smartphone submissions, automated pothole and crack detection, spatial duplicate clustering, inspector verification, and before-and-after repair audits in one unified platform.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>Register as Citizen</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>Portal Login</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[300px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-900">
              <img
                src="/src/assets/images/hero_road_infrastructure_1796977517203.jpg"
                alt="Municipal urban roadway corridor monitored by RoadMind"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover block"
              />
            </div>
          </div>
        </div>

        {/* Full-Width Sample & Live KPI Strip */}
        <div
          id="sample-metrics"
          className="mt-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Platform Registry Snapshot
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Sample municipal seed data + live user submissions
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-5">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Logged Damage Reports</p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                {stats ? stats.totalReports : '6'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Sample + live entries</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Inspector Verified</p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                {stats ? stats.verifiedReports : '4'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Human-in-the-loop audit</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Completed Repairs</p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {stats ? stats.repairedReports : '1'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">With after-repair photo proof</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Duplicates Flagged</p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {stats ? stats.duplicatesFlagged : '1'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">75m spatial radius match</p>
            </div>
          </div>
        </div>
      </section>

      {/* AI Detection Explanation */}
      <section id="detection" className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16">
        <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
              Automated Pavement Vision & Human Feedback
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              Transparent detection with bounding boxes and mandatory inspector verification
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              When a citizen uploads a street photograph, RoadMind runs server-side multimodal vision analysis (or an explicitly labeled Demo Mode when model weights are absent) to localize potholes, alligator cracks, and edge breaks.
            </p>
            <ul className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <span>Localizes damage bounding boxes and estimates Critical, High, Medium, or Low severity.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <span>Every inspector correction is stored as a verified training sample for future dataset snapshots.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <span>Candidate models never auto-deploy; administrators review metrics and approve or roll back versions.</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <AnnotatedRoadImage
                src="/src/assets/images/sample_pothole_severe_1796977516470.jpg"
                alt="Sample pothole detection preview"
                detections={[
                  { label: 'POTHOLE', confidence: 0.94, severity: 'CRITICAL', x: 22, y: 40, width: 58, height: 42 },
                ]}
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sample illustration · Pothole localization
              </p>
            </div>
            <div className="space-y-2">
              <AnnotatedRoadImage
                src="/src/assets/images/sample_crack_alligator_1796977517163.jpg"
                alt="Sample alligator crack detection preview"
                detections={[
                  { label: 'ALLIGATOR_CRACK', confidence: 0.91, severity: 'HIGH', x: 16, y: 26, width: 54, height: 54 },
                ]}
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sample illustration · Fatigue cracking pattern
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="workflow" className="max-w-7xl mx-auto px-6 py-16">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Four-stage municipal intelligence workflow
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Designed around distinct responsibilities for Citizens, Field Inspectors, and Infrastructure Administrators.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2">
            <p className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">01. Citizen Capture</p>
            <h3 className="font-display text-lg font-semibold">Photo & GPS Submission</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Residents capture pavement damage, attach browser GPS or map pin coordinates, and receive instant AI triage.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2">
            <p className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">02. Spatial Deduplication</p>
            <h3 className="font-display text-lg font-semibold">Radius & Hash Matching</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Incoming reports are compared against nearby coordinates, reporting windows, and image hashes to flag duplicates.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2">
            <p className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">03. Field Verification</p>
            <h3 className="font-display text-lg font-semibold">Inspector Sign-Off</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Inspectors verify or correct AI labels and severity, upload field photos, and feed verified ground truth back into datasets.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2">
            <p className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">04. Repair & Audit</p>
            <h3 className="font-display text-lg font-semibold">Before & After Proof</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Crews log repair costs and completion photos, enabling side-by-side visual comparison and transparent citizen updates.
            </p>
          </div>
        </div>
      </section>

      {/* Capabilities Bento + Field Photo */}
      <section id="capabilities" className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16">
        <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex flex-col">
            <img
              src="/src/assets/images/sample_inspector_field_1796977518283.jpg"
              alt="Civil infrastructure inspector reviewing urban intersection damage"
              referrerPolicy="no-referrer"
              className="w-full h-64 object-cover"
            />
            <div className="p-6 space-y-2 flex-1">
              <h3 className="font-display text-xl font-semibold">Built for Municipal Accountability</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Every status transition, inspector correction, repair dispatch, and model approval is recorded in a relational audit trail.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-6">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-6 space-y-2">
              <MapPin className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <h3 className="font-display text-base font-semibold">Interactive Corridor Map</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Filter severity markers, search streets, and discover nearby open reports within custom meter radii.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-6 space-y-2">
              <Wrench className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <h3 className="font-display text-base font-semibold">Repair Cost & Crew Tracking</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Dispatch repair crews, compare estimated versus actual spend, and verify resurfacing via split-view imagery.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-6 space-y-2">
              <Layers className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <h3 className="font-display text-base font-semibold">Dataset Versioning</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Bundle inspector-corrected annotations into exportable YOLO-compatible dataset snapshots.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-6 space-y-2">
              <ShieldCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <h3 className="font-display text-base font-semibold">Controlled Model Rollouts</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Evaluate candidate models side by side and require explicit administrator sign-off before activation or rollback.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-10 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div>
            <span className="font-display font-semibold text-slate-900 dark:text-white">RoadMind</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Self-Learning Road Damage Intelligence Platform</span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/login" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Citizen Registration
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
