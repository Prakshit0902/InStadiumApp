/**
 * Venue specs for the 3D viewer.
 *
 * Curated specs carry stand names and a rough stand arrangement for each
 * venue. Gate positions, row counts and seat numbering are estimates — the
 * generator calibrates rows against capacity — so the UI always labels these
 * layouts as estimated. Any stadium without a curated spec gets a generated
 * layout from its sport and capacity (see genericSpec).
 */
import type { BowlShape, FacilitySpec, GateSpec, StandSpec, TierSpec, VenueSpec, VenueSport } from "./types.js";

// ── Helpers ────────────────────────────────────────────────────────────────

/** Stands laid around the bowl in order, from `start` degrees, with a small gap between each */
function ring(names: [id: string, name: string, weight?: number][], start = 90, gap = 2): StandSpec[] {
  const total = names.reduce((sum, [, , w]) => sum + (w ?? 1), 0);
  let angle = start;
  return names.map(([id, name, w]) => {
    const span = (360 * (w ?? 1)) / total;
    const stand = { id, name, from: norm(angle + gap / 2), to: norm(angle + span - gap / 2) };
    angle += span;
    return stand;
  });
}

/** Four straight stands for rectangular venues: east, north, west, south sides */
function sides(east: string, north: string, west: string, south: string, levels?: Partial<Record<string, number[]>>): StandSpec[] {
  const make = (id: string, name: string, centre: number): StandSpec => ({
    id,
    name,
    from: norm(centre - 37),
    to: norm(centre + 37),
    levels: levels?.[id],
  });
  return [
    make(slug(east), east, 0),
    make(slug(north), north, 90),
    make(slug(west), west, 180),
    make(slug(south), south, 270),
  ];
}

function gates(count: number, opts: { offset?: number; accessible?: number[]; names?: string[] } = {}): GateSpec[] {
  const offset = opts.offset ?? 0;
  return Array.from({ length: count }, (_, i) => ({
    id: `G${i + 1}`,
    name: opts.names?.[i] ?? `Gate ${i + 1}`,
    angle: norm(offset + (360 * i) / count),
    accessible: (opts.accessible ?? [0]).includes(i),
  }));
}

const tiers = (...shares: number[]): TierSpec[] => shares.map((share, i) => ({ level: i + 1, share }));
const norm = (deg: number) => ((deg % 360) + 360) % 360;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

// ── Curated venues ─────────────────────────────────────────────────────────

const VENUES: VenueSpec[] = [
  // Cricket
  {
    id: "wankhede",
    aliases: ["wankhede-stadium"],
    name: "Wankhede Stadium",
    city: "Mumbai",
    sport: "cricket",
    indoor: false,
    shape: "oval",
    capacity: 33000,
    field: { a: 74, b: 70 },
    tiers: tiers(0.5, 0.3, 0.2),
    stands: ring(
      [
        ["garware", "Garware Pavilion"],
        ["sunil-gavaskar", "Sunil Gavaskar Stand", 1.2],
        ["vijay-merchant", "Vijay Merchant Stand", 1.2],
        ["mca", "MCA Pavilion"],
        ["sachin-tendulkar", "Sachin Tendulkar Stand", 1.2],
        ["vithal-divecha", "Vithal Divecha Pavilion"],
        ["north", "North Stand", 1.2],
      ],
      70
    ),
    gates: gates(6, { offset: 20, accessible: [0, 3] }),
    source: "curated",
  },
  {
    id: "narendra-modi",
    aliases: ["narendra-modi-stadium"],
    name: "Narendra Modi Stadium",
    city: "Ahmedabad",
    sport: "cricket",
    indoor: false,
    shape: "round",
    capacity: 132000,
    field: { a: 88, b: 86 },
    tiers: tiers(0.42, 0.33, 0.25),
    stands: ring(
      [
        ["north", "North Stand"],
        ["north-west", "North-West Stand"],
        ["pavilion", "Pavilion"],
        ["south-west", "South-West Stand"],
        ["south", "South Stand"],
        ["south-east", "South-East Stand"],
        ["east", "East Stand"],
        ["north-east", "North-East Stand"],
      ],
      67.5
    ),
    gates: gates(12, { offset: 15, accessible: [0, 3, 6, 9] }),
    source: "curated",
  },

  // Football
  {
    id: "salt-lake",
    aliases: ["salt-lake-stadium"],
    name: "Salt Lake Stadium",
    city: "Kolkata",
    sport: "football",
    indoor: false,
    shape: "oval",
    capacity: 85000,
    field: { a: 92, b: 64 },
    tiers: tiers(0.55, 0.45),
    stands: ring(
      [
        ["north", "North End"],
        ["west", "West Gallery (Main)", 1.6],
        ["south", "South End"],
        ["east", "East Gallery", 1.6],
      ],
      55
    ),
    gates: gates(8, { offset: 0, accessible: [2, 6] }),
    source: "curated",
  },
  {
    id: "jln-kochi",
    name: "Jawaharlal Nehru International Stadium",
    city: "Kochi",
    sport: "football",
    indoor: false,
    shape: "oval",
    capacity: 41000,
    field: { a: 80, b: 58 },
    tiers: tiers(0.55, 0.45),
    stands: ring(
      [
        ["north", "North Gallery"],
        ["west", "West Gallery", 1.6],
        ["south", "South Gallery"],
        ["east", "East Gallery", 1.6],
      ],
      55
    ),
    gates: gates(6, { offset: 0, accessible: [0, 3] }),
    source: "curated",
  },
  {
    id: "fatorda",
    name: "Fatorda Stadium",
    city: "Margao",
    sport: "football",
    indoor: false,
    shape: "rect",
    capacity: 19000,
    field: { a: 62, b: 44 },
    tiers: tiers(0.65, 0.35),
    stands: sides("East Stand", "North Stand", "West Stand", "Main Stand"),
    gates: gates(4, { offset: 45, accessible: [2] }),
    source: "curated",
  },

  // Hockey
  {
    id: "kalinga",
    name: "Kalinga Stadium",
    city: "Bhubaneswar",
    sport: "hockey",
    indoor: false,
    shape: "rect",
    capacity: 16000,
    field: { a: 54, b: 36 },
    tiers: tiers(0.6, 0.4),
    stands: sides("East Stand", "North Stand", "West Stand", "Main Stand", { "north-stand": [1], "east-stand": [1] }),
    gates: gates(4, { offset: 45, accessible: [2, 3] }),
    source: "curated",
  },
  {
    id: "birsa-munda",
    name: "Birsa Munda International Hockey Stadium",
    city: "Rourkela",
    sport: "hockey",
    indoor: false,
    shape: "rect",
    capacity: 21000,
    field: { a: 56, b: 38 },
    tiers: tiers(0.55, 0.45),
    stands: sides("East Stand", "North Stand", "West Stand", "Main Stand"),
    gates: gates(6, { offset: 30, accessible: [0, 3] }),
    source: "curated",
  },
  {
    id: "dhyan-chand",
    name: "Major Dhyan Chand National Stadium",
    city: "New Delhi",
    sport: "hockey",
    indoor: false,
    shape: "rect",
    capacity: 16200,
    field: { a: 56, b: 38 },
    tiers: tiers(0.6, 0.4),
    stands: sides("East Stand", "North Stand", "West Stand", "Main Stand", { "east-stand": [1], "west-stand": [1] }),
    gates: gates(4, { offset: 45, accessible: [3] }),
    source: "curated",
  },

  // Kabaddi
  {
    id: "thyagaraj",
    name: "Thyagaraj Sports Complex",
    city: "New Delhi",
    sport: "kabaddi",
    indoor: true,
    shape: "rect",
    capacity: 4500,
    field: { a: 14, b: 11 },
    tiers: [{ level: 1, share: 1, maxRows: 30 }],
    stands: sides("East Stand", "North Stand", "West Stand", "South Stand"),
    gates: gates(3, { offset: 90, accessible: [0] }),
    source: "curated",
  },
  {
    id: "gachibowli-indoor",
    name: "Gachibowli Indoor Stadium",
    city: "Hyderabad",
    sport: "kabaddi",
    indoor: true,
    shape: "rect",
    capacity: 5000,
    field: { a: 16, b: 12 },
    tiers: [{ level: 1, share: 1, maxRows: 30 }],
    stands: sides("East Stand", "North Stand", "West Stand", "South Stand"),
    gates: gates(4, { offset: 45, accessible: [0, 2] }),
    source: "curated",
  },

  // Badminton
  {
    id: "prakash-padukone",
    name: "Prakash Padukone Badminton Academy",
    city: "Bengaluru",
    sport: "badminton",
    indoor: true,
    shape: "rect",
    capacity: 2000,
    field: { a: 13, b: 9 },
    tiers: [{ level: 1, share: 1, maxRows: 20 }],
    stands: sides("East Gallery", "North Gallery", "West Gallery", "South Gallery"),
    gates: gates(2, { offset: 270, accessible: [0] }),
    source: "curated",
  },

  // Tennis
  {
    id: "rk-khanna",
    name: "R.K. Khanna Tennis Stadium",
    city: "New Delhi",
    sport: "tennis",
    indoor: false,
    shape: "rect",
    capacity: 5000,
    field: { a: 22, b: 14 },
    tiers: [{ level: 1, share: 1, maxRows: 30 }],
    stands: sides("East Stand", "North Stand", "West Stand", "Centre Court Pavilion"),
    gates: gates(3, { offset: 270, accessible: [0] }),
    source: "curated",
  },
  {
    id: "sdat-chennai",
    name: "SDAT Tennis Stadium",
    city: "Chennai",
    sport: "tennis",
    indoor: false,
    shape: "rect",
    capacity: 6000,
    field: { a: 22, b: 14 },
    tiers: tiers(0.7, 0.3),
    stands: sides("East Stand", "North Stand", "West Stand", "Main Stand", { "north-stand": [1], "east-stand": [1], "west-stand": [1] }),
    gates: gates(3, { offset: 270, accessible: [0] }),
    source: "curated",
  },
];

// ── Generated venues ───────────────────────────────────────────────────────

const SPORT_DEFAULTS: Record<VenueSport, { shape: BowlShape; indoor: boolean; field: { a: number; b: number } }> = {
  cricket: { shape: "oval", indoor: false, field: { a: 76, b: 72 } },
  football: { shape: "rect", indoor: false, field: { a: 62, b: 44 } },
  hockey: { shape: "rect", indoor: false, field: { a: 55, b: 37 } },
  kabaddi: { shape: "rect", indoor: true, field: { a: 14, b: 11 } },
  badminton: { shape: "rect", indoor: true, field: { a: 13, b: 9 } },
  tennis: { shape: "rect", indoor: false, field: { a: 22, b: 14 } },
};

export function toVenueSport(name: string | null | undefined): VenueSport {
  const key = (name ?? "").toLowerCase();
  return (Object.keys(SPORT_DEFAULTS) as VenueSport[]).find((s) => key.includes(s)) ?? "cricket";
}

/** Layout for a stadium with no curated spec, built from its sport and capacity */
export function genericSpec(input: { id: string; name: string; city: string; sport: VenueSport; capacity: number }): VenueSpec {
  const d = SPORT_DEFAULTS[input.sport];
  const capacity = Math.max(500, input.capacity || 10000);
  const tierShares = capacity > 50000 ? [0.45, 0.33, 0.22] : capacity > 15000 ? [0.6, 0.4] : [1];
  const gateCount = Math.min(12, Math.max(2, Math.round(capacity / 6000)));
  const stands =
    d.shape === "rect"
      ? sides("East Stand", "North Stand", "West Stand", "South Stand")
      : ring([
          ["north", "North Stand"],
          ["west", "West Stand"],
          ["south", "South Stand"],
          ["east", "East Stand"],
        ], 45);
  return {
    id: input.id,
    name: input.name,
    city: input.city,
    sport: input.sport,
    indoor: d.indoor,
    shape: d.shape,
    capacity,
    field: d.field,
    tiers: tiers(...tierShares),
    stands,
    gates: gates(gateCount, { offset: 360 / gateCount / 2, accessible: [0, Math.floor(gateCount / 2)] }),
    source: "generated",
  };
}

export function findCuratedSpec(idOrName: string): VenueSpec | null {
  const key = slug(idOrName);
  return (
    VENUES.find((v) => v.id === key || v.aliases?.includes(key)) ??
    VENUES.find((v) => slug(v.name) === key) ??
    null
  );
}

export function allCuratedVenues() {
  return VENUES;
}

// ── Facilities ─────────────────────────────────────────────────────────────

/**
 * Indicative facilities around the concourse (food, restrooms, first aid,
 * water, merchandise) and parking outside the gates.
 */
export function facilitiesFor(spec: VenueSpec): FacilitySpec[] {
  if (spec.facilities) return spec.facilities;
  const small = spec.capacity < 8000;
  const count = small ? 4 : spec.capacity < 40000 ? 8 : 12;
  const list: FacilitySpec[] = [];
  for (let i = 0; i < count; i++) {
    const angle = norm(spec.gates[0].angle + 360 * ((i + 0.5) / count));
    list.push({ id: `food-${i + 1}`, type: "food", label: `Food Court ${i + 1}`, angle, zone: "concourse" });
    list.push({ id: `wc-${i + 1}`, type: "restroom", label: `Restrooms ${i + 1}`, angle: norm(angle + 180 / count), zone: "concourse" });
  }
  const firstAid = small ? 1 : 2;
  for (let i = 0; i < firstAid; i++) {
    list.push({ id: `aid-${i + 1}`, type: "firstaid", label: `First Aid ${i + 1}`, angle: norm(spec.gates[0].angle + 90 + 180 * i), zone: "concourse" });
  }
  list.push({ id: "water-1", type: "water", label: "Drinking Water", angle: norm(spec.gates[0].angle + 30), zone: "concourse" });
  list.push({ id: "merch-1", type: "merch", label: "Official Merchandise", angle: norm(spec.gates[0].angle + 12), zone: "concourse" });
  list.push({ id: "atm-1", type: "atm", label: "ATM", angle: norm(spec.gates[0].angle - 12), zone: "concourse" });
  spec.gates.forEach((g, i) => {
    if (i % 2 === 0) list.push({ id: `park-${i + 1}`, type: "parking", label: `Parking near ${g.name}`, angle: g.angle, zone: "outside" });
  });
  return list;
}
