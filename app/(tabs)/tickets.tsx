import { useCallback, useContext, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { AuthContext } from '@/providers/auth-provider';
import { landingColors, landingFonts } from '@/components/landing/theme';
import { formatMatchDate, getJson, seatQuery, useAuthedFetch, type Directions, type FacilityRoute, type FacilityType, type Ticket } from '@/lib/venue';

type DirectionsState = Directions | 'loading' | { error: string };
type FacilityState = { type: FacilityType; result: FacilityRoute | 'loading' | { error: string } };

const FACILITY_BUTTONS: { type: FacilityType; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { type: 'restroom', label: 'Restroom', icon: 'man-outline' },
  { type: 'food', label: 'Food', icon: 'restaurant-outline' },
  { type: 'firstaid', label: 'First aid', icon: 'medkit-outline' },
  { type: 'water', label: 'Water', icon: 'water-outline' },
];

/** "Nearest restroom / food / ..." from the seat, with walking directions */
function FacilityFinder({ ticket }: { ticket: Ticket }) {
  const [state, setState] = useState<FacilityState | null>(null);

  const find = async (type: FacilityType) => {
    if (state?.type === type && state.result !== 'loading') {
      setState(null);
      return;
    }
    setState({ type, result: 'loading' });
    try {
      const result = await getJson<FacilityRoute>(
        `/api/stadiums/${encodeURIComponent(ticket.stadiumId)}/facility-route?${seatQuery(ticket)}&type=${type}`
      );
      setState({ type, result });
    } catch (e) {
      setState({ type, result: { error: e instanceof Error ? e.message : 'Could not find a route' } });
    }
  };

  const result = state?.result;
  return (
    <View style={styles.facilities}>
      <Text style={styles.statLabel}>Nearest to your seat</Text>
      <View style={styles.facilityRow}>
        {FACILITY_BUTTONS.map((b) => {
          const active = state?.type === b.type;
          return (
            <Pressable key={b.type} onPress={() => void find(b.type)} style={[styles.facilityChip, active && styles.facilityChipActive]}>
              <Ionicons name={b.icon} size={14} color={active ? landingColors.blush : landingColors.plum} />
              <Text style={[styles.facilityChipText, active && { color: landingColors.blush }]}>{b.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {result === 'loading' && <ActivityIndicator color={landingColors.rose} />}
      {result && result !== 'loading' && 'error' in result && <Text style={styles.errorText}>{result.error}</Text>}
      {result && result !== 'loading' && !('error' in result) && (
        <View style={styles.facilityResult}>
          <Text style={styles.facilityTitle}>
            {result.facility.label} · {result.distanceMeters} m · {Math.max(1, Math.round(result.walkMinutes))} min
          </Text>
          {result.steps.map((step, i) => (
            <View key={i} style={styles.step}>
              <View style={[styles.stepDot, { backgroundColor: landingColors.plum }]}>
                <Text style={styles.stepNum}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function SeatCell({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.seatCell}>
      <Text style={styles.seatLabel}>{label}</Text>
      <Text style={styles.seatValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function TicketCard({
  ticket,
  directions,
  onGuide,
  onDirections,
  onDelete,
}: {
  ticket: Ticket;
  directions?: DirectionsState;
  onGuide: () => void;
  onDirections: () => void;
  onDelete: () => void;
}) {
  const date = formatMatchDate(ticket.matchDate);
  return (
    <View style={styles.ticket}>
      <View style={styles.ticketTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.ticketKicker}>{ticket.stadium.city}</Text>
          <Text style={styles.ticketStadium}>{ticket.stadium.name}</Text>
          <Text style={styles.ticketMatch}>{ticket.matchTitle}</Text>
          {date && <Text style={styles.ticketDate}>{date}</Text>}
        </View>
        <Pressable onPress={onDelete} hitSlop={12} accessibilityLabel="Remove ticket">
          <Ionicons name="trash-outline" size={18} color="rgba(238,235,221,0.6)" />
        </Pressable>
      </View>

      <View style={styles.perforation}>
        <View style={[styles.notch, { left: -10 }]} />
        <View style={styles.dash} />
        <View style={[styles.notch, { right: -10 }]} />
      </View>

      <View style={styles.ticketBottom}>
        <Text style={styles.standName}>{ticket.standName ?? ticket.stand}</Text>
        <View style={styles.seatGrid}>
          <SeatCell label="Level" value={ticket.level} />
          <SeatCell label="Block" value={ticket.block} />
          <SeatCell label="Row" value={ticket.row} />
          <SeatCell label="Seat" value={ticket.seat} />
        </View>

        <View style={styles.actions}>
          <Pressable style={[styles.action, styles.actionPrimary]} onPress={onGuide}>
            <Ionicons name="cube-outline" size={15} color={landingColors.blush} />
            <Text style={[styles.actionText, { color: landingColors.blush }]}>Guide me in 3D</Text>
          </Pressable>
          <Pressable style={styles.action} onPress={onDirections}>
            <Ionicons name="navigate-outline" size={15} color={landingColors.plum} />
            <Text style={styles.actionText}>{directions && directions !== 'loading' && !('error' in directions) ? 'Hide' : 'Directions'}</Text>
          </Pressable>
        </View>

        {directions === 'loading' && <ActivityIndicator color={landingColors.rose} style={{ marginTop: 12 }} />}
        {directions && directions !== 'loading' && 'error' in directions && <Text style={styles.errorText}>{directions.error}</Text>}
        {directions && directions !== 'loading' && !('error' in directions) && (
          <View style={styles.directions}>
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Gate</Text>
                <Text style={styles.statValue}>{directions.gate.name}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Walk</Text>
                <Text style={styles.statValue}>{directions.distanceMeters} m</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Queue*</Text>
                <Text style={styles.statValue}>{Math.round(directions.gateWaitMinutes)} min</Text>
              </View>
            </View>
            {directions.nearestGate && (
              <Text style={styles.tip}>
                {directions.nearestGate.name} is closer but busier, so {directions.gate.name} should get you seated sooner.
              </Text>
            )}
            {directions.steps.map((step, i) => (
              <View key={i} style={styles.step}>
                <View style={styles.stepDot}>
                  <Text style={styles.stepNum}>{i + 1}</Text>
                </View>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
            <FacilityFinder ticket={ticket} />
            <Text style={styles.footnote}>*Simulated queue 30 min before the start. Layout and facility locations are estimated.</Text>
          </View>
        )}
      </View>
    </View>
  );
}

export default function TicketsScreen() {
  const auth = useContext(AuthContext);
  const router = useRouter();
  const authedFetch = useAuthedFetch();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [directions, setDirections] = useState<Record<string, DirectionsState>>({});
  const signedIn = !!auth?.isAuthenticated;

  const load = useCallback(async () => {
    if (!signedIn) return;
    try {
      setError(null);
      setTickets(await authedFetch<Ticket[]>('/api/tickets'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load tickets');
    }
  }, [authedFetch, signedIn]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const toggleDirections = async (ticket: Ticket) => {
    const current = directions[ticket.id];
    if (current && current !== 'loading') {
      setDirections(({ [ticket.id]: _, ...rest }) => rest);
      return;
    }
    setDirections((d) => ({ ...d, [ticket.id]: 'loading' }));
    try {
      const result = await getJson<Directions>(
        `/api/stadiums/${encodeURIComponent(ticket.stadiumId)}/directions?${seatQuery(ticket)}&minutesToStart=30`
      );
      setDirections((d) => ({ ...d, [ticket.id]: result }));
    } catch (e) {
      setDirections((d) => ({ ...d, [ticket.id]: { error: e instanceof Error ? e.message : 'Could not get directions' } }));
    }
  };

  const remove = (ticket: Ticket) =>
    Alert.alert('Remove ticket?', `${ticket.matchTitle} at ${ticket.stadium.name}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await authedFetch(`/api/tickets/${ticket.id}`, { method: 'DELETE' });
            setTickets((list) => list?.filter((t) => t.id !== ticket.id) ?? null);
          } catch (e) {
            Alert.alert('Could not remove ticket', e instanceof Error ? e.message : '');
          }
        },
      },
    ]);

  const guide = (ticket: Ticket) =>
    router.push({
      pathname: '/venue-3d/[id]',
      params: {
        id: ticket.stadiumId,
        stand: ticket.stand,
        level: String(ticket.level),
        block: ticket.block,
        row: String(ticket.row),
        seat: String(ticket.seat),
        autoplay: 'walk',
        title: ticket.stadium.name,
      },
    });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          signedIn ? (
            <RefreshControl
              refreshing={refreshing}
              tintColor={landingColors.rose}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          ) : undefined
        }>
        <Text style={styles.kicker}>Ticket wallet</Text>
        <Text style={styles.title}>
          My <Text style={styles.titleItalic}>Tickets</Text>
        </Text>
        <Text style={styles.lead}>Save your seat and the app guides you from the best gate to your seat in 3D.</Text>

        {!signedIn ? (
          <View style={styles.card}>
            <Ionicons name="ticket-outline" size={28} color={landingColors.rose} />
            <Text style={styles.cardTitle}>Sign in to keep your tickets</Text>
            <Text style={styles.cardText}>Your tickets are saved to your account so they&apos;re there on match day.</Text>
            <Pressable style={styles.primary} onPress={() => router.push('/auth')}>
              <Text style={styles.primaryText}>Sign in</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.addRow}>
              <Pressable style={[styles.primary, { flex: 1 }]} onPress={() => router.push('/scan')}>
                <Ionicons name="qr-code-outline" size={16} color={landingColors.blush} />
                <Text style={styles.primaryText}>Scan ticket QR</Text>
              </Pressable>
              <Pressable style={[styles.secondary, { flex: 1 }]} onPress={() => router.push('/add-ticket')}>
                <Ionicons name="add" size={18} color={landingColors.plum} />
                <Text style={styles.secondaryText}>Add manually</Text>
              </Pressable>
            </View>

            {error && <Text style={styles.errorText}>{error}</Text>}
            {tickets === null && !error && <ActivityIndicator color={landingColors.rose} style={{ marginTop: 32 }} />}
            {tickets?.length === 0 && (
              <View style={styles.card}>
                <Ionicons name="ticket-outline" size={28} color={landingColors.rose} />
                <Text style={styles.cardTitle}>No tickets yet</Text>
                <Text style={styles.cardText}>
                  Scan the QR from a stadium&apos;s 3D guide on the website, or add your stand, block, row and seat by hand.
                </Text>
              </View>
            )}
            {tickets?.map((ticket) => (
              <TicketCard
                key={ticket.id}
                ticket={ticket}
                directions={directions[ticket.id]}
                onGuide={() => guide(ticket)}
                onDirections={() => void toggleDirections(ticket)}
                onDelete={() => remove(ticket)}
              />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: landingColors.blush },
  content: { padding: 20, paddingBottom: 48, gap: 16 },
  kicker: { fontFamily: landingFonts.sansSemiBold, fontSize: 10, letterSpacing: 3, textTransform: 'uppercase', color: landingColors.rose, marginTop: 8 },
  title: { fontFamily: landingFonts.serifRegular, fontSize: 38, color: landingColors.plum, marginTop: -8 },
  titleItalic: { fontFamily: landingFonts.serifRegularItalic },
  lead: { fontFamily: landingFonts.sansRegular, fontSize: 13, lineHeight: 19, color: landingColors.muted },
  addRow: { flexDirection: 'row', gap: 10 },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: landingColors.plum, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 16 },
  primaryText: { fontFamily: landingFonts.sansSemiBold, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: landingColors.blush },
  secondary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: landingColors.border, borderRadius: 14, paddingVertical: 13 },
  secondaryText: { fontFamily: landingFonts.sansSemiBold, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: landingColors.plum },
  card: { alignItems: 'center', gap: 8, padding: 24, borderRadius: 20, borderWidth: 1, borderColor: landingColors.border, backgroundColor: 'rgba(255,255,255,0.5)' },
  cardTitle: { fontFamily: landingFonts.serifMedium, fontSize: 20, color: landingColors.plum, textAlign: 'center' },
  cardText: { fontFamily: landingFonts.sansRegular, fontSize: 12, lineHeight: 18, color: landingColors.muted, textAlign: 'center' },
  errorText: { fontFamily: landingFonts.sansMedium, fontSize: 12, color: landingColors.rose, marginTop: 8 },

  ticket: { borderRadius: 22, overflow: 'hidden', backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  ticketTop: { flexDirection: 'row', gap: 12, padding: 18, backgroundColor: landingColors.plum },
  ticketKicker: { fontFamily: landingFonts.sansSemiBold, fontSize: 9, letterSpacing: 2.5, textTransform: 'uppercase', color: landingColors.peach },
  ticketStadium: { fontFamily: landingFonts.serifMedium, fontSize: 21, color: landingColors.blush, marginTop: 2 },
  ticketMatch: { fontFamily: landingFonts.sansMedium, fontSize: 12, color: 'rgba(238,235,221,0.8)', marginTop: 6 },
  ticketDate: { fontFamily: landingFonts.sansRegular, fontSize: 11, color: 'rgba(238,235,221,0.55)', marginTop: 2 },
  perforation: { height: 0, justifyContent: 'center' },
  notch: { position: 'absolute', top: -10, width: 20, height: 20, borderRadius: 10, backgroundColor: landingColors.blush },
  dash: { marginHorizontal: 16, borderTopWidth: 1, borderStyle: 'dashed', borderColor: landingColors.border },
  ticketBottom: { padding: 18, gap: 12 },
  standName: { fontFamily: landingFonts.serifMedium, fontSize: 17, color: landingColors.plum },
  seatGrid: { flexDirection: 'row', gap: 8 },
  seatCell: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12, backgroundColor: landingColors.blush },
  seatLabel: { fontFamily: landingFonts.sansSemiBold, fontSize: 8, letterSpacing: 1.5, textTransform: 'uppercase', color: landingColors.subtle },
  seatValue: { fontFamily: landingFonts.serifSemiBold, fontSize: 20, color: landingColors.plum },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: landingColors.border },
  actionPrimary: { backgroundColor: landingColors.rose, borderColor: landingColors.rose },
  actionText: { fontFamily: landingFonts.sansSemiBold, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', color: landingColors.plum },
  directions: { gap: 10, paddingTop: 4 },
  statsRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12, backgroundColor: landingColors.blush },
  statLabel: { fontFamily: landingFonts.sansSemiBold, fontSize: 8, letterSpacing: 1.5, textTransform: 'uppercase', color: landingColors.subtle },
  statValue: { fontFamily: landingFonts.sansSemiBold, fontSize: 13, color: landingColors.plum, marginTop: 2 },
  tip: { fontFamily: landingFonts.sansRegular, fontSize: 12, lineHeight: 17, color: landingColors.plum, backgroundColor: 'rgba(245,197,66,0.2)', padding: 10, borderRadius: 10 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: landingColors.rose, alignItems: 'center', justifyContent: 'center' },
  stepNum: { fontFamily: landingFonts.sansSemiBold, fontSize: 10, color: landingColors.blush },
  stepText: { flex: 1, fontFamily: landingFonts.sansRegular, fontSize: 12.5, lineHeight: 18, color: landingColors.plum },
  facilities: { gap: 8, marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: landingColors.border },
  facilityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  facilityChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: landingColors.border },
  facilityChipActive: { backgroundColor: landingColors.plum, borderColor: landingColors.plum },
  facilityChipText: { fontFamily: landingFonts.sansSemiBold, fontSize: 11, color: landingColors.plum },
  facilityResult: { gap: 8, padding: 10, borderRadius: 12, backgroundColor: landingColors.blush },
  facilityTitle: { fontFamily: landingFonts.sansSemiBold, fontSize: 12.5, color: landingColors.plum },
  footnote: { fontFamily: landingFonts.sansRegular, fontSize: 10, color: landingColors.subtle },
});
