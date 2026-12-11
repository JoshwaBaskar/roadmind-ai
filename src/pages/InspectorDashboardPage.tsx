import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { formatDamageType, SeverityLabel, StatusLabel } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import type { RoadReport, User } from '../types';

export function InspectorDashboardPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<RoadReport[]>([]);
  const [inspectors, setInspectors] = useState<User[]>([]);
  const [tab, setTab] = useState<'pending' | 'duplicates' | 'verified' | 'all'>('pending');
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [repRes, usrRes] = await Promise.all([
        api.get<{ reports: RoadReport[] }>('/reports'),
        api.get<{ users: User[] }>('/users?role=INSPECTOR'),
      ]);
      setReports(repRes.data.reports);
      setInspectors(usrRes.data.users);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const assignInspector = async (reportId: number, inspectorId: number) => {
    await api.patch(`/reports/${reportId}/assign`, { inspectorId });
    await loadData();
  };

  const pendingReports = reports.filter((r) => r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW');
  const duplicateFlagged = reports.filter((r) => r.is_potential_duplicate === 1 || r.status === 'DUPLICATE');
  const verifiedReports = reports.filter((r) =>
    ['VERIFIED', 'REPAIR_ASSIGNED', 'IN_REPAIR', 'REPAIRED', 'CLOSED'].includes(r.status)
  );

  const visibleList =
    tab === 'pending'
      ? pendingReports
      : tab === 'duplicates'
      ? duplicateFlagged
      : tab === 'verified'
      ? verifiedReports
      : reports;

  return (
    <DashboardLayout title="Inspector Verification Queue">
      <div className="space-y-6">
        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Pending Verification</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {pendingReports.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Potential Duplicates</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-orange-600 dark:text-orange-400">
              {duplicateFlagged.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Verified Damage</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {verifiedReports.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Assigned to Me</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">
              {reports.filter((r) => r.assigned_inspector_id === user?.id).length}
            </p>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="inline-flex p-1 rounded-md bg-slate-200/70 dark:bg-slate-800">
          {[
            { id: 'pending', label: `Pending (${pendingReports.length})` },
            { id: 'duplicates', label: `Duplicates (${duplicateFlagged.length})` },
            { id: 'verified', label: `Verified (${verifiedReports.length})` },
            { id: 'all', label: `All (${reports.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3.5 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Queue Table */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading inspection queue...</div>
          ) : visibleList.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No reports in this inspection queue.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">Report</th>
                  <th className="py-3 px-4 font-medium">AI Prediction</th>
                  <th className="py-3 px-4 font-medium">Severity</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Assigned Inspector</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {visibleList.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 px-4 max-w-xs">
                      <p className="font-mono text-xs text-slate-500 tabular-nums">{r.tracking_code}</p>
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{r.title}</p>
                      {r.is_potential_duplicate === 1 && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Potential duplicate ({Math.round((r.duplicate_score || 0) * 100)}%)</span>
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-medium">{formatDamageType(r.damage_type)}</span>
                      <span className="block text-slate-500 font-mono tabular-nums">
                        {r.inference_mode === 'DEMO_MODE'
                          ? 'Demo Mode'
                          : r.confidence_score
                          ? `${Math.round(r.confidence_score * 100)}% conf.`
                          : 'Manual'}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SeverityLabel severity={r.severity} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusLabel status={r.status} />
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {user?.role === 'ADMIN' ? (
                        <select
                          value={r.assigned_inspector_id ?? ''}
                          onChange={(e) => {
                            if (e.target.value) assignInspector(r.id, Number(e.target.value));
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        >
                          <option value="">Unassigned</option>
                          {inspectors.map((insp) => (
                            <option key={insp.id} value={insp.id}>
                              {insp.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>{r.inspector_name || 'Unassigned'}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Link
                        to={`/inspections/${r.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                      >
                        <span>Inspect</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </td>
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
