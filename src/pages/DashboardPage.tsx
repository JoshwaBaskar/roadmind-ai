import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, ClipboardCheck, MapPin, Wrench } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { RoadMap } from '../components/RoadMap';
import { formatDamageType, SeverityLabel, StatusLabel } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import type { RoadReport } from '../types';

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [reports, setReports] = useState<RoadReport[]>([]);
  const [myReports, setMyReports] = useState<RoadReport[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [allRes, mineRes] = await Promise.all([
          api.get<{ reports: RoadReport[] }>('/reports'),
          api.get<{ reports: RoadReport[] }>('/reports?mine=true'),
        ]);
        setReports(allRes.data.reports);
        setMyReports(mineRes.data.reports);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const totalCount = reports.length;
  const pendingCount = reports.filter((r) => r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW').length;
  const activeRepairCount = reports.filter((r) => r.status === 'REPAIR_ASSIGNED' || r.status === 'IN_REPAIR').length;
  const repairedCount = reports.filter((r) => r.status === 'REPAIRED' || r.status === 'CLOSED').length;

  const displayList = user?.role === 'CITIZEN' ? (myReports.length > 0 ? myReports : reports) : reports;

  return (
    <DashboardLayout
      title={user?.role === 'ADMIN' ? 'Municipal Operations Overview' : user?.role === 'INSPECTOR' ? 'Inspector Operations Overview' : 'Citizen Dashboard'}
      actionButton={
        <Link
          to="/report"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Report Road Damage</span>
        </Link>
      }
    >
      <div className="space-y-6">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {user?.role === 'CITIZEN' ? 'My Submitted Reports' : 'Total City Reports'}
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold tabular-nums">
              {user?.role === 'CITIZEN' ? myReports.length : totalCount}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {totalCount} total across network
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Pending Verification</p>
            <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {pendingCount}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Awaiting inspector review</p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Active Repairs</p>
            <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
              {activeRepairCount}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Assigned or in progress</p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Completed Repairs</p>
            <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {repairedCount}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Verified restored segments</p>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid sm:grid-cols-3 gap-4">
          <Link
            to="/report"
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-600 transition-colors flex items-center gap-3"
          >
            <Camera className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Submit Damage Report</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Upload photo, GPS & AI scan</p>
            </div>
          </Link>
          <Link
            to="/map"
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-600 transition-colors flex items-center gap-3"
          >
            <MapPin className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Explore Nearby Hazards</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Filter severity on Leaflet map</p>
            </div>
          </Link>
          {user?.role === 'INSPECTOR' || user?.role === 'ADMIN' ? (
            <Link
              to="/inspector"
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-600 transition-colors flex items-center gap-3"
            >
              <ClipboardCheck className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Open Inspection Queue</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Verify AI results & duplicates</p>
              </div>
            </Link>
          ) : (
            <Link
              to="/repairs"
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-600 transition-colors flex items-center gap-3"
            >
              <Wrench className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Track Repair Progress</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">View crew dispatch & before/after</p>
              </div>
            </Link>
          )}
        </div>

        {/* Map + Recent Reports Split */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">Live Road Damage Map</h2>
              <Link to="/map" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
                Full Map View
              </Link>
            </div>
            <RoadMap
              reports={reports}
              heightClass="h-[380px]"
              onSelectReport={(id) => navigate(`/reports/${id}`)}
            />
          </div>

          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">
                {user?.role === 'CITIZEN' && myReports.length > 0 ? 'Your Recent Reports' : 'Recent Network Reports'}
              </h2>
              <Link to="/my-reports" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
                View All
              </Link>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {loading ? (
                <div className="p-6 space-y-3">
                  <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-3/4" />
                  <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-1/2" />
                  <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-5/6" />
                </div>
              ) : displayList.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-400">No reports logged yet.</p>
                  <Link
                    to="/report"
                    className="inline-block px-4 py-2 rounded-md bg-blue-700 text-white text-xs font-semibold"
                  >
                    Submit First Report
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {displayList.slice(0, 6).map((report) => (
                    <Link
                      key={report.id}
                      to={`/reports/${report.id}`}
                      className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {report.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          <span className="font-mono tabular-nums">{report.tracking_code}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{formatDamageType(report.damage_type)}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{report.road_name || report.address}</span>
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <SeverityLabel severity={report.severity} />
                        <StatusLabel status={report.status} />
                      </div>
                    </Link>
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
