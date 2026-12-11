import { useState } from 'react';
import { Eye, EyeOff, ImageOff } from 'lucide-react';
import type { BoundingBoxPrediction } from '../types';
import { formatDamageType } from './StatusText';

interface AnnotatedRoadImageProps {
  src: string;
  alt: string;
  detections?: BoundingBoxPrediction[];
  className?: string;
  aspectClass?: string;
  showToggle?: boolean;
}

export function AnnotatedRoadImage({
  src,
  alt,
  detections = [],
  className = '',
  aspectClass = 'aspect-[4/3]',
  showToggle = true,
}: AnnotatedRoadImageProps) {
  const [showBoxes, setShowBoxes] = useState(true);
  const [imgError, setImgError] = useState(false);

  const boxColor = (severity: string) => {
    switch (severity) {
      case 'CRITICAL':
        return '#dc2626';
      case 'HIGH':
        return '#ea580c';
      case 'MEDIUM':
        return '#d97706';
      default:
        return '#16a34a';
    }
  };

  return (
    <div className={`relative overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 ${aspectClass} ${className}`}>
      {imgError || !src ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-900 dark:to-slate-800 text-slate-500 dark:text-slate-400">
          <ImageOff className="w-8 h-8 mb-2 opacity-70" />
          <p className="text-sm font-medium">{alt}</p>
          <p className="text-xs opacity-75 mt-1">Image preview unavailable</p>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover block"
        />
      )}

      {showBoxes && !imgError && detections.length > 0 && (
        <div className="absolute inset-0 pointer-events-none">
          {detections.map((box, idx) => {
            const stroke = boxColor(box.severity);
            const confPct = box.confidence > 0 ? `${Math.round(box.confidence * 100)}%` : 'DEMO';
            return (
              <div
                key={`${box.label}-${idx}`}
                style={{
                  left: `${box.x}%`,
                  top: `${box.y}%`,
                  width: `${box.width}%`,
                  height: `${box.height}%`,
                  borderColor: stroke,
                  backgroundColor: `${stroke}18`,
                }}
                className="absolute border-2 rounded-sm"
              >
                <div
                  style={{ backgroundColor: stroke }}
                  className="inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] font-mono font-semibold text-white whitespace-nowrap -translate-y-full"
                >
                  <span>{formatDamageType(box.label)}</span>
                  <span className="tabular-nums opacity-90">{confPct}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showToggle && detections.length > 0 && !imgError && (
        <button
          type="button"
          onClick={() => setShowBoxes((v) => !v)}
          className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900/85 text-white text-xs font-medium hover:bg-slate-900 transition-colors cursor-pointer"
        >
          {showBoxes ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{showBoxes ? 'Hide Detections' : 'Show Detections'}</span>
        </button>
      )}
    </div>
  );
}
