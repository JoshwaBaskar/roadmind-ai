import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { formatDamageType } from '../components/StatusText';
import { api, extractErrorMessage } from '../services/api';
import type { AiFeedbackSample, DatasetVersion } from '../types';

export function DatasetsPage() {
  const [datasets, setDatasets] = useState<DatasetVersion[]>([]);
  const [samples, setSamples] = useState<AiFeedbackSample[]>([]);
  const [versionTag, setVersionTag] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ datasets: DatasetVersion[]; feedbackSamples: AiFeedbackSample[] }>('/datasets');
      setDatasets(res.data.datasets);
      setSamples(res.data.feedbackSamples);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateSnapshot = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/datasets', { versionTag, description });
      setVersionTag('');
      setDescription('');
      await load();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to create dataset snapshot.'));
    }
  };

  const handleExport = async (ds: DatasetVersion) => {
    const res = await api.get(`/datasets/${ds.id}/export`);
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ds.version_tag}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardLayout title="Self-Learning Dataset Management">
      <div className="space-y-6">
        <form
          onSubmit={handleCreateSnapshot}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-semibold">Create Verified Training Snapshot</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Bundles all inspector-verified feedback annotations into a versioned dataset for YOLO retraining.
            </p>
          </div>
          {error && (
            <div className="p-3 rounded bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Dataset Version Tag</label>
              <input
                type="text"
                required
                value={versionTag}
                onChange={(e) => setVersionTag(e.target.value)}
                placeholder="ds-v1.1-verified"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Snapshot Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Includes recent District 4 pothole & crack corrections"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
          >
            Build Dataset Version
          </button>
        </form>

        {/* Dataset Versions */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold">Dataset Versions</h2>
          </div>
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading datasets...</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">Version Tag</th>
                  <th className="py-3 px-4 font-medium">Description</th>
                  <th className="py-3 px-4 font-medium text-right">Samples</th>
                  <th className="py-3 px-4 font-medium text-right">Created</th>
                  <th className="py-3 px-4 font-medium text-right">Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {datasets.map((ds) => (
                  <tr key={ds.id}>
                    <td className="py-3 px-4 font-mono text-xs font-semibold">{ds.version_tag}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{ds.description}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{ds.sample_count}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500">
                      {new Date(ds.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleExport(ds)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>JSON</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Verified Feedback Samples */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold">Inspector-Verified Training Samples ({samples.length})</h2>
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-medium">Report</th>
                <th className="py-3 px-4 font-medium">AI Predicted</th>
                <th className="py-3 px-4 font-medium">Inspector Ground Truth</th>
                <th className="py-3 px-4 font-medium">Inspector</th>
                <th className="py-3 px-4 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {samples.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 px-4 text-xs">
                    <Link to={`/reports/${s.report_id}`} className="font-mono font-semibold text-blue-700 dark:text-blue-400 hover:underline">
                      {s.tracking_code}
                    </Link>
                    <p className="text-slate-600 dark:text-slate-400 truncate max-w-[200px]">{s.title}</p>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    {formatDamageType(s.predicted_type)} · {s.predicted_severity}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    {formatDamageType(s.corrected_type)} · {s.corrected_severity}
                  </td>
                  <td className="py-3 px-4 text-xs">{s.inspector_name}</td>
                  <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">{s.feedback_notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}
