import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { landingColors, landingFonts } from '@/components/landing/theme';
import { getApiBaseUrl, ticketFromParams, venue3dUrl } from '@/lib/venue';

/**
 * 3D venue guide. The viewer is the web page /stadium/<id>/3d in embed mode,
 * so the web and app share one implementation and one backend.
 *
 * Params: id, optional seat (stand, level, block, row, seat), autoplay=walk|seat, title
 */
export default function Venue3DScreen() {
  const params = useLocalSearchParams<Record<string, string>>();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const url = useMemo(() => {
    const seat = ticketFromParams({ ...params, stadium: params.id });
    const autoplay = params.autoplay === 'walk' || params.autoplay === 'seat' ? params.autoplay : undefined;
    return venue3dUrl(params.id, seat, autoplay);
  }, [params]);

  const title = params.title ? `${params.title} · 3D` : '3D Venue Guide';

  if (!getApiBaseUrl()) {
    return (
      <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.center}>
        <Stack.Screen options={{ title }} />
        <Ionicons name="cloud-offline-outline" size={28} color={landingColors.rose} />
        <Text style={styles.stateTitle}>Server not configured</Text>
        <Text style={styles.stateText}>Set EXPO_PUBLIC_API_BASE_URL to the InStadium web server to open the 3D guide.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.root}>
      <Stack.Screen options={{ title }} />
      {failed ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={28} color={landingColors.rose} />
          <Text style={styles.stateTitle}>Couldn&apos;t load the 3D guide</Text>
          <Text style={styles.stateText}>Check that the InStadium web server is running and reachable from this device.</Text>
          <View style={styles.row}>
            <Pressable
              style={styles.button}
              onPress={() => {
                setFailed(false);
                setLoading(true);
                setAttempt((a) => a + 1);
              }}>
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.buttonGhost]} onPress={() => router.back()}>
              <Text style={[styles.buttonText, styles.buttonGhostText]}>Go back</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <WebView
          key={attempt}
          source={{ uri: url }}
          style={styles.web}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          onLoadEnd={() => setLoading(false)}
          onError={() => setFailed(true)}
          onHttpError={() => setFailed(true)}
        />
      )}
      {loading && !failed && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={landingColors.blush} />
          <Text style={styles.loadingText}>Building the stadium…</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: landingColors.plum },
  web: { flex: 1, backgroundColor: landingColors.plum },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, backgroundColor: landingColors.blush },
  stateTitle: { fontFamily: landingFonts.serifMedium, fontSize: 22, color: landingColors.plum, textAlign: 'center' },
  stateText: { fontFamily: landingFonts.sansRegular, fontSize: 13, color: landingColors.muted, textAlign: 'center', lineHeight: 19 },
  row: { flexDirection: 'row', gap: 10, marginTop: 8 },
  button: { backgroundColor: landingColors.plum, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 12 },
  buttonGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: landingColors.border },
  buttonText: { fontFamily: landingFonts.sansSemiBold, fontSize: 12, color: landingColors.blush, letterSpacing: 1, textTransform: 'uppercase' },
  buttonGhostText: { color: landingColors.plum },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: landingColors.plum },
  loadingText: { fontFamily: landingFonts.sansMedium, fontSize: 11, letterSpacing: 3, textTransform: 'uppercase', color: 'rgba(238,235,221,0.6)' },
});
