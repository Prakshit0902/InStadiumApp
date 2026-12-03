import { useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { AuthContext } from '@/providers/auth-provider';
import { landingColors, landingFonts } from '@/components/landing/theme';
import { getJson, ticketFromParams, useAuthedFetch, type SeatRef, type VenueLayout } from '@/lib/venue';

type StadiumOption = { id: string; name: string; city: string };

function Chips<T extends string | number>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: (o: { value: T; label: string }) => string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={[styles.chip, active && styles.chipActive]}>
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{label(o)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.stepperRow}>
        <Pressable onPress={() => onChange(Math.max(min, value - 1))} style={styles.stepBtn} hitSlop={6}>
          <Ionicons name="remove" size={18} color={landingColors.plum} />
        </Pressable>
        <Text style={styles.stepValue}>{value}</Text>
        <Pressable onPress={() => onChange(Math.min(max, value + 1))} style={styles.stepBtn} hitSlop={6}>
          <Ionicons name="add" size={18} color={landingColors.plum} />
        </Pressable>
      </View>
      <Text style={styles.stepHint}>
        {min}–{max}
      </Text>
    </View>
  );
}

export default function AddTicketScreen() {
  const params = useLocalSearchParams<Record<string, string>>();
  const router = useRouter();
  const auth = useContext(AuthContext);
  const authedFetch = useAuthedFetch();

  // Pre-filled from a scanned QR / deep link: instadiumapp://add-ticket?stadium=..&stand=..
  const scanned = useMemo(() => ticketFromParams(params), [params]);

  const [stadiums, setStadiums] = useState<StadiumOption[] | null>(null);
  const [query, setQuery] = useState('');
  const [stadiumId, setStadiumId] = useState<string | null>(scanned?.stadiumId ?? params.stadium ?? null);
  const [layout, setLayout] = useState<VenueLayout | null>(null);
  const [seat, setSeat] = useState<SeatRef | null>(scanned ? { stand: scanned.stand, level: scanned.level, block: scanned.block, row: scanned.row, seat: scanned.seat } : null);
  const [matchTitle, setMatchTitle] = useState(scanned?.matchTitle ?? '');
  const [matchDate, setMatchDate] = useState(scanned?.matchDate ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (stadiumId) return;
    getJson<StadiumOption[]>('/api/stadiums')
      .then((list) => setStadiums(list.map(({ id, name, city }) => ({ id, name, city }))))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load stadiums'));
  }, [stadiumId]);

  useEffect(() => {
    if (!stadiumId) return;
    setLayout(null);
    getJson<VenueLayout>(`/api/stadiums/${encodeURIComponent(stadiumId)}/layout`)
      .then((l) => {
        setLayout(l);
        // Start on the first seat unless a scanned seat was given
        setSeat((s) => s ?? { stand: l.stands[0].id, level: l.stands[0].levels[0].level, block: l.stands[0].levels[0].blocks[0].label, row: 1, seat: 1 });
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the stadium layout'));
  }, [stadiumId]);

  const stand = layout?.stands.find((s) => s.id === seat?.stand) ?? layout?.stands[0];
  const level = stand?.levels.find((l) => l.level === seat?.level) ?? stand?.levels[0];
  const block = level?.blocks.find((b) => b.label === seat?.block) ?? level?.blocks[0];
  const rows = block?.seatsPerRow.length ?? 1;
  const seatsInRow = block?.seatsPerRow[(seat?.row ?? 1) - 1] ?? 1;

  const update = (patch: Partial<SeatRef>) =>
    setSeat((s) => {
      if (!s || !layout) return s;
      const next = { ...s, ...patch };
      if (patch.stand) {
        const st = layout.stands.find((x) => x.id === patch.stand)!;
        next.level = st.levels[0].level;
      }
      if (patch.stand || patch.level != null) {
        const st = layout.stands.find((x) => x.id === next.stand)!;
        next.block = st.levels.find((l) => l.level === next.level)!.blocks[0].label;
      }
      if (patch.stand || patch.level != null || patch.block) next.row = 1;
      if (patch.stand || patch.level != null || patch.block || patch.row != null) next.seat = 1;
      return next;
    });

  const save = async () => {
    if (!stadiumId || !seat) return;
    if (!matchTitle.trim()) {
      setError('Add the match name, e.g. "India vs Australia".');
      return;
    }
    if (matchDate && !/^\d{4}-\d{2}-\d{2}$/.test(matchDate)) {
      setError('Use the date format YYYY-MM-DD, or leave it empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await authedFetch('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({ stadiumId, matchTitle, matchDate: matchDate || undefined, ...seat, source: scanned ? 'qr' : 'manual' }),
      });
      router.replace('/(tabs)/tickets');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the ticket');
    } finally {
      setSaving(false);
    }
  };

  const preview = () =>
    stadiumId &&
    seat &&
    router.push({
      pathname: '/venue-3d/[id]',
      params: { id: stadiumId, stand: seat.stand, level: String(seat.level), block: seat.block, row: String(seat.row), seat: String(seat.seat), title: layout?.name ?? '' },
    });

  if (!auth?.isAuthenticated) {
    return (
      <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.center}>
        <Stack.Screen options={{ title: 'Add Ticket' }} />
        <Ionicons name="lock-closed-outline" size={26} color={landingColors.rose} />
        <Text style={styles.cardTitle}>Sign in to save tickets</Text>
        <Pressable style={styles.primary} onPress={() => router.push('/auth')}>
          <Text style={styles.primaryText}>Sign in</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const filtered = (stadiums ?? []).filter((s) => `${s.name} ${s.city}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safe}>
      <Stack.Screen options={{ title: scanned ? 'Scanned Ticket' : 'Add Ticket' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {scanned && (
          <View style={styles.banner}>
            <Ionicons name="qr-code-outline" size={16} color={landingColors.plum} />
            <Text style={styles.bannerText}>Seat details filled in from the QR code. Check them and save.</Text>
          </View>
        )}

        <Text style={styles.label}>Stadium</Text>
        {stadiumId ? (
          <Pressable
            style={styles.selected}
            onPress={() => {
              if (scanned) return;
              setStadiumId(null);
              setSeat(null);
              setLayout(null);
            }}>
            <Text style={styles.selectedText}>{layout ? `${layout.name}, ${layout.city}` : 'Loading…'}</Text>
            {!scanned && <Text style={styles.change}>Change</Text>}
          </Pressable>
        ) : (
          <View style={{ gap: 8 }}>
            <TextInput value={query} onChangeText={setQuery} placeholder="Search stadium or city" placeholderTextColor={landingColors.subtle} style={styles.input} />
            {stadiums === null && !error && <ActivityIndicator color={landingColors.rose} />}
            {filtered.slice(0, 8).map((s) => (
              <Pressable key={s.id} style={styles.option} onPress={() => setStadiumId(s.id)}>
                <Text style={styles.optionName}>{s.name}</Text>
                <Text style={styles.optionCity}>{s.city}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {stadiumId && !layout && !error && <ActivityIndicator color={landingColors.rose} style={{ marginTop: 16 }} />}

        {layout && seat && stand && level && block && (
          <>
            <Text style={styles.label}>Match</Text>
            <TextInput value={matchTitle} onChangeText={setMatchTitle} placeholder="e.g. India vs Australia" placeholderTextColor={landingColors.subtle} style={styles.input} />
            <TextInput value={matchDate} onChangeText={setMatchDate} placeholder="Date (YYYY-MM-DD, optional)" placeholderTextColor={landingColors.subtle} style={styles.input} autoCapitalize="none" />

            <Text style={styles.label}>Stand</Text>
            <Chips options={layout.stands.map((s) => ({ value: s.id, label: s.name }))} value={stand.id} onChange={(v) => update({ stand: v })} label={(o) => o.label} />

            {stand.levels.length > 1 && (
              <>
                <Text style={styles.label}>Level</Text>
                <Chips options={stand.levels.map((l) => ({ value: l.level, label: `Level ${l.level}` }))} value={level.level} onChange={(v) => update({ level: v })} label={(o) => o.label} />
              </>
            )}

            <Text style={styles.label}>Block</Text>
            <Chips options={level.blocks.map((b) => ({ value: b.label, label: b.label }))} value={block.label} onChange={(v) => update({ block: v })} label={(o) => o.label} />

            <View style={styles.steppers}>
              <Stepper label="Row" value={seat.row} min={1} max={rows} onChange={(v) => update({ row: v })} />
              <Stepper label="Seat" value={Math.min(seat.seat, seatsInRow)} min={1} max={seatsInRow} onChange={(v) => setSeat({ ...seat, seat: v })} />
            </View>

            <Text style={styles.note}>The stadium layout is an estimate modelled from its capacity, so block and seat numbers may differ from your printed ticket.</Text>

            {error && <Text style={styles.error}>{error}</Text>}

            <View style={styles.buttons}>
              <Pressable style={[styles.secondary, { flex: 1 }]} onPress={preview}>
                <Ionicons name="cube-outline" size={16} color={landingColors.plum} />
                <Text style={styles.secondaryText}>Preview 3D</Text>
              </Pressable>
              <Pressable style={[styles.primary, { flex: 1.3 }]} onPress={save} disabled={saving}>
                {saving ? <ActivityIndicator color={landingColors.blush} /> : <Text style={styles.primaryText}>Save ticket</Text>}
              </Pressable>
            </View>
          </>
        )}
        {!layout && error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: landingColors.blush },
  content: { padding: 20, paddingBottom: 48, gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: landingColors.blush },
  cardTitle: { fontFamily: landingFonts.serifMedium, fontSize: 20, color: landingColors.plum },
  banner: { flexDirection: 'row', gap: 8, alignItems: 'center', padding: 12, borderRadius: 12, backgroundColor: 'rgba(245,197,66,0.25)' },
  bannerText: { flex: 1, fontFamily: landingFonts.sansMedium, fontSize: 12, color: landingColors.plum },
  label: { fontFamily: landingFonts.sansSemiBold, fontSize: 9, letterSpacing: 2.5, textTransform: 'uppercase', color: landingColors.subtle, marginTop: 10 },
  input: { borderWidth: 1, borderColor: landingColors.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontFamily: landingFonts.sansRegular, fontSize: 14, color: landingColors.plum, backgroundColor: 'rgba(255,255,255,0.6)' },
  selected: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, borderRadius: 12, backgroundColor: '#fff' },
  selectedText: { flex: 1, fontFamily: landingFonts.serifMedium, fontSize: 16, color: landingColors.plum },
  change: { fontFamily: landingFonts.sansSemiBold, fontSize: 11, color: landingColors.rose },
  option: { padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.6)' },
  optionName: { fontFamily: landingFonts.serifMedium, fontSize: 15, color: landingColors.plum },
  optionCity: { fontFamily: landingFonts.sansRegular, fontSize: 11, color: landingColors.muted, marginTop: 2 },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: landingColors.border, backgroundColor: 'rgba(255,255,255,0.6)' },
  chipActive: { backgroundColor: landingColors.plum, borderColor: landingColors.plum },
  chipText: { fontFamily: landingFonts.sansSemiBold, fontSize: 12, color: landingColors.plum },
  chipTextActive: { color: landingColors.blush },
  steppers: { flexDirection: 'row', gap: 12 },
  stepper: { flex: 1 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, padding: 6, borderRadius: 12, backgroundColor: '#fff' },
  stepBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: landingColors.blush },
  stepValue: { fontFamily: landingFonts.serifSemiBold, fontSize: 22, color: landingColors.plum },
  stepHint: { fontFamily: landingFonts.sansRegular, fontSize: 10, color: landingColors.subtle, marginTop: 4, textAlign: 'center' },
  note: { fontFamily: landingFonts.sansRegular, fontSize: 11, lineHeight: 16, color: landingColors.subtle, marginTop: 8 },
  error: { fontFamily: landingFonts.sansMedium, fontSize: 12, color: landingColors.rose, marginTop: 6 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  primary: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: landingColors.plum, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 18 },
  primaryText: { fontFamily: landingFonts.sansSemiBold, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: landingColors.blush },
  secondary: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: landingColors.border, borderRadius: 14, paddingVertical: 14 },
  secondaryText: { fontFamily: landingFonts.sansSemiBold, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: landingColors.plum },
});
