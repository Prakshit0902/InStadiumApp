import { useCallback } from 'react';
import { useAuth } from '@clerk/clerk-expo';

/**
 * Helpers for the 3D venue guide and ticket wallet.
 *
 * These features live in the InStadium website (Next.js, repo InStadiumWeb):
 * the 3D viewer is its page /stadium/<id>/3d (shown in a WebView) and the
 * venue and ticket APIs are its /api routes.
 *
 * EXPO_PUBLIC_WEB_BASE_URL points at that website. It is separate from
 * EXPO_PUBLIC_API_BASE_URL so the rest of the app can keep using another API
 * server (e.g. the Express backend on Render). If it is not set, the API base
 * URL is used for both.
 */

export function getApiBaseUrl() {
  const base = process.env.EXPO_PUBLIC_API_BASE_URL;
  return base ? base.replace(/\/$/, '') : '';
}

/** Base URL of the InStadium website that serves the 3D guide and the venue/ticket APIs */
export function getWebBaseUrl() {
  const base = process.env.EXPO_PUBLIC_WEB_BASE_URL || process.env.EXPO_PUBLIC_API_BASE_URL;
  return base ? base.replace(/\/$/, '') : '';
}

const MISSING_WEB_URL = 'Set EXPO_PUBLIC_WEB_BASE_URL to the InStadium website URL.';

/**
 * Parses a JSON response from the website, with clear errors when the URL is
 * wrong (404) or the deployment sits behind a login page (HTML instead of JSON).
 */
async function readJson<T>(response: Response): Promise<T> {
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) {
    if (response.status === 404) throw new Error('This server does not have the 3D venue features. Check EXPO_PUBLIC_WEB_BASE_URL.');
    throw new Error('The website did not return data (it may be behind a login). Check EXPO_PUBLIC_WEB_BASE_URL.');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((body as { error?: string }).error || `Request failed (${response.status})`);
  return body as T;
}

export type SeatRef = {
  stand: string;
  level: number;
  block: string;
  row: number;
  seat: number;
};

export type Ticket = SeatRef & {
  id: string;
  stadiumId: string;
  stadium: { id: string; name: string; city: string };
  standName?: string;
  matchTitle: string;
  matchDate: string | null;
  source: 'manual' | 'qr';
  createdAt: string;
};

export type VenueLayout = {
  stadiumId: string;
  name: string;
  city: string;
  sport: string;
  capacity: number;
  modelSeats: number;
  estimated: boolean;
  stands: {
    id: string;
    name: string;
    levels: { level: number; blocks: { label: string; seatsPerRow: number[] }[] }[];
  }[];
  gates: { id: string; name: string; angle: number; accessible?: boolean }[];
};

export type Directions = {
  gate: { id: string; name: string; accessible?: boolean };
  gateWaitMinutes: number;
  distanceMeters: number;
  walkMinutes: number;
  totalMinutes: number;
  nearestGate: { name: string; wait: number; totalMinutes: number } | null;
  steps: string[];
};

export type FacilityType = 'food' | 'restroom' | 'firstaid' | 'water' | 'merch' | 'atm' | 'parking';

export type FacilityRoute = {
  facility: { id: string; type: FacilityType; label: string };
  distanceMeters: number;
  walkMinutes: number;
  steps: string[];
};

export function seatQuery(ref: SeatRef) {
  return `stand=${encodeURIComponent(ref.stand)}&level=${ref.level}&block=${encodeURIComponent(ref.block)}&row=${ref.row}&seat=${ref.seat}`;
}

/** URL of the web 3D viewer in embed mode, optionally opening on a seat */
export function venue3dUrl(stadiumId: string, seat?: SeatRef | null, autoplay?: 'walk' | 'seat') {
  const parts = ['embed=1'];
  if (seat) parts.push(seatQuery(seat));
  if (autoplay) parts.push(`autoplay=${autoplay}`);
  return `${getWebBaseUrl()}/stadium/${encodeURIComponent(stadiumId)}/3d?${parts.join('&')}`;
}

export type TicketLink = SeatRef & { stadiumId: string; matchTitle?: string; matchDate?: string };

/** Query-string parser that does not rely on URLSearchParams (incomplete in some RN runtimes) */
function parseQuery(query: string) {
  const out: Record<string, string> = {};
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const [rawKey, rawValue = ''] = pair.split('=');
    const decode = (s: string) => decodeURIComponent(s.replace(/\+/g, ' '));
    out[decode(rawKey)] = decode(rawValue);
  }
  return out;
}

/**
 * Reads a ticket QR from the website's 3D viewer:
 *   instadiumapp://add-ticket?stadium=wankhede&stand=north&level=1&block=C&row=12&seat=7&match=...&date=...
 */
export function parseTicketLink(data: string): TicketLink | null {
  const value = String(data || '').trim();
  const match = value.match(/^instadiumapp:\/\/\/?add-ticket\?(.*)$/i);
  if (!match) return null;
  return ticketFromParams(parseQuery(match[1]));
}

export function ticketFromParams(q: Record<string, string | string[] | undefined>): TicketLink | null {
  const get = (k: string) => {
    const v = q[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const stadiumId = get('stadium');
  const stand = get('stand');
  const block = get('block');
  const level = Number(get('level'));
  const row = Number(get('row'));
  const seat = Number(get('seat'));
  if (!stadiumId || !stand || !block || ![level, row, seat].every(Number.isInteger)) return null;
  return { stadiumId, stand, level, block: block.toUpperCase(), row, seat, matchTitle: get('match') || undefined, matchDate: get('date') || undefined };
}

/** fetch() against the shared backend with the signed-in user's Clerk token */
export function useAuthedFetch() {
  const { getToken } = useAuth();
  return useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      const base = getWebBaseUrl();
      if (!base) throw new Error(MISSING_WEB_URL);
      const token = await getToken();
      if (!token) throw new Error('Please sign in first.');
      const response = await fetch(`${base}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
      });
      return readJson<T>(response);
    },
    [getToken]
  );
}

export async function getJson<T>(path: string): Promise<T> {
  const base = getWebBaseUrl();
  if (!base) throw new Error(MISSING_WEB_URL);
  const response = await fetch(`${base}${path}`);
  return readJson<T>(response);
}

export function formatMatchDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
