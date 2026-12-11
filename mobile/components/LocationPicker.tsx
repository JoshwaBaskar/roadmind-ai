import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { mobileApi } from '../services/api';
import { formatIndianAddress } from '../utils/indiaAddress';
import {
  assessMobileAccuracy,
  isValidCoordinatePair,
  validateMobileGpsReading,
} from '../utils/locationAccuracy';

export type MobileLocationSource = 'GPS' | 'MANUAL';

export interface MobileLocationSelection {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  streetName: string;
  locality: string;
  city: string;
  taluk: string;
  district: string;
  state: string;
  pinCode: string;
  country: string;
  locationSource: MobileLocationSource;
  locationAccuracyMeters: number | null;
  horizontalAccuracyMeters: number | null;
  locationTimestamp: string | null;
  originalGpsLatitude: number | null;
  originalGpsLongitude: number | null;
  originalGpsAccuracyMeters: number | null;
  originalGpsTimestamp: string | null;
  locationConfirmed: boolean;
}

interface SearchCandidate {
  latitude: number;
  longitude: number;
  formatted_address: string;
  street_name: string;
  locality: string;
  city: string;
  taluk?: string;
  district: string;
  state?: string;
  pin_code?: string;
  country?: string;
}

interface LocationPickerProps {
  value: MobileLocationSelection;
  onChange: (next: MobileLocationSelection) => void;
}

type GpsStatus =
  | 'idle'
  | 'detecting'
  | 'granted'
  | 'cached_fallback'
  | 'denied'
  | 'services_disabled'
  | 'timeout'
  | 'invalid_reading'
  | 'unavailable';

async function acquireHighAccuracyPosition(): Promise<Location.LocationObject> {
  try {
    return await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.BestForNavigation,
      mayShowUserSettingsDialog: true,
    });
  } catch {
    return await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Highest,
      mayShowUserSettingsDialog: true,
    });
  }
}

export function LocationPicker({ value, onChange }: LocationPickerProps) {
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Requesting foreground location permission and high-accuracy GPS fix...'
  );
  const [manualMode, setManualMode] = useState(false);
  const [geocodeWarning, setGeocodeWarning] = useState<string | null>(null);
  const [isCachedFallback, setIsCachedFallback] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchCandidate[]>([]);
  const [latInput, setLatInput] = useState(value.latitude.toFixed(6));
  const [lngInput, setLngInput] = useState(value.longitude.toFixed(6));
  const [coordError, setCoordError] = useState<string | null>(null);

  const valueRef = useRef(value);
  valueRef.current = value;

  /**
   * Reverse geocoding fills readable Indian address components only.
   * GPS coordinates are NEVER modified to match a guessed address.
   */
  const reverseLookupAddressOnly = useCallback(
    async (lat: number, lng: number) => {
      setGeocodeWarning(null);
      try {
        const res = await mobileApi.get('/location/reverse', { params: { lat, lng } });
        const loc = res.data?.location;
        if (res.data?.available && loc?.formatted_address) {
          onChange({
            ...valueRef.current,
            formattedAddress: loc.formatted_address as string,
            streetName: (loc.street_name as string) || '',
            locality: (loc.locality as string) || '',
            city: (loc.city as string) || '',
            taluk: (loc.taluk as string) || '',
            district: (loc.district as string) || '',
            state: (loc.state as string) || '',
            pinCode: (loc.pin_code as string) || '',
            country: (loc.country as string) || 'India',
          });
          return;
        }
      } catch {
        // Fallback to native Expo reverse geocoder below
      }

      try {
        const places = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (places && places.length > 0) {
          const p = places[0];
          const streetName = [p.streetNumber, p.street || p.name].filter(Boolean).join(' ').trim();
          const locality = (p.district || '').trim();
          const city = (p.city || '').trim();
          const district = (p.subregion || '').trim();
          const state = (p.region || '').trim();
          const pinCode = (p.postalCode || '').trim();
          const country = (p.country || 'India').trim();
          const formatted = formatIndianAddress({
            streetName,
            locality,
            city,
            taluk: '',
            district,
            state,
            pinCode,
            country,
          });
          if (formatted) {
            onChange({
              ...valueRef.current,
              formattedAddress: formatted,
              streetName,
              locality,
              city,
              taluk: '',
              district,
              state,
              pinCode,
              country,
            });
            return;
          }
        }
      } catch {
        // Proceed with coordinates even if reverse geocoding is unavailable
      }

      setGeocodeWarning(
        'Reverse geocoding unavailable. Your exact GPS coordinates are preserved and you may still confirm and submit this report.'
      );
    },
    [onChange]
  );

  const detectCurrentLocation = useCallback(async () => {
    setGpsStatus('detecting');
    setStatusMessage('Checking GPS sensor status and location permission...');
    setGeocodeWarning(null);
    setCoordError(null);
    setIsCachedFallback(false);

    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setGpsStatus('services_disabled');
        setStatusMessage(
          'Device GPS / Location Services are disabled. Enable GPS and tap Retry GPS, or search an Indian location manually.'
        );
        setManualMode(true);
        return;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setGpsStatus('denied');
        setStatusMessage(
          'Location permission was denied. No IP-based location is substituted. Search an Indian location or enter details manually below.'
        );
        setManualMode(true);
        return;
      }

      setStatusMessage('Acquiring high-accuracy GPS fix (BestForNavigation)...');
      const pos = await Promise.race([
        acquireHighAccuracyPosition(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('GPS_TIMEOUT')), 30000)
        ),
      ]);

      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const accuracy =
        typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy * 10) / 10
          : null;
      const tsMs = typeof pos.timestamp === 'number' ? pos.timestamp : Date.now();

      const check = validateMobileGpsReading(lat, lng, accuracy, tsMs, 60_000);
      if (!check.valid) {
        setGpsStatus('invalid_reading');
        setStatusMessage(check.reason || 'Rejected stale or invalid GPS reading. Please retry GPS.');
        setManualMode(true);
        return;
      }

      const isoTs = new Date(tsMs).toISOString();
      const assessment = assessMobileAccuracy(accuracy);

      setLatInput(lat.toFixed(6));
      setLngInput(lng.toFixed(6));
      setGpsStatus('granted');
      setManualMode(false);
      setStatusMessage(
        assessment.needsWarning
          ? `GPS fix acquired (${assessment.displayMeters}, ${assessment.statusLabel}). Move to an open area and retry GPS, or adjust manually to the damaged road.`
          : `High-accuracy GPS fix acquired (${assessment.displayMeters}, ${assessment.statusLabel}). Verify pin represents the damaged road before confirming.`
      );

      onChange({
        ...valueRef.current,
        latitude: lat,
        longitude: lng,
        locationSource: 'GPS',
        locationAccuracyMeters: accuracy,
        horizontalAccuracyMeters: accuracy,
        locationTimestamp: isoTs,
        originalGpsLatitude: lat,
        originalGpsLongitude: lng,
        originalGpsAccuracyMeters: accuracy,
        originalGpsTimestamp: isoTs,
        locationConfirmed: false,
      });

      void reverseLookupAddressOnly(lat, lng);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';

      try {
        const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 300_000 });
        if (lastKnown && isValidCoordinatePair(lastKnown.coords.latitude, lastKnown.coords.longitude)) {
          const lat = Number(lastKnown.coords.latitude.toFixed(6));
          const lng = Number(lastKnown.coords.longitude.toFixed(6));
          const accuracy =
            typeof lastKnown.coords.accuracy === 'number' && Number.isFinite(lastKnown.coords.accuracy)
              ? Math.round(lastKnown.coords.accuracy * 10) / 10
              : null;
          const isoTs = new Date(lastKnown.timestamp || Date.now()).toISOString();

          setIsCachedFallback(true);
          setGpsStatus('cached_fallback');
          setLatInput(lat.toFixed(6));
          setLngInput(lng.toFixed(6));
          setManualMode(true);
          setStatusMessage(
            `Live GPS ${msg === 'GPS_TIMEOUT' ? 'timed out' : 'failed'}. Showing Last Known Cached Position from ${new Date(
              isoTs
            ).toLocaleTimeString()} as a fallback. Tap Retry GPS outdoors or adjust manually.`
          );

          onChange({
            ...valueRef.current,
            latitude: lat,
            longitude: lng,
            locationSource: 'GPS',
            locationAccuracyMeters: accuracy,
            horizontalAccuracyMeters: accuracy,
            locationTimestamp: isoTs,
            originalGpsLatitude: lat,
            originalGpsLongitude: lng,
            originalGpsAccuracyMeters: accuracy,
            originalGpsTimestamp: isoTs,
            locationConfirmed: false,
          });
          void reverseLookupAddressOnly(lat, lng);
          return;
        }
      } catch {
        // Proceed to explicit error state below
      }

      if (msg === 'GPS_TIMEOUT') {
        setGpsStatus('timeout');
        setStatusMessage(
          'High-accuracy GPS timed out after 30s. Step into an open area and tap Retry GPS, or search an Indian location manually.'
        );
      } else {
        setGpsStatus('unavailable');
        setStatusMessage(
          'Unable to obtain a device GPS reading. Tap Retry GPS or search any Indian state, district, town, or PIN code manually.'
        );
      }
      setManualMode(true);
    }
  }, [onChange, reverseLookupAddressOnly]);

  useEffect(() => {
    void detectCurrentLocation();
    // Auto-detect once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const executeAddressSearch = useCallback(async (raw: string) => {
    const query = raw.trim();
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    setGeocodeWarning(null);

    try {
      const res = await mobileApi.get('/location/search', { params: { q: query } });
      const results = (res.data?.results || []) as SearchCandidate[];
      if (results.length > 0) {
        setSearchResults(results);
        setSearching(false);
        return;
      }
    } catch {
      // Fallback to native Expo forward geocoder
    }

    try {
      const nativeHits = await Location.geocodeAsync(`${query}, India`);
      if (nativeHits.length > 0) {
        const mapped: SearchCandidate[] = nativeHits.slice(0, 5).map((hit) => ({
          latitude: hit.latitude,
          longitude: hit.longitude,
          formatted_address: `${query}, India (${hit.latitude.toFixed(5)}, ${hit.longitude.toFixed(5)})`,
          street_name: '',
          locality: '',
          city: query,
          taluk: '',
          district: '',
          state: '',
          pin_code: '',
          country: 'India',
        }));
        setSearchResults(mapped);
      } else {
        setSearchResults([]);
        setGeocodeWarning('No matching Indian location found. Enter street details and coordinates below.');
      }
    } catch {
      setSearchResults([]);
      setGeocodeWarning('Address search unavailable right now. Enter street details and coordinates manually.');
    } finally {
      setSearching(false);
    }
  }, []);

  // Debounced India location autocomplete
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void executeAddressSearch(trimmed);
    }, 550);
    return () => clearTimeout(timer);
  }, [searchQuery, executeAddressSearch]);

  const applyCandidate = (candidate: SearchCandidate) => {
    const lat = Number(candidate.latitude.toFixed(6));
    const lng = Number(candidate.longitude.toFixed(6));
    setLatInput(lat.toFixed(6));
    setLngInput(lng.toFixed(6));
    setSearchResults([]);
    setCoordError(null);
    onChange({
      ...valueRef.current,
      latitude: lat,
      longitude: lng,
      formattedAddress: candidate.formatted_address,
      streetName: candidate.street_name || '',
      locality: candidate.locality || '',
      city: candidate.city || '',
      taluk: candidate.taluk || '',
      district: candidate.district || '',
      state: candidate.state || '',
      pinCode: candidate.pin_code || '',
      country: candidate.country || 'India',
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
    text: string
  ) => {
    const updated: MobileLocationSelection = {
      ...value,
      [field]: text,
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
      if (formatted) {
        updated.formattedAddress = formatted;
      }
    }
    onChange(updated);
  };

  const applyManualCoords = () => {
    const parsedLat = Number(latInput);
    const parsedLng = Number(lngInput);
    if (!isValidCoordinatePair(parsedLat, parsedLng)) {
      setCoordError('Latitude must be between -90 and 90, and longitude between -180 and 180.');
      return;
    }
    setCoordError(null);
    onChange({
      ...value,
      latitude: Number(parsedLat.toFixed(6)),
      longitude: Number(parsedLng.toFixed(6)),
      locationSource: 'MANUAL',
      locationAccuracyMeters: null,
      horizontalAccuracyMeters: null,
      locationTimestamp: new Date().toISOString(),
      locationConfirmed: false,
    });
  };

  const confirmLocation = () => {
    if (!isValidCoordinatePair(value.latitude, value.longitude)) {
      setCoordError('Valid latitude and longitude are required before confirming location.');
      return;
    }
    setCoordError(null);
    const fallbackAddress =
      value.formattedAddress.trim() ||
      formatIndianAddress({
        streetName: value.streetName,
        locality: value.locality,
        city: value.city,
        taluk: value.taluk,
        district: value.district,
        state: value.state,
        pinCode: value.pinCode,
        country: value.country || 'India',
      }) ||
      `${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)}`;

    onChange({
      ...value,
      formattedAddress: fallbackAddress,
      locationConfirmed: true,
    });
  };

  const reopenLocationEditor = () => {
    onChange({
      ...value,
      locationConfirmed: false,
    });
    setManualMode(true);
  };

  const accuracyAssessment =
    value.locationSource === 'GPS'
      ? assessMobileAccuracy(value.horizontalAccuracyMeters)
      : value.originalGpsAccuracyMeters !== null
      ? assessMobileAccuracy(value.originalGpsAccuracyMeters)
      : assessMobileAccuracy(null);

  const hasWarningState =
    gpsStatus === 'denied' ||
    gpsStatus === 'services_disabled' ||
    gpsStatus === 'timeout' ||
    gpsStatus === 'invalid_reading' ||
    gpsStatus === 'cached_fallback' ||
    gpsStatus === 'unavailable';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>1. Damaged Road Location (India)</Text>
        <Text style={styles.sourceText}>
          {value.locationSource === 'GPS' ? 'Device GPS' : 'Manual Entry'}
        </Text>
      </View>

      <Text style={styles.helperCopy}>
        Detects device GPS automatically or searches any Indian state, district, city, village, road, highway, or PIN code.
      </Text>

      {/* India Location Autocomplete Search */}
      <Text style={styles.subLabel}>Search Indian Location or PIN Code</Text>
      <View style={styles.searchRow}>
        <TextInput
          style={[styles.input, styles.flexInput]}
          placeholder="e.g. Karur Tamil Nadu, 639001, Pune, Kochi..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
          onSubmitEditing={() => void executeAddressSearch(searchQuery)}
        />
        <Pressable
          style={styles.searchBtn}
          onPress={() => void executeAddressSearch(searchQuery)}
          disabled={searching}
        >
          <Text style={styles.searchBtnText}>{searching ? '...' : 'Search'}</Text>
        </Pressable>
      </View>

      {searchResults.length > 0 && (
        <View style={styles.resultsList}>
          {searchResults.map((hit, idx) => (
            <Pressable
              key={`${hit.latitude}-${hit.longitude}-${idx}`}
              style={styles.resultItem}
              onPress={() => applyCandidate(hit)}
            >
              <Text style={styles.resultTitle}>{hit.formatted_address}</Text>
              <Text style={styles.resultCoords}>
                {hit.latitude.toFixed(6)}, {hit.longitude.toFixed(6)}
                {hit.state ? ` · ${hit.state}` : ''}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* GPS Status Banner */}
      <View style={[styles.statusBox, hasWarningState ? styles.statusWarn : styles.statusInfo]}>
        {gpsStatus === 'detecting' && <ActivityIndicator size="small" color="#1d4ed8" />}
        <Text style={styles.statusText}>{statusMessage}</Text>
      </View>

      {/* Accuracy > 25m Warning */}
      {value.locationSource === 'GPS' && accuracyAssessment.needsWarning && (
        <View style={[styles.statusBox, styles.statusWarn]}>
          <Text style={styles.statusText}>{accuracyAssessment.advisoryMessage}</Text>
        </View>
      )}

      {isCachedFallback && (
        <View style={[styles.statusBox, styles.statusWarn]}>
          <Text style={styles.statusText}>
            Fallback Notice: Using last known cached device position (not a live GPS fix). Retry GPS outdoors for accurate coordinates.
          </Text>
        </View>
      )}

      {geocodeWarning && (
        <View style={[styles.statusBox, styles.statusWarn]}>
          <Text style={styles.statusText}>{geocodeWarning}</Text>
        </View>
      )}

      {/* Primary Action Buttons */}
      <View style={styles.actionRow}>
        <Pressable style={styles.primaryBtn} onPress={detectCurrentLocation}>
          <Text style={styles.primaryBtnText}>
            {value.originalGpsLatitude !== null ? 'Retry GPS' : 'Detect My Location'}
          </Text>
        </Pressable>
        <Pressable
          style={styles.secondaryBtn}
          onPress={() => {
            setManualMode((prev) => !prev);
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
        >
          <Text style={styles.secondaryBtnText}>
            {manualMode ? 'Hide Manual Form' : 'Enter Location Manually'}
          </Text>
        </Pressable>
      </View>

      {/* Location Quality Readout */}
      <View style={styles.summaryBox}>
        <View style={styles.telemetryGrid}>
          <View style={styles.telemetryCell}>
            <Text style={styles.summaryLabel}>GPS Location</Text>
            <Text style={styles.telemetryVal}>
              {value.originalGpsLatitude !== null
                ? value.locationSource === 'GPS'
                  ? isCachedFallback
                    ? 'Cached Fallback'
                    : 'Detected'
                  : 'Preserved (Manual Override)'
                : 'Unavailable'}
            </Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={styles.summaryLabel}>Status</Text>
            <Text style={styles.telemetryVal}>
              {value.locationSource === 'GPS'
                ? accuracyAssessment.statusLabel
                : value.originalGpsLatitude !== null
                ? `${accuracyAssessment.statusLabel} (GPS)`
                : 'GPS unavailable'}
            </Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={styles.summaryLabel}>Latitude</Text>
            <Text style={styles.summaryCoords}>{value.latitude.toFixed(6)}</Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={styles.summaryLabel}>Longitude</Text>
            <Text style={styles.summaryCoords}>{value.longitude.toFixed(6)}</Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={styles.summaryLabel}>Accuracy</Text>
            <Text style={styles.summaryCoords}>
              {value.locationSource === 'GPS'
                ? accuracyAssessment.displayMeters
                : value.originalGpsAccuracyMeters !== null
                ? `${value.originalGpsAccuracyMeters} m (GPS)`
                : 'Unavailable'}
            </Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={styles.summaryLabel}>Source</Text>
            <Text style={styles.telemetryVal}>
              {value.locationSource === 'GPS' ? 'Device GPS' : 'Manual Entry'}
            </Text>
          </View>
        </View>

        <Text style={styles.summaryLabel}>Detected / Selected Indian Address</Text>
        <Text style={styles.summaryAddress}>
          {value.formattedAddress || 'Search an Indian place or detect GPS'}
        </Text>
        <Text style={styles.summaryCoords}>
          Acquired:{' '}
          {value.locationTimestamp ? new Date(value.locationTimestamp).toLocaleString() : 'Unavailable'}
        </Text>
        {value.originalGpsLatitude !== null &&
          value.originalGpsLongitude !== null &&
          (Math.abs(value.latitude - value.originalGpsLatitude) > 0.00001 ||
            Math.abs(value.longitude - value.originalGpsLongitude) > 0.00001) && (
            <Text style={styles.summaryCoords}>
              Preserved Device GPS: {value.originalGpsLatitude.toFixed(6)},{' '}
              {value.originalGpsLongitude.toFixed(6)}
            </Text>
          )}
      </View>

      {/* Manual India Administrative Entry */}
      {manualMode && (
        <View style={styles.manualBox}>
          <Text style={styles.subLabel}>Road or Street Name</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Kovai Main Road"
            value={value.streetName}
            onChangeText={(t) => updateManualField('streetName', t)}
          />

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.subLabel}>Village / Locality</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Vengamedu"
                value={value.locality}
                onChangeText={(t) => updateManualField('locality', t)}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.subLabel}>City / Town</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Karur"
                value={value.city}
                onChangeText={(t) => updateManualField('city', t)}
              />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.subLabel}>Taluk / Subdistrict</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Karur Taluk"
                value={value.taluk}
                onChangeText={(t) => updateManualField('taluk', t)}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.subLabel}>District</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Karur"
                value={value.district}
                onChangeText={(t) => updateManualField('district', t)}
              />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.subLabel}>State / Union Territory</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Tamil Nadu"
                value={value.state}
                onChangeText={(t) => updateManualField('state', t)}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.subLabel}>PIN Code</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                maxLength={6}
                placeholder="e.g. 639001"
                value={value.pinCode}
                onChangeText={(t) => updateManualField('pinCode', t)}
              />
            </View>
          </View>

          <Text style={styles.subLabel}>Country</Text>
          <TextInput
            style={styles.input}
            placeholder="India"
            value={value.country}
            onChangeText={(t) => updateManualField('country', t)}
          />

          <Text style={styles.subLabel}>Formatted Address</Text>
          <TextInput
            style={styles.input}
            placeholder="Road Name, Locality, City, District, State, PIN Code, India"
            value={value.formattedAddress}
            onChangeText={(t) => updateManualField('formattedAddress', t)}
          />

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.subLabel}>Damaged Road Latitude</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={latInput}
                onChangeText={setLatInput}
                onBlur={applyManualCoords}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.subLabel}>Damaged Road Longitude</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={lngInput}
                onChangeText={setLngInput}
                onBlur={applyManualCoords}
              />
            </View>
          </View>

          <Pressable style={styles.applyCoordsBtn} onPress={applyManualCoords}>
            <Text style={styles.secondaryBtnText}>Apply Manual Coordinates</Text>
          </Pressable>
        </View>
      )}

      {coordError && <Text style={styles.errorText}>{coordError}</Text>}

      {/* Confirm / Change Location Controls */}
      <View style={styles.confirmRow}>
        {!value.locationConfirmed ? (
          <Pressable style={styles.confirmBtn} onPress={confirmLocation}>
            <Text style={styles.confirmBtnText}>Confirm Damaged Road Location</Text>
          </Pressable>
        ) : (
          <View style={styles.confirmedBar}>
            <Text style={styles.confirmedText}>Location Confirmed</Text>
            <Pressable style={styles.changeBtn} onPress={reopenLocationEditor}>
              <Text style={styles.secondaryBtnText}>Change Location</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  sourceText: { fontSize: 12, fontWeight: '600', color: '#1d4ed8' },
  helperCopy: { fontSize: 12, color: '#475569', lineHeight: 16 },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusInfo: { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' },
  statusWarn: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
  statusText: { flex: 1, fontSize: 12, color: '#1e293b', lineHeight: 17 },
  actionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  primaryBtn: {
    flex: 1,
    minWidth: 150,
    backgroundColor: '#1d4ed8',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  secondaryBtn: {
    flex: 1,
    minWidth: 140,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#0f172a', fontSize: 13, fontWeight: '600' },
  manualBox: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    gap: 8,
  },
  subLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
  searchRow: { flexDirection: 'row', gap: 8 },
  flexInput: { flex: 1 },
  searchBtn: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 8,
  },
  searchBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  resultsList: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    overflow: 'hidden',
  },
  resultItem: {
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
  },
  resultTitle: { fontSize: 13, fontWeight: '500', color: '#0f172a' },
  resultCoords: { fontSize: 11, color: '#64748b', marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    backgroundColor: '#ffffff',
  },
  twoCol: { flexDirection: 'row', gap: 8 },
  col: { flex: 1, gap: 4 },
  applyCoordsBtn: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  errorText: { fontSize: 12, color: '#b91c1c', fontWeight: '600' },
  summaryBox: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    padding: 10,
    gap: 6,
  },
  telemetryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  telemetryCell: {
    width: '47%',
    gap: 2,
  },
  telemetryVal: { fontSize: 12, fontWeight: '700', color: '#0f172a' },
  summaryLabel: { fontSize: 11, fontWeight: '600', color: '#64748b' },
  summaryAddress: { fontSize: 13, fontWeight: '600', color: '#0f172a' },
  summaryCoords: { fontSize: 12, color: '#334155', fontVariant: ['tabular-nums'] },
  confirmRow: { marginTop: 2 },
  confirmBtn: {
    backgroundColor: '#047857',
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  confirmedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  confirmedText: { fontSize: 13, fontWeight: '700', color: '#047857' },
  changeBtn: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
});
