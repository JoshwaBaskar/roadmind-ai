import { AlertOctagon, AlertTriangle, CheckCircle2, Clock, Info, Wrench } from 'lucide-react';
import type { ReportStatus, SeverityLevel } from '../types';

export function formatDamageType(val: string): string {
  return val
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

export function formatStatusLabel(val: string): string {
  return val
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

export function SeverityLabel({ severity }: { severity: SeverityLevel | string }) {
  const config: Record<string, { color: string; Icon: typeof AlertOctagon; label: string }> = {
    CRITICAL: { color: 'text-red-600 dark:text-red-400', Icon: AlertOctagon, label: 'Critical' },
    HIGH: { color: 'text-orange-600 dark:text-orange-400', Icon: AlertTriangle, label: 'High' },
    MEDIUM: { color: 'text-amber-600 dark:text-amber-400', Icon: Info, label: 'Medium' },
    LOW: { color: 'text-emerald-600 dark:text-emerald-400', Icon: CheckCircle2, label: 'Low' },
  };
  const item = config[severity] ?? config.MEDIUM;
  const Icon = item.Icon;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${item.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{item.label}</span>
    </span>
  );
}

export function StatusLabel({ status }: { status: ReportStatus | string }) {
  const isDone = status === 'REPAIRED' || status === 'CLOSED' || status === 'VERIFIED';
  const isInProgress = status === 'IN_REPAIR' || status === 'REPAIR_ASSIGNED' || status === 'IN_PROGRESS';
  const isRejected = status === 'REJECTED' || status === 'DUPLICATE';

  let color = 'text-slate-600 dark:text-slate-300';
  let Icon = Clock;

  if (isDone) {
    color = 'text-emerald-700 dark:text-emerald-400';
    Icon = CheckCircle2;
  } else if (isInProgress) {
    color = 'text-blue-700 dark:text-blue-400';
    Icon = Wrench;
  } else if (isRejected) {
    color = 'text-rose-700 dark:text-rose-400';
    Icon = AlertTriangle;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{formatStatusLabel(status)}</span>
    </span>
  );
}
