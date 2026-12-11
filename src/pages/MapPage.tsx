import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Crosshair, Globe, Loader2, Search } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { RoadMap } from '../components/RoadMap';
import { formatDamageType, SeverityLabel, StatusLabel } from '../components/StatusText';
import { api } from '../services/api';
import type { GeocodedCandidate, RoadReport } from '../types';
import {
  INDIA_DEFAULT_CENTER,
  INDIA_DEFAULT_ZOOM,
  INDIA_STATES_AND_UTS,
} from '../utils/indiaAddress';
import { assessHorizontalAccuracy } from '../utils/locationAccuracy';

export function MapPage() {
  const navigate = useNavigate();
  const [reports, setReports] = useState<RoadReport[]>([]);
  const [stateFilter, setStateFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [damageType, setDamageType] = useState('ALL');
  const [severity, setSeverity] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');

  // India location search autocomplete + GPS zoom
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<GeocodedCandidate[]>([]);
  const [searchingPlace, setSearchingPlace] = useState(false);

  const [nearbyOnly, setNearbyOnly] = useState(false);
  const [radiusMeters, setRadiusMeters] = useState(5000);
  const [center, setCenter] = useState<[number, number]>(INDIA_DEFAULT_CENTER);
  const [zoom, setZoom] = useState<number>(INDIA_DEFAULT_ZOOM);

  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      const params = new URLSearchParams();
      if (stateFilter !== 'ALL') params.set('state', stateFilter);
      if (districtFilter.trim()) params.set('district', districtFilter.trim());
      if (cityFilter.trim()) params.set('city', cityFilter.trim());
      if (damageType !== 'ALL') params.set('damageType', damageType);
      if (severity !== 'ALL') params.set('severity', severity);
      if (status !== 'ALL') params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
      if (nearbyOnly) {
        params.set('nearLat', String(center[0]));
        params.set('nearLng', String(center[1]));
        params.set('radiusMeters', String(radiusMeters));
      }
      const res = await api.get<{ reports: RoadReport[] }>(`/reports?${params.toString()}`);
      setReports(res.data.reports);
    };
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [stateFilter, districtFilter, cityFilter, damageType, severity, status, search, nearbyOnly, radiusMeters, center]);

  // Debounced India place search for map panning/zooming
  useEffect(() => {
    const q = placeQuery.trim();
    if (q.length < 3) {
      setPlaceResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingPlace(true);
      try {
        const res = await api.get<{ available: boolean; results: GeocodedCandidate[] }>(
          `/location/search?q=${encodeURIComponent(q)}`
        );
        if (res.data.available) {
          setPlaceResults(res.data.results);
        }
      } catch {
        setPlaceResults([]);
      } finally {
        setSearchingPlace(false);
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [placeQuery]);

  const handleSelectPlace = (place: GeocodedCandidate) => {
    setCenter([place.latitude, place.longitude]);
    const pt = (place.place_type || '').toLowerCase();
    setZoom(pt === 'state' ? 7 : pt === 'district' || pt === 'county' ? 10 : pt === 'city' || pt === 'town' ? 13 : 15);
    setPlaceResults([]);
    setPlaceQuery(place.formatted_address);
  };

  const resetIndiaView = () => {
    setCenter(INDIA_DEFAULT_CENTER);
    setZoom(INDIA_DEFAULT_ZOOM);
    setNearbyOnly(false);
    setGpsStatus(null);
  };

  const detectMyLocation = () => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsStatus('Device GPS requires HTTPS. Showing full India map.');
      return;
    }
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation is not supported in this browser. Showing full India map.');
      return;
    }
    setGpsLoading(true);
    setGpsStatus('Acquiring high-accuracy GPS fix...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const acc =
          typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy * 10) / 10
            : null;
        const assessment = assessHorizontalAccuracy(acc);
        setCenter([pos.coords.latitude, pos.coords.longitude]);
        setZoom(15);
        setNearbyOnly(true);
        setGpsStatus(
          `Centered on device GPS (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}) · Accuracy: ${assessment.displayMeters} (${assessment.statusLabel})`
        );
      },
      () => {
        setGpsLoading(false);
        setGpsStatus('GPS permission denied or unavailable. Retaining full India map.');
      },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
    );
  };

  return (
    <DashboardLayout
      title="India Road Damage Map"
      actionButton={
        <Link
          to="/report"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <span>Report Road Damage</span>
        </Link>
      }
    >
      <div className="space-y-4">
        {/* India Place Jump Search + GPS Controls */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3 justify-between">
            <div className="relative flex-1 min-w-[260px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                placeholder="Search any Indian state, district, city, town, village, road, or PIN code..."
                className="w-full pl-8 pr-20 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              {searchingPlace && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                  Searching...
                </span>
              )}
              {placeResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-[500] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-lg divide-y divide-slate-200 dark:divide-slate-800 max-h-60 overflow-y-auto">
                  {placeResults.map((hit, idx) => (
                    <button
                      key={`${hit.latitude}-${hit.longitude}-${idx}`}
                      type="button"
                      onClick={() => handleSelectPlace(hit)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                    >
                      <p className="font-medium text-slate-900 dark:text-slate-100">{hit.formatted_address}</p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {hit.latitude.toFixed(4)}, {hit.longitude.toFixed(4)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={detectMyLocation}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {gpsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
                <span>Detect My Location</span>
              </button>

              <button
                type="button"
                onClick={resetIndiaView}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Full India View</span>
              </button>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={nearbyOnly}
                  onChange={(e) => setNearbyOnly(e.target.checked)}
                  className="accent-blue-700"
                />
                <span>Nearby filter</span>
              </label>

              {nearbyOnly && (
                <select
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(Number(e.target.value))}
                  className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                >
                  <option value={1000}>1 km</option>
                  <option value={5000}>5 km</option>
                  <option value={25000}>25 km</option>
                </select>
              )}
            </div>
          </div>

          {gpsStatus && (
            <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">{gpsStatus}</p>
          )}

          {/* Administrative & Damage Filters */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5">
            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              aria-label="Filter by Indian State or Union Territory"
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="ALL">All States & UTs</option>
              {INDIA_STATES_AND_UTS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              placeholder="District..."
              className="w-36 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />

            <input
              type="text"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              placeholder="City / Town..."
              className="w-36 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />

            <select
              value={damageType}
              onChange={(e) => setDamageType(e.target.value)}
              aria-label="Filter by damage category"
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="ALL">All Damage Categories</option>
              <option value="POTHOLE">Pothole</option>
              <option value="ALLIGATOR_CRACK">Alligator Crack</option>
              <option value="LONGITUDINAL_CRACK">Longitudinal Crack</option>
              <option value="TRANSVERSE_CRACK">Transverse Crack</option>
              <option value="EDGE_BREAK">Edge Break</option>
              <option value="SURFACE_EROSION">Surface Erosion</option>
            </select>

            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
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
              value={status}
              onChange={(e) => setStatus(e.target.value)}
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
            </select>

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter road, PIN, code..."
              className="w-44 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8">
            <RoadMap
              reports={reports}
              center={center}
              zoom={zoom}
              heightClass="h-[560px]"
              onSelectReport={(id) => navigate(`/reports/${id}`)}
            />
          </div>

          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col max-h-[560px]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold">Filtered Locations Across India</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">{reports.length} matches</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              {reports.length === 0 ? (
                <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                  No damage reports found within the current filter criteria.
                </div>
              ) : (
                reports.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => navigate(`/reports/${r.id}`)}
                    className="w-full text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-blue-700 dark:text-blue-400 font-semibold">
                        {r.tracking_code}
                      </span>
                      <SeverityLabel severity={r.severity} />
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 line-clamp-1">{r.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {r.formatted_address || r.address || r.road_name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDamageType(r.damage_type)} · <StatusLabel status={r.status} />
                      {r.location_source ? ` · ${r.location_source}` : ''}
                      {r.distanceMeters !== undefined ? ` · ${r.distanceMeters}m away` : ''}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
