import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardLayout } from '../components/DashboardLayout';
import { formatDamageType } from '../components/StatusText';
import { api } from '../services/api';

interface AnalyticsPayload {
  kpis: {
    totalReports: number;
    pendingReports: number;
    verifiedActiveReports: number;
    completedRepairs: number;
    duplicateFlagged: number;
  };
  byCategory: Array<{ category: string; count: number }>;
  bySeverity: Array<{ severity: string; count: number }>;
  monthlyTrends: Array<{ month: string; total: number; repaired: number }>;
  hotspots: Array<{
    corridor: string;
    reportCount: number;
    highSeverityCount: number;
    avgLat: number;
    avgLng: number;
  }>;
  repairPerformance: {
    totalTasks: number;
    finishedTasks: number;
    avgEstimatedCost: number | null;
    avgActualCost: number | null;
  };
  aiPerformance: {
    totalInspections: number;
    agreedCount: number;
    agreementRatePercent: number;
  };
}

const SEVERITY_FILL: Record<string, string> = {
  CRITICAL: '#dc2626',
  HIGH: '#ea580c',
  MEDIUM: '#d97706',
  LOW: '#16a34a',
};

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<AnalyticsPayload>('/analytics')
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <DashboardLayout title="Infrastructure Analytics">
        <div className="p-6 text-sm text-slate-500">Computing live database analytics...</div>
      </DashboardLayout>
    );
  }

  const categoryData = data.byCategory.map((item) => ({
    name: formatDamageType(item.category),
    count: item.count,
  }));

  return (
    <DashboardLayout title="Infrastructure Analytics">
      <div className="space-y-6">
        {/* KPI Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Reports</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">{data.kpis.totalReports}</p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Pending Review</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {data.kpis.pendingReports}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Verified Active</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
              {data.kpis.verifiedActiveReports}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Completed Repairs</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {data.kpis.completedRepairs}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">AI Inspector Agreement</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">
              {data.aiPerformance.agreementRatePercent}%
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {data.aiPerformance.agreedCount}/{data.aiPerformance.totalInspections} verified cases
            </p>
          </div>
        </div>

        {/* Charts Grid */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Damage Category Distribution</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData} margin={{ top: 10, right: 16, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Severity Distribution</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.bySeverity}
                    dataKey="count"
                    nameKey="severity"
                    cx="50%"
                    cy="50%"
                    outerRadius={90}
                    label={({ name, value }) => `${name ?? ''} (${value ?? 0})`}
                  >
                    {data.bySeverity.map((entry) => (
                      <Cell key={entry.severity} fill={SEVERITY_FILL[entry.severity] || '#64748b'} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Monthly Trend + Repair Performance */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Monthly Reporting & Repair Trends</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.monthlyTrends} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="total" name="Reports" stroke="#1d4ed8" fill="#1d4ed833" />
                  <Area type="monotone" dataKey="repaired" name="Repaired" stroke="#16a34a" fill="#16a34a33" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Repair Performance & Cost Summary</h2>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 block">Total Repair Tasks</span>
                <span className="font-display text-xl font-bold tabular-nums">{data.repairPerformance.totalTasks}</span>
              </div>
              <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 block">Finished Tasks</span>
                <span className="font-display text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {data.repairPerformance.finishedTasks}
                </span>
              </div>
              <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 block">Avg. Estimated Cost</span>
                <span className="font-mono text-lg font-semibold tabular-nums">
                  ${data.repairPerformance.avgEstimatedCost ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 block">Avg. Actual Cost</span>
                <span className="font-mono text-lg font-semibold tabular-nums">
                  ${data.repairPerformance.avgActualCost ?? 0}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Geographic Hotspots Table */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold">Geographic Corridor Hotspots</h2>
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-medium">Corridor / Street</th>
                <th className="py-3 px-4 font-medium text-right">Reports</th>
                <th className="py-3 px-4 font-medium text-right">Critical/High</th>
                <th className="py-3 px-4 font-medium text-right">Centroid GPS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {data.hotspots.map((h) => (
                <tr key={h.corridor}>
                  <td className="py-3 px-4 font-medium">{h.corridor}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{h.reportCount}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                    {h.highSeverityCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500">
                    {h.avgLat.toFixed(4)}, {h.avgLng.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}
