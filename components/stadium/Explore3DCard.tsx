import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { landingColors, landingFonts } from '@/components/landing/theme';

const FEATURES: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'walk-outline', text: 'Walk from the best gate to your seat' },
  { icon: 'people-outline', text: 'See which gates have the shortest queues' },
  { icon: 'eye-outline', text: 'Preview the view from your seat' },
];

/** Stadium page card that opens the 3D venue guide */
export function Explore3DCard({ stadiumId, stadiumName }: { stadiumId: string; stadiumName: string }) {
  const router = useRouter();
  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>New · 3D venue guide</Text>
      <Text style={styles.title}>
        Step inside <Text style={styles.italic}>{stadiumName}</Text>
      </Text>
      <View style={styles.list}>
        {FEATURES.map((f) => (
          <View key={f.text} style={styles.item}>
            <View style={styles.icon}>
              <Ionicons name={f.icon} size={15} color={landingColors.blush} />
            </View>
            <Text style={styles.itemText}>{f.text}</Text>
          </View>
        ))}
      </View>
      <View style={styles.buttons}>
        <Pressable style={styles.primary} onPress={() => router.push({ pathname: '/venue-3d/[id]', params: { id: stadiumId, title: stadiumName } })}>
          <Ionicons name="cube-outline" size={16} color={landingColors.plum} />
          <Text style={styles.primaryText}>Explore in 3D</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={() => router.push({ pathname: '/add-ticket', params: { stadium: stadiumId } })}>
          <Ionicons name="ticket-outline" size={16} color={landingColors.blush} />
          <Text style={styles.secondaryText}>Add my ticket</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 20, padding: 22, borderRadius: 26, backgroundColor: landingColors.plum, gap: 14 },
  kicker: { fontFamily: landingFonts.sansSemiBold, fontSize: 9, letterSpacing: 3, textTransform: 'uppercase', color: landingColors.peach },
  title: { fontFamily: landingFonts.serifRegular, fontSize: 28, lineHeight: 34, color: landingColors.blush },
  italic: { fontFamily: landingFonts.serifRegularItalic },
  list: { gap: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 28, height: 28, borderRadius: 9, backgroundColor: landingColors.rose, alignItems: 'center', justifyContent: 'center' },
  itemText: { flex: 1, fontFamily: landingFonts.sansRegular, fontSize: 12.5, color: 'rgba(238,235,221,0.8)' },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primary: { flex: 1.2, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: landingColors.blush, borderRadius: 14, paddingVertical: 13 },
  primaryText: { fontFamily: landingFonts.sansSemiBold, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: landingColors.plum },
  secondary: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(238,235,221,0.3)', borderRadius: 14, paddingVertical: 13 },
  secondaryText: { fontFamily: landingFonts.sansSemiBold, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: landingColors.blush },
});
