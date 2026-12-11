import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Edit3,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api } from '../services/api';
import type { GeocodedCandidate, LocationSelection, RoadReport } from '../types';
import {
  formatIndianAddress,
  INDIA_DEFAULT_CENTER,
  INDIA_DEFAULT_ZOOM,
  INDIA_STATES_AND_UTS,
} from '../utils/indiaAddress';
import {
  assessHorizontalAccuracy,
  isValidCoordinatePair,
  validateGpsReading,
} from '../utils/locationAccuracy';
import { RoadMap } from './RoadMap';

type GpsState =
  | 'detecting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported'
  | 'insecure_context'
  | 'invalid_reading'
  | 'manual_selected';

interface LocationSelectorProps {
  value: LocationSelection;
  onChange: (next: LocationSelection) => void;
  existingReports?: RoadReport[];
}

function zoomForPlaceType(placeType?: string): number {
  const t = (placeType || '').toLowerCase();
  if (t === 'country') return INDIA_DEFAULT_ZOOM;
  if (t === 'state') return 7;
  if (t === 'county' || t === 'district' || t === 'state_district') return 10;
  if (t === 'city' || t === 'town') return 13;
  if (t === 'village' || t === 'suburb' || t === 'postcode') return 14;
  return 16;
}

export function LocationSelector({ value, onChange, existingReports = [] }: LocationSelectorProps) {
  const [gpsState, setGpsState] = useState<GpsState>('detecting');
  const [statusMessage, setStatusMessage] = useState<string>('Requesting high-accuracy device GPS...');
  const [reverseWarning, setReverseWarning] = useState<string | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [mapZoom, setMapZoom] = useState<number>(INDIA_DEFAULT_ZOOM);
  const [hasPickedOrDetected, setHasPickedOrDetected] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeocodedCandidate[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const valueRef = useRef(value);
  valueRef.current = value;

  /**
   * Reverse-geocodes coordinates strictly to populate Indian address components.
   * Coordinates themselves are NEVER modified to match a guessed address.
   */
  const reverseGeocodeAddressOnly = useCallback(
    async (lat: number, lng: number) => {
      setReverseWarning(null);
      try {
        const res = await api.get<{
          available: boolean;
          error?: string;
          location: {
            formatted_address: string;
            street_name: string;
            locality: string;
            city: string;
            taluk?: string;
            district: string;
            state?: string;
            pin_code?: string;
            country?: string;
          } | null;
        }>(`/location/reverse?lat=${lat}&lng=${lng}`);

        if (res.data.available && res.data.location) {
          const loc = res.data.location;
          onChange({
            ...valueRef.current,
            formattedAddress: loc.formatted_address,
            streetName: loc.street_name,
            locality: loc.locality,
            city: loc.city,
            taluk: loc.taluk || '',
            district: loc.district,
            state: loc.state || '',
            pinCode: loc.pin_code || '',
            country: loc.country || 'India',
          });
        } else {
          setReverseWarning(
            res.data.error ||
              'Reverse geocoding unavailable. Your exact GPS coordinates are preserved and you may still submit this report.'
          );
        }
      } catch {
        setReverseWarning(
          'Reverse geocoding unavailable. Your exact coordinates are preserved and you may proceed with submission.'
        );
      }
    },
    [onChange]
  );

  const detectCurrentLocation = useCallback(() => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsState('insecure_context');
      setStatusMessage(
        'Browser geolocation requires an HTTPS secure context. Retaining full India map — search an Indian location or place the marker manually.'
      );
      setManualMode(true);
      setMapZoom(INDIA_DEFAULT_ZOOM);
      onChange({
        ...valueRef.current,
        locationSource: 'MANUAL',
        locationAccuracyMeters: null,
        horizontalAccuracyMeters: null,
        locationConfirmed: false,
      });
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState('unsupported');
      setStatusMessage(
        'This browser does not support device geolocation. Search any Indian state, district, town, village, or PIN code below.'
      );
      setManualMode(true);
      setMapZoom(INDIA_DEFAULT_ZOOM);
      onChange({
        ...valueRef.current,
        locationSource: 'MANUAL',
        locationAccuracyMeters: null,
        horizontalAccuracyMeters: null,
        locationConfirmed: false,
      });
      return;
    }

    setGpsState('detecting');
    setStatusMessage('Waiting for high-accuracy GPS fix (up to 30s)...');
    setReverseWarning(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const rawAccuracy =
          typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy * 10) / 10
            : null;
        const readingTimestampMs = typeof pos.timestamp === 'number' ? pos.timestamp : Date.now();

        const check = validateGpsReading(lat, lng, rawAccuracy, readingTimestampMs, 120_000);
        if (!check.valid) {
          setGpsState('invalid_reading');
          setStatusMessage(check.reason || 'Rejected invalid or stale GPS reading. Please retry GPS.');
          setManualMode(true);
          return;
        }

        const isoTs = new Date(readingTimestampMs).toISOString();
        const assessment = assessHorizontalAccuracy(rawAccuracy);

        setGpsState('granted');
        setManualMode(false);
        setHasPickedOrDetected(true);
        setMapZoom(16);
        setStatusMessage(
          assessment.needsWarning
            ? `Device GPS fix acquired (${assessment.displayMeters}, ${assessment.statusLabel}). Consider retrying in an open area or adjust the pin to the exact damaged road.`
            : `Device GPS fix acquired (${assessment.displayMeters}, ${assessment.statusLabel}). Verify pin marks the damaged road before confirming.`
        );

        onChange({
          ...valueRef.current,
          latitude: lat,
          longitude: lng,
          locationSource: 'GPS',
          locationAccuracyMeters: rawAccuracy,
          horizontalAccuracyMeters: rawAccuracy,
          locationTimestamp: isoTs,
          originalGpsLatitude: lat,
          originalGpsLongitude: lng,
          originalGpsAccuracyMeters: rawAccuracy,
          originalGpsTimestamp: isoTs,
          locationConfirmed: false,
        });

        reverseGeocodeAddressOnly(lat, lng);
      },
      (err) => {
        setManualMode(true);
        if (!hasPickedOrDetected) {
          setMapZoom(INDIA_DEFAULT_ZOOM);
        }
        if (err.code === err.PERMISSION_DENIED) {
          setGpsState('denied');
          setStatusMessage(
            'Location permission denied. No IP-based location is substituted. Retaining India map — search a location or place the marker manually.'
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsState('timeout');
          setStatusMessage(
            'High-accuracy GPS timed out after 30 seconds. Retry GPS outdoors or search any Indian location manually below.'
          );
        } else {
          setGpsState('unavailable');
          setStatusMessage(
            'Device GPS is disabled or unavailable. Search a state, district, town, or PIN code, or click the India map directly.'
          );
        }
        onChange({
          ...valueRef.current,
          locationSource: 'MANUAL',
          locationAccuracyMeters: null,
          horizontalAccuracyMeters: null,
          locationConfirmed: false,
        });
      },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
    );
  }, [hasPickedOrDetected, onChange, reverseGeocodeAddressOnly]);

  // Automatic high-accuracy GPS detection on mount
  useEffect(() => {
    detectCurrentLocation();
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const executeSearch = useCallback(async (queryRaw: string) => {
    const q = queryRaw.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const res = await api.get<{
        available: boolean;
        results: GeocodedCandidate[];
        error?: string;
      }>(`/location/search?q=${encodeURIComponent(q)}`);
      if (!res.data.available) {
        setSearchError(res.data.error || 'India location search unavailable.');
        setSearchResults([]);
      } else if (res.data.results.length === 0) {
        setSearchError('No matching Indian locations found. Try adding state or district, or click the map.');
        setSearchResults([]);
      } else {
        setSearchResults(res.data.results);
      }
    } catch {
      setSearchError('Location search unavailable. Click directly on the map or enter coordinates manually.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  // Debounced autocomplete for >= 3 characters respecting Nominatim usage limits
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void executeSearch(trimmed);
    }, 550);
    return () => clearTimeout(timer);
  }, [searchQuery, executeSearch]);

  const handleMapPick = useCallback(
    (lat: number, lng: number) => {
      if (!isValidCoordinatePair(lat, lng)) return;
      setGpsState('manual_selected');
      setHasPickedOrDetected(true);
      setMapZoom((z) => (z < 14 ? 15 : z));
      setStatusMessage(
        valueRef.current.originalGpsLatitude !== null
          ? 'Damaged road pin moved manually. Your original device GPS reading remains preserved.'
          : 'Damaged road pin placed manually on the map.'
      );
      onChange({
        ...valueRef.current,
        latitude: lat,
        longitude: lng,
        locationSource: 'MANUAL',
        locationAccuracyMeters: null,
        horizontalAccuracyMeters: null,
        locationTimestamp: new Date().toISOString(),
        locationConfirmed: false,
      });
      reverseGeocodeAddressOnly(lat, lng);
    },
    [onChange, reverseGeocodeAddressOnly]
  );

  const selectCandidate = (item: GeocodedCandidate) => {
    setGpsState('manual_selected');
    setHasPickedOrDetected(true);
    setMapZoom(zoomForPlaceType(item.place_type));
    setStatusMessage('India location selected. Drag the map pin to the exact road damage spot, then confirm.');
    setSearchResults([]);
    setReverseWarning(null);
    onChange({
      ...valueRef.current,
      latitude: Number(item.latitude.toFixed(6)),
      longitude: Number(item.longitude.toFixed(6)),
      formattedAddress: item.formatted_address,
      streetName: item.street_name,
      locality: item.locality,
      city: item.city,
      taluk: item.taluk || '',
      district: item.district,
      state: item.state || '',
      pinCode: item.pin_code || '',
      country: item.country || 'India',
      locationSource: 'MANUAL',
      locationAccuracyMeters: null,
      horizontalAccuracyMeters: null,
      locationTimestamp: new Date().toISOString(),
      locationConfirmed: false,
    });
  };

  const updateManualField = (
    field:
      | 'streetName'
      | 'locality'
      | 'city'
      | 'taluk'
      | 'district'
      | 'state'
      | 'pinCode'
      | 'country'
      | 'formattedAddress',
    val: string
  ) => {
    const updated: LocationSelection = {
      ...value,
      [field]: val,
      locationSource: 'MANUAL',
      locationAccuracyMeters: null,
      horizontalAccuracyMeters: null,
      locationConfirmed: false,
    };
    if (field !== 'formattedAddress') {
      const formatted = formatIndianAddress({
        streetName: updated.streetName,
        locality: updated.locality,
        city: updated.city,
        taluk: updated.taluk,
        district: updated.district,
        state: updated.state,
        pinCode: updated.pinCode,
        country: updated.country || 'India',
      });
      if (formatted) updated.formattedAddress = formatted;
    }
    onChange(updated);
  };

  const handleConfirm = () => {
    if (!isValidCoordinatePair(value.latitude, value.longitude)) {
      setStatusMessage('Valid latitude (-90..90) and longitude (-180..180) are required before confirmation.');
      return;
    }
    onChange({
      ...value,
      locationConfirmed: true,
    });
  };

  const handleChangeLocation = () => {
    onChange({
      ...value,
      locationConfirmed: false,
    });
    setManualMode(true);
  };

  const activeAccuracy = value.locationSource === 'GPS' ? value.horizontalAccuracyMeters : null;
  const accuracyAssessment =
    value.locationSource === 'GPS'
      ? assessHorizontalAccuracy(activeAccuracy)
      : value.originalGpsAccuracyMeters !== null
      ? assessHorizontalAccuracy(value.originalGpsAccuracyMeters)
      : assessHorizontalAccuracy(null);

  const isErrorState =
    gpsState === 'denied' ||
    gpsState === 'unavailable' ||
    gpsState === 'timeout' ||
    gpsState === 'unsupported' ||
    gpsState === 'insecure_context' ||
    gpsState === 'invalid_reading';

  const gpsStatusText =
    value.originalGpsLatitude !== null && value.originalGpsLongitude !== null
      ? value.locationSource === 'GPS'
        ? 'Detected'
        : 'Detected (Adjusted Manually)'
      : 'Unavailable';

  const hasAdjustedAwayFromGps =
    value.originalGpsLatitude !== null &&
    value.originalGpsLongitude !== null &&
    (Math.abs(value.latitude - value.originalGpsLatitude) > 0.00001 ||
      Math.abs(value.longitude - value.originalGpsLongitude) > 0.00001);

  const accuracyStatusColor =
    accuracyAssessment.tier === 'high'
      ? 'text-emerald-700 dark:text-emerald-400'
      : accuracyAssessment.tier === 'good'
      ? 'text-blue-700 dark:text-blue-400'
      : accuracyAssessment.tier === 'moderate' || accuracyAssessment.tier === 'low'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-slate-600 dark:text-slate-400';

  const mapCenter: [number, number] = hasPickedOrDetected
    ? [value.latitude, value.longitude]
    : INDIA_DEFAULT_CENTER;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold">1. Road Damage Location (India)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Detects your device GPS automatically, or search any Indian state, district, city, village, road, or PIN code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={detectCurrentLocation}
            disabled={gpsState === 'detecting'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {gpsState === 'detecting' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : value.originalGpsLatitude !== null ? (
              <RefreshCw className="w-3.5 h-3.5" />
            ) : (
              <Crosshair className="w-3.5 h-3.5" />
            )}
            <span>{value.originalGpsLatitude !== null ? 'Retry GPS' : 'Detect My Location'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setManualMode((m) => !m);
              if (!manualMode) {
                onChange({
                  ...value,
                  locationSource: 'MANUAL',
                  locationAccuracyMeters: null,
                  horizontalAccuracyMeters: null,
                  locationConfirmed: false,
                });
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              manualMode
                ? 'border-blue-700 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Enter Location Manually</span>
          </button>
        </div>
      </div>

      {/* India Location Search with Autocomplete */}
      <div className="space-y-2">
        <label htmlFor="address-search-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
          Search Indian State, District, City, Village, Road, Highway, or PIN Code
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="address-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void executeSearch(searchQuery);
                }
              }}
              placeholder="e.g. Karur Tamil Nadu, NH-44, 639001, Kochi, Pune..."
              className="w-full pl-8 pr-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={searching}
            onClick={() => void executeSearch(searchQuery)}
            className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {searching ? 'Searching...' : 'Search'}
          </button>
        </div>
        {searchError && <p className="text-xs text-amber-700 dark:text-amber-400">{searchError}</p>}
        {searchResults.length > 0 && (
          <div className="rounded-md border border-slate-200 dark:border-slate-700 divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-950 max-h-56 overflow-y-auto">
            {searchResults.map((item, idx) => (
              <button
                key={`${item.latitude}-${item.longitude}-${idx}`}
                type="button"
                onClick={() => selectCandidate(item)}
                className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
              >
                <p className="font-medium text-slate-900 dark:text-slate-100">{item.formatted_address}</p>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
                  {item.state ? ` · ${item.state}` : ''}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Permission & GPS Status Notice */}
      <div
        className={`p-3 rounded-md border text-xs flex items-start gap-2.5 ${
          isErrorState
            ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
            : value.locationConfirmed
            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
        }`}
      >
        {isErrorState ? (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        ) : value.locationConfirmed ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-blue-700 dark:text-blue-400" />
        )}
        <div className="space-y-1">
          <p className="font-medium">
            {value.locationConfirmed ? 'Damaged Road Location Confirmed for Submission' : statusMessage}
          </p>
          {reverseWarning && <p className="text-amber-700 dark:text-amber-300">{reverseWarning}</p>}
        </div>
      </div>

      {/* Low / Moderate Accuracy Advisory (> 25m) */}
      {value.locationSource === 'GPS' && accuracyAssessment.needsWarning && (
        <div className="p-3 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2 flex-1 min-w-[220px]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>{accuracyAssessment.advisoryMessage}</p>
          </div>
          <button
            type="button"
            onClick={detectCurrentLocation}
            className="px-3 py-1.5 rounded-md border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-amber-100/60 dark:hover:bg-amber-950 cursor-pointer whitespace-nowrap"
          >
            Retry GPS
          </button>
        </div>
      )}

      {/* Interactive India Leaflet Map */}
      <div className="space-y-1.5">
        <RoadMap
          reports={existingReports}
          center={mapCenter}
          zoom={mapZoom}
          heightClass="h-[280px]"
          interactivePicker={!value.locationConfirmed}
          draggableMarker={!value.locationConfirmed}
          pickedLocation={hasPickedOrDetected ? { lat: value.latitude, lng: value.longitude } : null}
          gpsPosition={
            value.originalGpsLatitude !== null && value.originalGpsLongitude !== null
              ? {
                  lat: value.originalGpsLatitude,
                  lng: value.originalGpsLongitude,
                  accuracyMeters: value.originalGpsAccuracyMeters,
                }
              : null
          }
          onPickLocation={handleMapPick}
        />
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {value.locationConfirmed
            ? 'Damaged road marker locked. Click "Change Location" below to reposition.'
            : 'Click anywhere on the India map or drag the blue pin to mark the exact damaged road location.'}
        </p>
      </div>

      {/* Location Quality Readout */}
      <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">GPS Location</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">{gpsStatusText}</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Latitude</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {hasPickedOrDetected ? value.latitude.toFixed(6) : 'Select on map'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Longitude</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {hasPickedOrDetected ? value.longitude.toFixed(6) : 'Select on map'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Accuracy</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {value.locationSource === 'GPS'
                ? accuracyAssessment.displayMeters
                : value.originalGpsAccuracyMeters !== null
                ? `${value.originalGpsAccuracyMeters} m (Original GPS)`
                : 'Unavailable'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Source</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {value.locationSource === 'GPS' ? 'Device GPS' : 'Manual Entry'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Status</span>
            <span className={`font-semibold ${accuracyStatusColor}`}>
              {value.locationSource === 'GPS'
                ? accuracyAssessment.statusLabel
                : value.originalGpsLatitude !== null
                ? `${accuracyAssessment.statusLabel} (GPS)`
                : 'GPS unavailable'}
            </span>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 break-words">
              {value.formattedAddress || 'Search an Indian location, click the map, or detect GPS'}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Acquired:{' '}
              {value.locationTimestamp ? new Date(value.locationTimestamp).toLocaleString() : 'Unavailable'}
              {hasAdjustedAwayFromGps && value.originalGpsLatitude !== null && value.originalGpsLongitude !== null
                ? ` · Original GPS: ${value.originalGpsLatitude.toFixed(5)}, ${value.originalGpsLongitude.toFixed(5)}`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!value.locationConfirmed ? (
              <button
                type="button"
                onClick={handleConfirm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Confirm Location</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleChangeLocation}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Change Location</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Structured Indian Manual Location Entry */}
      {manualMode && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <datalist id="india-states-list">
            {INDIA_STATES_AND_UTS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Road or Street Name
              </label>
              <input
                type="text"
                value={value.streetName}
                onChange={(e) => updateManualField('streetName', e.target.value)}
                placeholder="e.g. Kovai Main Road"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Village or Locality
              </label>
              <input
                type="text"
                value={value.locality}
                onChange={(e) => updateManualField('locality', e.target.value)}
                placeholder="e.g. Vengamedu"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                City or Town
              </label>
              <input
                type="text"
                value={value.city}
                onChange={(e) => updateManualField('city', e.target.value)}
                placeholder="e.g. Karur"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Taluk or Subdistrict (if available)
              </label>
              <input
                type="text"
                value={value.taluk}
                onChange={(e) => updateManualField('taluk', e.target.value)}
                placeholder="e.g. Karur Taluk"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                District
              </label>
              <input
                type="text"
                value={value.district}
                onChange={(e) => updateManualField('district', e.target.value)}
                placeholder="e.g. Karur"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                State / Union Territory
              </label>
              <input
                type="text"
                list="india-states-list"
                value={value.state}
                onChange={(e) => updateManualField('state', e.target.value)}
                placeholder="Select or type Indian State / UT"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                PIN Code
              </label>
              <input
                type="text"
                maxLength={6}
                value={value.pinCode}
                onChange={(e) => updateManualField('pinCode', e.target.value)}
                placeholder="e.g. 639001"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Country
              </label>
              <input
                type="text"
                value={value.country}
                onChange={(e) => updateManualField('country', e.target.value)}
                placeholder="India"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Formatted Address
            </label>
            <input
              type="text"
              value={value.formattedAddress}
              onChange={(e) => updateManualField('formattedAddress', e.target.value)}
              placeholder="Road Name, Locality, City, District, State, PIN Code, India"
              className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Latitude
              </label>
              <input
                type="number"
                step="0.000001"
                min={-90}
                max={90}
                value={value.latitude}
                onChange={(e) => {
                  setHasPickedOrDetected(true);
                  onChange({
                    ...value,
                    latitude: Number(e.target.value),
                    locationSource: 'MANUAL',
                    locationAccuracyMeters: null,
                    horizontalAccuracyMeters: null,
                    locationTimestamp: new Date().toISOString(),
                    locationConfirmed: false,
                  });
                }}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Longitude
              </label>
              <input
                type="number"
                step="0.000001"
                min={-180}
                max={180}
                value={value.longitude}
                onChange={(e) => {
                  setHasPickedOrDetected(true);
                  onChange({
                    ...value,
                    longitude: Number(e.target.value),
                    locationSource: 'MANUAL',
                    locationAccuracyMeters: null,
                    horizontalAccuracyMeters: null,
                    locationTimestamp: new Date().toISOString(),
                    locationConfirmed: false,
                  });
                }}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
