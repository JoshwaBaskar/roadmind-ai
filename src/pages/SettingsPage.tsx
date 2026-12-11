import { useEffect, useState, type FormEvent } from 'react';
import { DashboardLayout } from '../components/DashboardLayout';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { api, extractErrorMessage } from '../services/api';

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const isAdmin = user?.role === 'ADMIN';

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [dupRadius, setDupRadius] = useState('75');
  const [dupWindow, setDupWindow] = useState('168');
  const [autoAssign, setAutoAssign] = useState('true');
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<
    Array<{ id: number; actor_name: string | null; action: string; entity_type: string; created_at: string }>
  >([]);

  useEffect(() => {
    if (!isAdmin) return;
    api.get<{ settings: Record<string, string> }>('/settings').then((res) => {
      setDupRadius(res.data.settings.duplicate_radius_meters || '75');
      setDupWindow(res.data.settings.duplicate_window_hours || '168');
      setAutoAssign(res.data.settings.auto_assign_inspectors || 'true');
    });
    api.get<{ logs: typeof auditLogs }>('/audit-logs').then((res) => setAuditLogs(res.data.logs));
  }, [isAdmin]);

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileErr(null);
    setProfileMsg(null);
    try {
      await api.patch('/auth/me', {
        name,
        phone,
        department,
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      });
      await refreshUser();
      setCurrentPassword('');
      setNewPassword('');
      setProfileMsg('Profile updated.');
    } catch (err) {
      setProfileErr(extractErrorMessage(err, 'Failed to update profile.'));
    }
  };

  const handlePlatformSave = async (e: FormEvent) => {
    e.preventDefault();
    setSettingsMsg(null);
    await api.patch('/settings', {
      duplicate_radius_meters: dupRadius,
      duplicate_window_hours: dupWindow,
      auto_assign_inspectors: autoAssign,
    });
    setSettingsMsg('Platform settings saved.');
  };

  return (
    <DashboardLayout title="Profile & Platform Settings">
      <div className="space-y-6 max-w-4xl">
        {/* Theme Preference */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold">Appearance Theme</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch between light daylight inspection mode and dark operations mode.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-md bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                theme === 'light' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                theme === 'dark' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Dark
            </button>
          </div>
        </div>

        {/* Profile Form */}
        <form
          onSubmit={handleProfileSave}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h2 className="font-display text-base font-semibold">Account Profile</h2>
          {profileErr && <p className="text-xs text-red-600">{profileErr}</p>}
          {profileMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{profileMsg}</p>}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department / Affiliation</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Role</label>
              <input
                type="text"
                disabled
                value={user?.role || ''}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono opacity-75"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Current Password (only if changing)</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">New Password (min. 8 chars)</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
          >
            Save Profile
          </button>
        </form>

        {/* Admin Platform Settings */}
        {isAdmin && (
          <>
            <form
              onSubmit={handlePlatformSave}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <h2 className="font-display text-base font-semibold">Spatial Deduplication & Dispatch Rules</h2>
              {settingsMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{settingsMsg}</p>}
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Duplicate Radius (meters)</label>
                  <input
                    type="number"
                    value={dupRadius}
                    onChange={(e) => setDupRadius(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Duplicate Time Window (hours)</label>
                  <input
                    type="number"
                    value={dupWindow}
                    onChange={(e) => setDupWindow(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Auto-Assign Inspectors</label>
                  <select
                    value={autoAssign}
                    onChange={(e) => setAutoAssign(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="true">Enabled</option>
                    <option value="false">Manual Assignment</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                Save Platform Settings
              </button>
            </form>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold">Recent Audit Logs</h2>
              </div>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2.5 px-4 font-medium">Action</th>
                    <th className="py-2.5 px-4 font-medium">Actor</th>
                    <th className="py-2.5 px-4 font-medium">Entity</th>
                    <th className="py-2.5 px-4 font-medium text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {auditLogs.slice(0, 15).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono font-semibold">{log.action}</td>
                      <td className="py-2.5 px-4">{log.actor_name || 'System'}</td>
                      <td className="py-2.5 px-4 font-mono">{log.entity_type}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
