import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ScanSearch, Upload } from 'lucide-react';
import { AnnotatedRoadImage } from '../components/AnnotatedRoadImage';
import { DashboardLayout } from '../components/DashboardLayout';
import { LocationSelector } from '../components/LocationSelector';
import { formatDamageType, SeverityLabel } from '../components/StatusText';
import { api, extractErrorMessage } from '../services/api';
import type {
  DamageType,
  DetectionResult,
  DuplicateCandidate,
  LocationSelection,
  RoadReport,
  SeverityLevel,
} from '../types';

const SAMPLE_PHOTOS = [
  {
    label: 'Sample Pothole Photo',
    url: '/src/assets/images/sample_pothole_severe_1796977516470.jpg',
    hint: 'pothole',
  },
  {
    label: 'Sample Alligator Crack Photo',
    url: '/src/assets/images/sample_crack_alligator_1796977517163.jpg',
    hint: 'alligator crack',
  },
];

export function ReportDamagePage() {
  const navigate = useNavigate();

  const [location, setLocation] = useState<LocationSelection>({
    latitude: 20.5937,
    longitude: 78.9629,
    formattedAddress: '',
    streetName: '',
    locality: '',
    city: '',
    taluk: '',
    district: '',
    state: '',
    pinCode: '',
    country: 'India',
    locationSource: 'GPS',
    locationAccuracyMeters: null,
    horizontalAccuracyMeters: null,
    locationTimestamp: null,
    originalGpsLatitude: null,
    originalGpsLongitude: null,
    originalGpsAccuracyMeters: null,
    originalGpsTimestamp: null,
    locationConfirmed: false,
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [damageType, setDamageType] = useState<DamageType>('POTHOLE');
  const [severity, setSeverity] = useState<SeverityLevel>('HIGH');
  const [imageData, setImageData] = useState<string>(SAMPLE_PHOTOS[0].url);
  const [sampleHint, setSampleHint] = useState<string>('pothole');

  const [existingReports, setExistingReports] = useState<RoadReport[]>([]);
  const [detection, setDetection] = useState<DetectionResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [demoAvailable, setDemoAvailable] = useState(false);

  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ reports: RoadReport[] }>('/reports').then((res) => setExistingReports(res.data.reports)).catch(() => {});
  }, []);

  // Automatic spatial duplicate check whenever coordinates change
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) return;
      api
        .post<{ duplicates: DuplicateCandidate[] }>('/reports/check-duplicates', {
          latitude: location.latitude,
          longitude: location.longitude,
        })
        .then((res) => setDuplicates(res.data.duplicates))
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [location.latitude, location.longitude]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setSubmitError('Please choose an image smaller than 6 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageData(reader.result);
        setSampleHint(file.name);
        setDetection(null);
        setAiError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const runAiAnalysis = async (mode: 'live' | 'demo') => {
    setAnalyzing(true);
    setAiError(null);
    setDemoAvailable(false);
    try {
      const res = await api.post<{ result: DetectionResult }>('/ai/analyze', {
        imageData,
        mode,
        hintText: `${title} ${description} ${sampleHint}`,
      });
      const result = res.data.result;
      setDetection(result);
      setDamageType(result.primaryDamageType);
      setSeverity(result.estimatedSeverity);
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, 'AI analysis failed.');
      setAiError(msg);
      setDemoAvailable(true);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (
      !Number.isFinite(location.latitude) ||
      location.latitude < -90 ||
      location.latitude > 90 ||
      !Number.isFinite(location.longitude) ||
      location.longitude < -180 ||
      location.longitude > 180
    ) {
      setSubmitError('Please provide valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post<{ report: RoadReport }>('/reports', {
        title,
        description,
        damageType,
        severity,
        latitude: location.latitude,
        longitude: location.longitude,
        address: location.formattedAddress,
        roadName: location.streetName,
        formattedAddress: location.formattedAddress,
        streetName: location.streetName,
        locality: location.locality,
        city: location.city,
        taluk: location.taluk,
        district: location.district,
        state: location.state,
        pinCode: location.pinCode,
        country: location.country || 'India',
        locationSource: location.locationSource,
        locationAccuracyMeters: location.locationAccuracyMeters,
        horizontalAccuracyMeters: location.horizontalAccuracyMeters,
        locationTimestamp: location.locationTimestamp,
        originalGpsLatitude: location.originalGpsLatitude,
        originalGpsLongitude: location.originalGpsLongitude,
        originalGpsAccuracyMeters: location.originalGpsAccuracyMeters,
        originalGpsTimestamp: location.originalGpsTimestamp,
        locationConfirmed: true,
        imageData,
        detectionResult: detection ?? undefined,
      });
      navigate(`/reports/${res.data.report.id}`);
    } catch (err) {
      setSubmitError(extractErrorMessage(err, 'Failed to submit report.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout title="Report Road Damage">
      <form onSubmit={handleSubmit} className="grid lg:grid-cols-12 gap-6">
        {/* Step 1: Location Detection & Confirmation */}
        <div className="lg:col-span-6 space-y-5">
          <LocationSelector
            value={location}
            onChange={setLocation}
            existingReports={existingReports}
          />

          {duplicates.length > 0 && (
            <div className="p-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Potential Duplicate Detected Near Selected Location</span>
              </div>
              {duplicates.slice(0, 2).map((dup) => (
                <p key={dup.reportId} className="text-xs text-amber-700 dark:text-amber-300">
                  <span className="font-mono">{dup.trackingCode}</span> · {dup.title} ({dup.distanceMeters}m away, similarity{' '}
                  <span className="tabular-nums">{Math.round(dup.similarityScore * 100)}%</span>)
                </p>
              ))}
              <p className="text-[11px] text-amber-700/90 dark:text-amber-400">
                You may still submit this report; it will be flagged for inspector review.
              </p>
            </div>
          )}
        </div>

        {/* Step 2 & 3: Road Photo, AI Analysis, Review & Submit */}
        <div className="lg:col-span-6 space-y-5">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold">2. Road Photograph & AI Detection</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Upload a street photo or test with a sample pavement image.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} className="hidden" />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {SAMPLE_PHOTOS.map((s) => (
                <button
                  key={s.url}
                  type="button"
                  onClick={() => {
                    setImageData(s.url);
                    setSampleHint(s.hint);
                    setDetection(null);
                    setAiError(null);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    imageData === s.url
                      ? 'border-blue-700 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <AnnotatedRoadImage
              src={imageData}
              alt="Uploaded road damage preview"
              detections={detection?.detections ?? []}
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={analyzing}
                onClick={() => runAiAnalysis('live')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <ScanSearch className="w-4 h-4" />
                <span>{analyzing ? 'Analyzing Image...' : 'Analyze with Gemini Vision'}</span>
              </button>

              <button
                type="button"
                disabled={analyzing}
                onClick={() => runAiAnalysis('demo')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Run Demo Mode (Simulated)</span>
              </button>
            </div>

            {aiError && (
              <div className="p-3 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 space-y-2">
                <p>{aiError}</p>
                {demoAvailable && (
                  <button
                    type="button"
                    onClick={() => runAiAnalysis('demo')}
                    className="font-semibold underline cursor-pointer"
                  >
                    Switch to clearly labeled Demo Mode instead
                  </button>
                )}
              </div>
            )}

            {detection && (
              <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {detection.inferenceMode === 'DEMO_MODE'
                      ? 'DEMO MODE Prediction (Unverified Placeholder)'
                      : `Live AI Prediction · ${detection.modelName}`}
                  </span>
                  <SeverityLabel severity={detection.estimatedSeverity} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{detection.summary}</p>
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Primary Class: {formatDamageType(detection.primaryDamageType)} · Confidence:{' '}
                  {detection.inferenceMode === 'DEMO_MODE' ? 'N/A (Demo Mode)' : `${Math.round(detection.confidenceScore * 100)}%`}
                </p>
                {detection.disclaimer && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                    {detection.disclaimer}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">3. Review Details & Submit</h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Report Title
              </label>
              <input
                type="text"
                required
                minLength={4}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Deep pothole near northbound crosswalk"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Damage Classification
                </label>
                <select
                  value={damageType}
                  onChange={(e) => setDamageType(e.target.value as DamageType)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="POTHOLE">Pothole</option>
                  <option value="ALLIGATOR_CRACK">Alligator Crack</option>
                  <option value="LONGITUDINAL_CRACK">Longitudinal Crack</option>
                  <option value="TRANSVERSE_CRACK">Transverse Crack</option>
                  <option value="EDGE_BREAK">Edge Break</option>
                  <option value="SURFACE_EROSION">Surface Erosion</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Estimated Severity
                </label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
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
                Field Description
              </label>
              <textarea
                rows={3}
                required
                minLength={6}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe hazard size, lane impact, or standing water..."
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            {/* Location Confirmation Summary */}
            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Location Summary</span>
                {location.locationConfirmed ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed ({location.locationSource})
                  </span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    Unconfirmed — will confirm on submit
                  </span>
                )}
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                {location.formattedAddress || `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`}
              </p>
            </div>

            {submitError && (
              <div className="p-3 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {submitting ? 'Submitting Report...' : 'Submit Road Damage Report'}
            </button>
          </div>
        </div>
      </form>
    </DashboardLayout>
  );
}
