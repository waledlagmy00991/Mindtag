import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { Shield, ArrowLeft, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react-native';
import { Camera, CameraView } from 'expo-camera';
import * as Location from 'expo-location';
import { attendanceApi } from '../api/attendanceApi';
import { usePreferences } from '../context/PreferencesContext';

type ScanQRScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'ScanQR'>;

interface Props {
  navigation: ScanQRScreenNavigationProp;
}

const PERMANENT_LOCK_ERRORS = new Set(['ALREADY_CHECKED_IN', 'NOT_ENROLLED', 'SESSION_NOT_ACTIVE', 'ATTENDANCE_WINDOW_CLOSED']);

export default function ScanQRScreen({ navigation }: Props) {
  const { colors, fonts, t, isRtl } = usePreferences();

  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [scanned, setScanned] = useState(false);
  const [loading, setLoading] = useState(false);
  const [successRecord, setSuccessRecord] = useState<any | null>(null);
  const [errorState, setErrorState] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [sessionInfo, setSessionInfo] = useState<{ professor: string; course: string; room: string } | null>(null);
  const scanningRef = useRef(false);
  const latestLocationRef = useRef<Location.LocationObject | null>(null);

  useEffect(() => {
    let locationSub: Location.LocationSubscription | null = null;
    let active = true;

    const initScannerAndGps = async () => {
      const { status: cameraStatus } = await Camera.requestCameraPermissionsAsync();
      const { status: locationStatus } = await Location.requestForegroundPermissionsAsync();
      const granted = cameraStatus === 'granted' && locationStatus === 'granted';
      if (!active) return;
      setHasPermission(granted);

      if (granted) {
        try {
          const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 30_000 });
          if (active && lastKnown) latestLocationRef.current = lastKnown;
        } catch {
          // Fallback to live watch/current position below
        }

        try {
          locationSub = await Location.watchPositionAsync(
            { accuracy: Location.Accuracy.High, timeInterval: 2500, distanceInterval: 3 },
            (pos) => {
              if (active) latestLocationRef.current = pos;
            }
          );
        } catch {
          // Will fall back to getCurrentPositionAsync on scan
        }
      }
    };

    initScannerAndGps();

    return () => {
      active = false;
      locationSub?.remove();
    };
  }, []);

  const handleBarCodeScanned = async ({ data }: { type: string; data: string }) => {
    if (scanningRef.current || scanned || loading || successRecord) return;
    scanningRef.current = true;
    setScanned(true);
    setLoading(true);
    setErrorState(null);
    setErrorDetail(null);

    try {
      let qrPayload: any;
      try {
        qrPayload = JSON.parse(data);
        if (typeof qrPayload === 'string') {
          qrPayload = JSON.parse(qrPayload);
        }
        if (qrPayload?.professorName) {
          setSessionInfo({
            professor: qrPayload.professorName,
            course: qrPayload.courseCode,
            room: qrPayload.room || '--',
          });
        }
      } catch {
        throw { response: { data: { error: { code: 'QR_INVALID' } } } };
      }

      const cached = latestLocationRef.current;
      const cachedAcc = cached?.coords?.accuracy ?? 9999;
      const isCachedFreshAndAccurate = cached && Date.now() - cached.timestamp < 25_000 && cachedAcc <= 120;
      let loc: Location.LocationObject;
      if (isCachedFreshAndAccurate) {
        loc = cached;
      } else {
        try {
          loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        } catch {
          loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        }
        latestLocationRef.current = loc;
      }

      const response = await attendanceApi.scanAttendance({
        qrToken: typeof data === 'string' ? data : JSON.stringify(qrPayload),
        sessionId: qrPayload.sessionId || '',
        studentLat: loc.coords.latitude,
        studentLng: loc.coords.longitude,
        accuracy: loc.coords.accuracy ?? 25,
        isMockLocation: (loc as any).mocked ?? false,
      });

      setSuccessRecord(response?.data || { status: 'Present', scannedAt: new Date().toISOString() });
    } catch (err: any) {
      const errorCode = err.response?.data?.error?.code || 'GENERIC_ERROR';
      const serverMsg = err.response?.data?.error?.message || null;
      setErrorState(errorCode);
      setErrorDetail(serverMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    scanningRef.current = false;
    setErrorState(null);
    setErrorDetail(null);
    setScanned(false);
  };

  const renderResultOverlay = () => {
    if (successRecord) {
      return (
        <View style={styles.overlayBackdrop}>
          <View style={[styles.overlayCard, { backgroundColor: colors.surface, borderColor: colors.success }]}>
            <CheckCircle2 color={colors.success} size={52} style={{ marginBottom: 14 }} />
            <Text style={[styles.overlayTitle, { color: colors.success, fontFamily: fonts.black }]}>
              {t.scan.successTitle}
            </Text>
            <Text style={[styles.overlaySub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              {t.scan.successSub}
            </Text>
            {sessionInfo && (
              <View style={[styles.summaryBox, { backgroundColor: colors.inputBg }]}>
                <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 14 }}>
                  {sessionInfo.course} • {successRecord.status || 'Present'}
                </Text>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, marginTop: 2 }}>
                  {new Date(successRecord.scannedAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
            )}
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: colors.success }]}
              onPress={() => navigation.goBack()}
            >
              <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 14 }}>{t.scan.doneBtn}</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    if (!errorState) return null;

    const dict = t.scan.errors as Record<string, { title: string; sub: string }>;
    const current = dict[errorState] || dict.GENERIC_ERROR;
    const isPermanent = PERMANENT_LOCK_ERRORS.has(errorState);
    const accentColor = errorState === 'ALREADY_CHECKED_IN' ? colors.primary : errorState === 'QR_EXPIRED' ? colors.warning : colors.danger;

    return (
      <View style={styles.overlayBackdrop}>
        <View style={[styles.overlayCard, { backgroundColor: colors.surface, borderColor: accentColor }]}>
          <AlertTriangle color={accentColor} size={44} style={{ marginBottom: 14 }} />
          <Text style={[styles.overlayTitle, { color: accentColor, fontFamily: fonts.black }]}>
            {current.title}
          </Text>
          <Text style={[styles.overlaySub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            {errorDetail || current.sub}
          </Text>
          {isPermanent ? (
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: accentColor }]}
              onPress={() => navigation.goBack()}
            >
              <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 14 }}>{t.scan.doneBtn}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: accentColor, flexDirection: 'row', gap: 8 }]}
              onPress={handleRetry}
            >
              <RefreshCw size={16} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 14 }}>{t.scan.retryBtn}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <View style={[styles.headerLeft, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backButton, { backgroundColor: colors.surface }]}>
            <ArrowLeft color={colors.textDefault} size={22} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>
            {t.scan.title}
          </Text>
        </View>
        <Shield color={colors.primary} size={22} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.securePillContainer}>
          <View style={[styles.securePill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.secureDot, { backgroundColor: colors.success }]} />
            <Text style={[styles.secureText, { color: colors.primary, fontFamily: fonts.bold }]}>
              {t.scan.secureSession}
            </Text>
          </View>
        </View>

        <View style={styles.titleContainer}>
          <Text style={[styles.titleRegular, { color: colors.textDefault, fontFamily: fonts.bold }]}>
            {t.scan.scanFor} <Text style={{ color: colors.primary }}>{sessionInfo?.course || t.scan.currentLecture}</Text>
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            {t.scan.alignHint}
          </Text>
        </View>

        {/* QR Frame */}
        <View style={styles.qrFrameContainer}>
          <View style={styles.qrFrame}>
            <View style={[styles.corner, styles.topLeftCorner, { borderColor: colors.primary }]} />
            <View style={[styles.corner, styles.topRightCorner, { borderColor: colors.primary }]} />
            <View style={[styles.corner, styles.bottomLeftCorner, { borderColor: colors.primary }]} />
            <View style={[styles.corner, styles.bottomRightCorner, { borderColor: colors.primary }]} />

            <View style={[styles.cameraBox, { backgroundColor: colors.surface }]}>
              {hasPermission === null ? (
                <ActivityIndicator color={colors.primary} size="large" />
              ) : hasPermission === false ? (
                <Text style={{ color: colors.danger, textAlign: 'center', padding: 20, fontFamily: fonts.medium }}>
                  {t.scan.noPermission}
                </Text>
              ) : (
                <CameraView
                  style={StyleSheet.absoluteFill}
                  onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                />
              )}

              {loading && (
                <View style={[StyleSheet.absoluteFill, styles.loadingOverlay]}>
                  <ActivityIndicator color={colors.primary} size="large" />
                  <Text style={{ color: '#FFF', marginTop: 12, fontFamily: fonts.bold }}>{t.scan.validating}</Text>
                </View>
              )}

              {!loading && !scanned && <View style={[styles.laserLine, { backgroundColor: colors.primary }]} />}
            </View>
          </View>
        </View>

        {/* Session Info Card (clean, no fake error trigger) */}
        <View style={[styles.infoCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <View>
            <Text style={{ color: colors.textMuted, fontSize: 10, fontFamily: fonts.bold }}>{t.scan.professor}</Text>
            <Text style={{ color: colors.textDefault, fontSize: 15, fontFamily: fonts.bold, marginTop: 2 }}>
              {sessionInfo?.professor || '--'}
            </Text>
          </View>
          <View style={{ alignItems: isRtl ? 'flex-start' : 'flex-end' }}>
            <Text style={{ color: colors.textMuted, fontSize: 10, fontFamily: fonts.bold }}>{t.scan.room}</Text>
            <Text style={{ color: colors.primary, fontSize: 15, fontFamily: fonts.bold, marginTop: 2 }}>
              {sessionInfo?.room || '--'}
            </Text>
          </View>
        </View>
      </ScrollView>

      {renderResultOverlay()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 8,
  },
  headerLeft: { alignItems: 'center', gap: 12 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 20 },
  scrollContent: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 60 },
  securePillContainer: { alignItems: 'center', marginBottom: 24 },
  securePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    gap: 8,
  },
  secureDot: { width: 8, height: 8, borderRadius: 4 },
  secureText: { fontSize: 11, letterSpacing: 0.6 },
  titleContainer: { alignItems: 'center', marginBottom: 28 },
  titleRegular: { fontSize: 22, textAlign: 'center' },
  subtitle: { fontSize: 13, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  qrFrameContainer: { alignItems: 'center', marginBottom: 32 },
  qrFrame: { width: 270, height: 270, position: 'relative' },
  corner: { position: 'absolute', width: 40, height: 40 },
  topLeftCorner: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 16 },
  topRightCorner: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 16 },
  bottomLeftCorner: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 16 },
  bottomRightCorner: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 16 },
  cameraBox: { flex: 1, margin: 10, borderRadius: 16, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  loadingOverlay: { backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center' },
  laserLine: { position: 'absolute', top: '45%', width: '100%', height: 2 },
  infoCard: {
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    zIndex: 100,
  },
  overlayCard: {
    width: '100%',
    borderRadius: 26,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1.5,
  },
  overlayTitle: { fontSize: 22, textAlign: 'center', marginBottom: 8 },
  overlaySub: { fontSize: 14, textAlign: 'center', lineHeight: 21, marginBottom: 20 },
  summaryBox: {
    width: '100%',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    marginBottom: 20,
  },
  primaryActionBtn: {
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
