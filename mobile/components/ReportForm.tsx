import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { mobileApi } from '../services/api';
import { LocationPicker, type MobileLocationSelection } from './LocationPicker';

const DEFAULT_LOCATION: MobileLocationSelection = {
  latitude: 20.5937,
  longitude: 78.9629,
  formattedAddress: '',
  streetName: '',
  locality: '',
  city: '',
  taluk: '',
  district: '',
  state: '',
  pinCode: '',
  country: 'India',
  locationSource: 'GPS',
  locationAccuracyMeters: null,
  horizontalAccuracyMeters: null,
  locationTimestamp: null,
  originalGpsLatitude: null,
  originalGpsLongitude: null,
  originalGpsAccuracyMeters: null,
  originalGpsTimestamp: null,
  locationConfirmed: false,
};

export function ReportForm({ onSubmitted }: { onSubmitted: (trackingCode: string) => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [location, setLocation] = useState<MobileLocationSelection>(DEFAULT_LOCATION);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const captureFromCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Camera permission denied',
        'Please allow camera access or choose an existing photo from your library.'
      );
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.7 });
    if (!res.canceled && res.assets[0]?.base64) {
      setImageBase64(`data:image/jpeg;base64,${res.assets[0].base64}`);
    }
  };

  const pickFromLibrary = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.7 });
    if (!res.canceled && res.assets[0]?.base64) {
      setImageBase64(`data:image/jpeg;base64,${res.assets[0].base64}`);
    }
  };

  const submit = async () => {
    setErrorText(null);
    if (!location.locationConfirmed) {
      setErrorText('Please confirm the damaged road location before submitting.');
      return;
    }
    if (!imageBase64) {
      setErrorText('Please capture or upload a photograph of the road damage.');
      return;
    }
    if (!title.trim()) {
      setErrorText('Please enter a short hazard title.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await mobileApi.post('/reports', {
        title: title.trim(),
        description: description.trim() || title.trim(),
        latitude: location.latitude,
        longitude: location.longitude,
        address: location.formattedAddress,
        roadName: location.streetName || location.formattedAddress,
        formattedAddress: location.formattedAddress,
        streetName: location.streetName,
        locality: location.locality,
        city: location.city,
        taluk: location.taluk,
        district: location.district,
        state: location.state,
        pinCode: location.pinCode,
        country: location.country || 'India',
        locationSource: location.locationSource,
        locationAccuracyMeters: location.locationAccuracyMeters,
        horizontalAccuracyMeters: location.horizontalAccuracyMeters,
        locationTimestamp: location.locationTimestamp,
        originalGpsLatitude: location.originalGpsLatitude,
        originalGpsLongitude: location.originalGpsLongitude,
        originalGpsAccuracyMeters: location.originalGpsAccuracyMeters,
        originalGpsTimestamp: location.originalGpsTimestamp,
        locationConfirmed: location.locationConfirmed,
        imageData: imageBase64,
      });

      const trackingCode = res.data?.report?.tracking_code || 'SUBMITTED';
      setTitle('');
      setDescription('');
      setImageBase64(null);
      setLocation((prev) => ({ ...prev, locationConfirmed: false }));
      onSubmitted(trackingCode);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to submit report right now.';
      setErrorText(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Report Road Damage</Text>
      <Text style={styles.subheading}>
        Detect or enter the damaged road location, photograph the surface hazard, and submit for inspection.
      </Text>

      <LocationPicker value={location} onChange={setLocation} />

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>2. Road Damage Evidence</Text>
        <View style={styles.row}>
          <Pressable style={styles.actionBtn} onPress={captureFromCamera}>
            <Text style={styles.actionBtnText}>Take Photo</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={pickFromLibrary}>
            <Text style={styles.secondaryBtnText}>Choose Photo</Text>
          </Pressable>
        </View>
        {imageBase64 && <Image source={{ uri: imageBase64 }} style={styles.preview} />}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>3. Hazard Details</Text>
        <TextInput
          style={styles.input}
          placeholder="Hazard Title (e.g. Deep pothole in right lane)"
          value={title}
          onChangeText={setTitle}
        />
        <TextInput
          style={[styles.input, styles.textArea]}
          placeholder="Additional details (lane, traffic impact, depth)"
          value={description}
          onChangeText={setDescription}
          multiline
        />
      </View>

      {errorText && <Text style={styles.errorText}>{errorText}</Text>}

      <Pressable
        style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
        onPress={submit}
        disabled={submitting}
      >
        {submitting ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <Text style={styles.submitBtnText}>Submit Road Report</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 32 },
  heading: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  subheading: { fontSize: 13, color: '#475569', lineHeight: 18 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    padding: 14,
    gap: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  row: { flexDirection: 'row', gap: 10 },
  actionBtn: {
    flex: 1,
    backgroundColor: '#0f172a',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  actionBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#0f172a', fontSize: 13, fontWeight: '600' },
  preview: { width: '100%', height: 210, borderRadius: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: '#ffffff',
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  errorText: { fontSize: 13, color: '#b91c1c', fontWeight: '600' },
  submitBtn: {
    backgroundColor: '#1d4ed8',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  submitBtnDisabled: { opacity: 0.7 },
  submitBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
});
