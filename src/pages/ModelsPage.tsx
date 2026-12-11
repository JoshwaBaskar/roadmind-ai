import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { StatusLabel } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { api, extractErrorMessage } from '../services/api';
import type { AiModelVersion, DatasetVersion } from '../types';

export function ModelsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [models, setModels] = useState<AiModelVersion[]>([]);
  const [datasets, setDatasets] = useState<DatasetVersion[]>([]);
  const [loading, setLoading] = useState(true);

  const [versionTag, setVersionTag] = useState('');
  const [architecture, setArchitecture] = useState('YOLOv8m Fine-Tuned');
  const [datasetVersionId, setDatasetVersionId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [mRes, dRes] = await Promise.all([
        api.get<{ models: AiModelVersion[] }>('/models'),
        api.get<{ datasets: DatasetVersion[] }>('/datasets'),
      ]);
      setModels(mRes.data.models);
      setDatasets(dRes.data.datasets);
      if (dRes.data.datasets.length > 0 && !datasetVersionId) {
        setDatasetVersionId(String(dRes.data.datasets[0].id));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRegisterCandidate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/models/train', {
        versionTag,
        architecture,
        datasetVersionId: datasetVersionId ? Number(datasetVersionId) : undefined,
        notes,
      });
      setVersionTag('');
      setNotes('');
      await load();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to register candidate model.'));
    }
  };

  const handleDecision = async (
    id: number,
    decision: 'APPROVE_AND_ACTIVATE' | 'REJECT' | 'ROLLBACK_ACTIVATE'
  ) => {
    setError(null);
    try {
      await api.patch(`/models/${id}/decision`, { decision });
      await load();
    } catch (err) {
      setError(extractErrorMessage(err, 'Model governance action failed.'));
    }
  };

  return (
    <DashboardLayout title="AI Model Governance & Versions">
      <div className="space-y-6">
        <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3 text-xs text-blue-900 dark:text-blue-200">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Controlled Deployment Policy</p>
            <p className="mt-0.5 opacity-90">
              Candidate models trained from inspector feedback never deploy automatically. An administrator must evaluate benchmarks and approve activation or trigger a rollback.
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-md border border-red-200 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {isAdmin && (
          <form
            onSubmit={handleRegisterCandidate}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">Register Candidate Model Run</h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Version Tag</label>
                <input
                  type="text"
                  required
                  value={versionTag}
                  onChange={(e) => setVersionTag(e.target.value)}
                  placeholder="roadmind-yolo8m-v1.2"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Architecture</label>
                <input
                  type="text"
                  value={architecture}
                  onChange={(e) => setArchitecture(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Training Dataset Snapshot</label>
                <select
                  value={datasetVersionId}
                  onChange={(e) => setDatasetVersionId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.version_tag} ({d.sample_count} samples)
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Training Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Fine-tuned on inspector corrections from District 4"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              Register Candidate Version
            </button>
          </form>
        )}

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading model registry...</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">Model Version</th>
                  <th className="py-3 px-4 font-medium">Dataset</th>
                  <th className="py-3 px-4 font-medium text-right">Precision</th>
                  <th className="py-3 px-4 font-medium text-right">Recall</th>
                  <th className="py-3 px-4 font-medium text-right">mAP@50</th>
                  <th className="py-3 px-4 font-medium text-right">Agreement</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  {isAdmin && <th className="py-3 px-4 font-medium text-right">Governance</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {models.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 px-4 max-w-xs">
                      <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">{m.version_tag}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{m.architecture}</p>
                      {m.notes && <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{m.notes}</p>}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">{m.dataset_version_tag || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {m.precision_score !== null ? m.precision_score.toFixed(2) : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {m.recall_score !== null ? m.recall_score.toFixed(2) : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {m.map50_score !== null ? m.map50_score.toFixed(2) : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {m.inspector_agreement_rate !== null
                        ? `${Math.round(m.inspector_agreement_rate * 100)}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusLabel status={m.status} />
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {m.status === 'CANDIDATE' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDecision(m.id, 'APPROVE_AND_ACTIVATE')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDecision(m.id, 'REJECT')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 text-red-700 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}
                        {m.status === 'ARCHIVED' && (
                          <button
                            type="button"
                            onClick={() => handleDecision(m.id, 'ROLLBACK_ACTIVATE')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Rollback</span>
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
