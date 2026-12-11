import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { RoadReport } from '../types';
import { INDIA_DEFAULT_CENTER, INDIA_DEFAULT_ZOOM } from '../utils/indiaAddress';
import { formatDamageType, formatStatusLabel } from './StatusText';

interface RoadMapProps {
  reports: RoadReport[];
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  interactivePicker?: boolean;
  draggableMarker?: boolean;
  pickedLocation?: { lat: number; lng: number } | null;
  gpsPosition?: { lat: number; lng: number; accuracyMeters: number | null } | null;
  onPickLocation?: (lat: number, lng: number) => void;
  onSelectReport?: (reportId: number) => void;
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#dc2626',
  HIGH: '#ea580c',
  MEDIUM: '#d97706',
  LOW: '#16a34a',
};

const PICKER_ICON = L.divIcon({
  className: 'roadmind-draggable-pin',
  html: `<div style="width:28px;height:28px;border-radius:9999px 9999px 9999px 0;background:#1d4ed8;border:3px solid #ffffff;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;transform:rotate(45deg);"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 28],
  popupAnchor: [0, -28],
});

export function RoadMap({
  reports,
  center = INDIA_DEFAULT_CENTER,
  zoom = INDIA_DEFAULT_ZOOM,
  heightClass = 'h-[440px]',
  interactivePicker = false,
  draggableMarker = true,
  pickedLocation = null,
  gpsPosition = null,
  onPickLocation,
  onSelectReport,
}: RoadMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pickerMarkerRef = useRef<L.Marker | null>(null);
  const gpsLayerRef = useRef<L.LayerGroup | null>(null);
  const onPickRef = useRef(onPickLocation);
  onPickRef.current = onPickLocation;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    const gpsGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;
    gpsLayerRef.current = gpsGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      gpsLayerRef.current = null;
      pickerMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.setView(center, zoom, { animate: false });
    }
  }, [center[0], center[1], zoom]);

  // Handle click-to-place location mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !interactivePicker) return;

    const handler = (e: L.LeafletMouseEvent) => {
      onPickRef.current?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [interactivePicker]);

  // Render original device GPS position & measured accuracy circle separately from the road-damage pin
  useEffect(() => {
    const gpsGroup = gpsLayerRef.current;
    if (!gpsGroup) return;
    gpsGroup.clearLayers();

    if (gpsPosition && Number.isFinite(gpsPosition.lat) && Number.isFinite(gpsPosition.lng)) {
      if (gpsPosition.accuracyMeters && gpsPosition.accuracyMeters > 0) {
        L.circle([gpsPosition.lat, gpsPosition.lng], {
          radius: Math.min(gpsPosition.accuracyMeters, 500),
          color: '#0284c7',
          weight: 1,
          dashArray: '4 4',
          fillColor: '#0284c7',
          fillOpacity: 0.1,
        }).addTo(gpsGroup);
      }

      L.circleMarker([gpsPosition.lat, gpsPosition.lng], {
        radius: 5,
        color: '#ffffff',
        weight: 2,
        fillColor: '#0284c7',
        fillOpacity: 0.95,
      })
        .bindPopup('Device GPS reading (your current position)')
        .addTo(gpsGroup);
    }
  }, [gpsPosition?.lat, gpsPosition?.lng, gpsPosition?.accuracyMeters]);

  // Render draggable marker for selected damaged road location
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickerMarkerRef.current) {
      pickerMarkerRef.current.remove();
      pickerMarkerRef.current = null;
    }

    if (pickedLocation && Number.isFinite(pickedLocation.lat) && Number.isFinite(pickedLocation.lng)) {
      const marker = L.marker([pickedLocation.lat, pickedLocation.lng], {
        draggable: interactivePicker && draggableMarker,
        icon: PICKER_ICON,
      })
        .bindPopup(
          interactivePicker && draggableMarker
            ? 'Damaged road location pin (drag to match exact hazard)'
            : 'Confirmed damaged road location'
        )
        .addTo(map);

      if (interactivePicker && draggableMarker) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onPickRef.current?.(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
        });
      }

      pickerMarkerRef.current = marker;
    }
  }, [pickedLocation?.lat, pickedLocation?.lng, interactivePicker, draggableMarker]);

  // Render report markers
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const r of reports) {
      if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) continue;
      const color = SEVERITY_COLORS[r.severity] || '#d97706';
      const marker = L.circleMarker([r.latitude, r.longitude], {
        radius: r.severity === 'CRITICAL' ? 9 : 7,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.92,
      });

      const popupEl = document.createElement('div');
      popupEl.className = 'min-w-[210px] space-y-1.5 text-xs';

      const codeEl = document.createElement('div');
      codeEl.className = 'font-mono text-[11px] opacity-75';
      codeEl.textContent = `${r.tracking_code} · ${r.severity}`;
      popupEl.appendChild(codeEl);

      const titleEl = document.createElement('div');
      titleEl.className = 'font-semibold text-sm leading-snug';
      titleEl.textContent = r.title;
      popupEl.appendChild(titleEl);

      const addrEl = document.createElement('div');
      addrEl.className = 'opacity-75 text-[11px]';
      addrEl.textContent = r.formatted_address || r.address || r.road_name || '';
      popupEl.appendChild(addrEl);

      const metaEl = document.createElement('div');
      metaEl.className = 'opacity-80';
      metaEl.textContent = `${formatDamageType(r.damage_type)} · ${formatStatusLabel(r.status)}`;
      popupEl.appendChild(metaEl);

      if (onSelectReport) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'mt-2 px-2.5 py-1 rounded bg-blue-700 text-white text-xs font-medium cursor-pointer hover:bg-blue-800';
        btn.textContent = 'View Report';
        btn.addEventListener('click', () => onSelectReport(r.id));
        popupEl.appendChild(btn);
      }

      marker.bindPopup(popupEl);
      marker.addTo(group);
    }
  }, [reports, onSelectReport]);

  return (
    <div className={`relative w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 z-0`}>
      <div ref={containerRef} className="w-full h-full" />
      <div className="absolute bottom-3 left-3 z-[400] bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-md px-3 py-1.5 text-[11px] flex flex-wrap items-center gap-3 text-slate-700 dark:text-slate-300 shadow-sm">
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> Critical</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-orange-600 inline-block" /> High</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" /> Medium</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Low</span>
      </div>
    </div>
  );
}
