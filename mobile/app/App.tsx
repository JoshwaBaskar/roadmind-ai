import React, { useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ReportForm } from '../components/ReportForm';
import { mobileApi, setMobileToken } from '../services/api';

export default function App() {
  const [email, setEmail] = useState('citizen@roadmind.gov');
  const [password, setPassword] = useState('RoadMind2026!');
  const [signedIn, setSignedIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lastSubmittedCode, setLastSubmittedCode] = useState<string | null>(null);

  const handleLogin = async () => {
    setAuthError(null);
    try {
      const res = await mobileApi.post('/auth/login', { email, password });
      setMobileToken(res.data.token);
      setSignedIn(true);
    } catch {
      setAuthError('Sign in failed. Verify your email, password, and API connection.');
    }
  };

  const handleSignOut = () => {
    setMobileToken(null);
    setSignedIn(false);
    setLastSubmittedCode(null);
  };

  return (
    <SafeAreaView style={styles.safe}>
      {!signedIn ? (
        <View style={styles.authBox}>
          <Text style={styles.title}>RoadMind Mobile</Text>
          <Text style={styles.subtitle}>
            Sign in with your citizen account to report road hazards with automatic GPS verification.
          </Text>
          {authError && <Text style={styles.errorText}>{authError}</Text>}
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="Email"
          />
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Password"
          />
          <Pressable style={styles.primaryBtn} onPress={handleLogin}>
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.flexOne}>
          <View style={styles.topBar}>
            <Text style={styles.brand}>RoadMind Field Reporter</Text>
            <Pressable onPress={handleSignOut}>
              <Text style={styles.signOutText}>Sign Out</Text>
            </Pressable>
          </View>
          {lastSubmittedCode && (
            <View style={styles.successBanner}>
              <Text style={styles.successText}>
                Report {lastSubmittedCode} saved and plotted on the RoadMind map.
              </Text>
            </View>
          )}
          <ReportForm onSubmitted={(code) => setLastSubmittedCode(code)} />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f8fafc' },
  flexOne: { flex: 1 },
  authBox: { padding: 24, gap: 12, justifyContent: 'center', flex: 1 },
  title: { fontSize: 26, fontWeight: '700', color: '#0f172a' },
  subtitle: { fontSize: 13, color: '#475569', marginBottom: 6, lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    padding: 12,
    backgroundColor: '#ffffff',
  },
  primaryBtn: {
    backgroundColor: '#1d4ed8',
    paddingVertical: 13,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  errorText: { color: '#b91c1c', fontSize: 13, fontWeight: '600' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  brand: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  signOutText: { fontSize: 13, fontWeight: '600', color: '#1d4ed8' },
  successBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  successText: { fontSize: 13, fontWeight: '600', color: '#065f46' },
});
