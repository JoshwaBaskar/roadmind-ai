import { useState } from 'react';

interface BeforeAfterCompareProps {
  beforeUrl: string;
  afterUrl: string;
  beforeCaption?: string;
  afterCaption?: string;
}

export function BeforeAfterCompare({
  beforeUrl,
  afterUrl,
  beforeCaption = 'Before Repair',
  afterCaption = 'After Repair',
}: BeforeAfterCompareProps) {
  const [splitPercent, setSplitPercent] = useState(50);

  return (
    <div className="space-y-3">
      <div className="relative w-full aspect-[4/3] overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 select-none">
        <img
          src={afterUrl}
          alt={afterCaption}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt={beforeCaption}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>

        {/* Vertical divider */}
        <div
          style={{ left: `${splitPercent}%` }}
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-sm pointer-events-none"
        >
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-900/90 border border-white text-white flex items-center justify-center text-xs font-mono">
            ||
          </div>
        </div>

        <div className="absolute top-3 left-3 px-2 py-1 rounded bg-slate-900/80 text-white text-xs font-medium pointer-events-none">
          Before
        </div>
        <div className="absolute top-3 right-3 px-2 py-1 rounded bg-emerald-700/90 text-white text-xs font-medium pointer-events-none">
          After
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Before</span>
        <input
          type="range"
          min={0}
          max={100}
          value={splitPercent}
          onChange={(e) => setSplitPercent(Number(e.target.value))}
          aria-label="Compare before and after repair photographs"
          className="w-full accent-blue-700 cursor-pointer"
        />
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">After</span>
      </div>
    </div>
  );
}
