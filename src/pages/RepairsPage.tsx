import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Upload } from 'lucide-react';
import { BeforeAfterCompare } from '../components/BeforeAfterCompare';
import { DashboardLayout } from '../components/DashboardLayout';
import { formatDamageType, SeverityLabel, StatusLabel } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { api, extractErrorMessage } from '../services/api';
import type { RepairTask, RoadReport } from '../types';

export function RepairsPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN' || user?.role === 'INSPECTOR';

  const [repairs, setRepairs] = useState<RepairTask[]>([]);
  const [eligibleReports, setEligibleReports] = useState<RoadReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [reportId, setReportId] = useState<number | ''>('');
  const [crewName, setCrewName] = useState('');
  const [priority, setPriority] = useState<'URGENT' | 'HIGH' | 'NORMAL' | 'LOW'>('HIGH');
  const [estimatedCost, setEstimatedCost] = useState('1500');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [compareTask, setCompareTask] = useState<RepairTask | null>(null);

  const loadRepairs = async () => {
    setLoading(true);
    try {
      const [repRes, rptRes] = await Promise.all([
        api.get<{ repairs: RepairTask[] }>('/repairs'),
        api.get<{ reports: RoadReport[] }>('/reports'),
      ]);
      setRepairs(repRes.data.repairs);
      const assignable = rptRes.data.reports.filter(
        (r) => !['REPAIRED', 'CLOSED', 'DUPLICATE', 'REJECTED'].includes(r.status)
      );
      setEligibleReports(assignable);
      if (assignable.length > 0 && !reportId) setReportId(assignable[0].id);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRepairs();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!reportId) {
      setFormError('Select a report first.');
      return;
    }
    try {
      await api.post('/repairs', {
        reportId: Number(reportId),
        crewName,
        priority,
        estimatedCost: Number(estimatedCost || 0),
        scheduledDate,
        notes,
      });
      setShowCreate(false);
      setCrewName('');
      setNotes('');
      await loadRepairs();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Unable to assign repair task.'));
    }
  };

  const updateTaskStatus = async (taskId: number, status: string) => {
    await api.patch(`/repairs/${taskId}`, { status });
    await loadRepairs();
  };

  const updateActualCost = async (taskId: number, actualCost: number) => {
    await api.patch(`/repairs/${taskId}`, { actualCost });
    await loadRepairs();
  };

  const uploadEvidence = async (taskId: number, evidenceType: 'BEFORE' | 'AFTER', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        await api.post(`/repairs/${taskId}/evidence`, {
          evidenceType,
          imageData: reader.result,
          caption: `${evidenceType === 'AFTER' ? 'Completed repair' : 'Pre-repair'} photo uploaded by ${user?.name}`,
        });
        await loadRepairs();
      }
    };
    reader.readAsDataURL(file);
  };

  const attachSampleAfterPhoto = async (taskId: number) => {
    await api.post(`/repairs/${taskId}/evidence`, {
      evidenceType: 'AFTER',
      imageData: '/src/assets/images/sample_repaired_asphalt_1796977518321.jpg',
      caption: 'Completed hot-mix asphalt patch verified flush with grade',
    });
    await loadRepairs();
  };

  return (
    <DashboardLayout
      title="Repair Management"
      actionButton={
        canManage && (
          <button
            type="button"
            onClick={() => setShowCreate((s) => !s)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showCreate ? 'Close Form' : 'Assign Repair Task'}</span>
          </button>
        )
      }
    >
      <div className="space-y-6">
        {showCreate && canManage && (
          <form
            onSubmit={handleCreate}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">Dispatch New Repair Task</h2>
            {formError && (
              <div className="p-3 rounded bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {formError}
              </div>
            )}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Road Report</label>
                <select
                  value={reportId}
                  onChange={(e) => setReportId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {eligibleReports.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.tracking_code} — {r.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Repair Crew Name</label>
                <input
                  type="text"
                  required
                  value={crewName}
                  onChange={(e) => setCrewName(e.target.value)}
                  placeholder="Crew Delta - Asphalt Unit 2"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as typeof priority)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="URGENT">Urgent</option>
                  <option value="HIGH">High</option>
                  <option value="NORMAL">Normal</option>
                  <option value="LOW">Low</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Estimated Cost ($)</label>
                <input
                  type="number"
                  value={estimatedCost}
                  onChange={(e) => setEstimatedCost(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Scheduled Date</label>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Dispatch Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Scope of patching & traffic cones"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              Create Repair Task
            </button>
          </form>
        )}

        {compareTask && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">
                Before & After Verification · {compareTask.tracking_code}
              </h2>
              <button
                type="button"
                onClick={() => setCompareTask(null)}
                className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
              >
                Close Comparison
              </button>
            </div>
            <div className="max-w-2xl">
              <BeforeAfterCompare
                beforeUrl={
                  compareTask.evidence?.find((e) => e.evidence_type === 'BEFORE')?.image_url ||
                  compareTask.report_image_url ||
                  ''
                }
                afterUrl={compareTask.evidence?.find((e) => e.evidence_type === 'AFTER')?.image_url || ''}
              />
            </div>
          </div>
        )}

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading repair tasks...</div>
        ) : repairs.length === 0 ? (
          <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-500">
            No repair tasks scheduled yet.
          </div>
        ) : (
          <div className="space-y-4">
            {repairs.map((task) => {
              const beforeEv = task.evidence?.find((e) => e.evidence_type === 'BEFORE');
              const afterEv = task.evidence?.find((e) => e.evidence_type === 'AFTER');

              return (
                <div
                  key={task.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <Link
                          to={`/reports/${task.report_id}`}
                          className="font-mono font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          {task.tracking_code}
                        </Link>
                        <span aria-hidden="true">·</span>
                        <span>{formatDamageType(task.damage_type || 'POTHOLE')}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Priority: {task.priority}</span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {task.report_title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Crew: <span className="font-semibold">{task.crew_name}</span> · Scheduled:{' '}
                        <span className="font-mono tabular-nums">{task.scheduled_date}</span>
                        {task.completed_date ? ` · Completed: ${task.completed_date}` : ''}
                      </p>
                      {task.notes && <p className="text-xs text-slate-500 dark:text-slate-400">{task.notes}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {task.severity && <SeverityLabel severity={task.severity} />}
                      <StatusLabel status={task.status} />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                      <span>Est. Cost: ${task.estimated_cost}</span>
                      <span>
                        Actual Cost: $
                        {canManage ? (
                          <input
                            type="number"
                            defaultValue={task.actual_cost || ''}
                            placeholder="0"
                            onBlur={(e) => {
                              const val = Number(e.target.value);
                              if (Number.isFinite(val) && val !== task.actual_cost) {
                                updateActualCost(task.id, val);
                              }
                            }}
                            className="w-20 ml-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        ) : (
                          task.actual_cost || 0
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {beforeEv && afterEv && (
                        <button
                          type="button"
                          onClick={() => setCompareTask(task)}
                          className="px-3 py-1.5 rounded-md border border-blue-700 text-blue-700 dark:text-blue-400 dark:border-blue-500 text-xs font-medium hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer whitespace-nowrap"
                        >
                          Compare Before & After
                        </button>
                      )}

                      {canManage && (
                        <>
                          <select
                            value={task.status}
                            onChange={(e) => updateTaskStatus(task.id, e.target.value)}
                            aria-label="Update repair status"
                            className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                          >
                            <option value="SCHEDULED">Scheduled</option>
                            <option value="IN_PROGRESS">In Progress</option>
                            <option value="COMPLETED">Completed</option>
                            <option value="VERIFIED">Verified</option>
                          </select>

                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload After Photo</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={(e) => uploadEvidence(task.id, 'AFTER', e)}
                              className="hidden"
                            />
                          </label>

                          {!afterEv && (
                            <button
                              type="button"
                              onClick={() => attachSampleAfterPhoto(task.id)}
                              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                            >
                              Use Sample After Photo
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
