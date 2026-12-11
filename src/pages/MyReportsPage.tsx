import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Search } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { formatDamageType, SeverityLabel, StatusLabel } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import type { RoadReport } from '../types';

export function MyReportsPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<RoadReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<'mine' | 'all'>(user?.role === 'CITIZEN' ? 'mine' : 'all');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (scope === 'mine') params.set('mine', 'true');
        if (statusFilter !== 'ALL') params.set('status', statusFilter);
        if (severityFilter !== 'ALL') params.set('severity', severityFilter);
        if (search.trim()) params.set('search', search.trim());

        const res = await api.get<{ reports: RoadReport[] }>(`/reports?${params.toString()}`);
        setReports(res.data.reports);
      } finally {
        setLoading(false);
      }
    };
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [scope, statusFilter, severityFilter, search]);

  return (
    <DashboardLayout
      title="Road Damage Reports"
      actionButton={
        <Link
          to="/report"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>New Report</span>
        </Link>
      }
    >
      <div className="space-y-5">
        {/* Filter Toolbar */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-md bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setScope('mine')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  scope === 'mine'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                My Submissions
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  scope === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                All City Reports
              </button>
            </div>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              aria-label="Filter by severity"
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="VERIFIED">Verified</option>
              <option value="REPAIR_ASSIGNED">Repair Assigned</option>
              <option value="IN_REPAIR">In Repair</option>
              <option value="REPAIRED">Repaired</option>
              <option value="DUPLICATE">Duplicate</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search street, code, title..."
              className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
        </div>

        {/* Reports Table */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-full" />
              <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-full" />
              <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded w-full" />
            </div>
          ) : reports.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No reports match the current filters.
              </p>
              <Link
                to="/report"
                className="inline-block px-4 py-2 rounded-md bg-blue-700 text-white text-xs font-semibold"
              >
                Submit a Road Damage Report
              </Link>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">Code</th>
                  <th className="py-3 px-4 font-medium">Hazard Report</th>
                  <th className="py-3 px-4 font-medium">Classification</th>
                  <th className="py-3 px-4 font-medium">Severity</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {reports.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <Link to={`/reports/${r.id}`} className="text-blue-700 dark:text-blue-400 hover:underline font-semibold">
                        {r.tracking_code}
                      </Link>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <Link to={`/reports/${r.id}`} className="font-medium text-slate-900 dark:text-slate-100 hover:underline block truncate">
                        {r.title}
                      </Link>
                      <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">
                        {r.formatted_address || r.address || r.road_name}
                        {r.location_source ? ` · ${r.location_source}` : ''}
                        {r.is_potential_duplicate === 1 ? ' · Potential duplicate flagged' : ''}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatDamageType(r.damage_type)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SeverityLabel severity={r.severity} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusLabel status={r.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(r.created_at).toLocaleDateString()}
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
