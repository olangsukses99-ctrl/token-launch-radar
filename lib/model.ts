// Token Launch Radar model.
// Pure functions only: no network, no randomness, no wall-clock reads.
// The snapshot's own as_of date is the only "now" the model ever uses.
//
// A protocol is pre-token when the snapshot records no token for it:
// no market cap, no CoinGecko id, no symbol. The board covers every
// watchlist slug (the floor, never a ceiling) and adds pre-token
// protocols below the floor: the early rows the radar exists to find.
//
// Implied value = tvl_usd x peer multiple x growth factor x maturity
// factor x breadth factor, where the peer multiple is the median
// mcap/TVL of tokenised protocols in the same category, computed from
// this snapshot itself (clamped), never a hand-kept list.

export interface Protocol {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null; // per cent
  mcap_usd: number | null;
  listed_at: string | null; // ISO date
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  tvl_usd: number;
  category: string;
  chains: string[];
  primary_chain: string;
  change_7d: number | null;
  age_days: number | null;
  peer_multiple: number;
  segment: "watchlist" | "early";
  farm_steps: string[];
}

const BOARD_TARGET = 220;

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error("snapshot.json does not have the expected {protocols, watchlist} shape");
  }
  return raw;
}

export function isPreToken(p: Protocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

// Median mcap/TVL of tokenised peers per category, from the snapshot.
export function peerMultiples(protocols: Protocol[]): Map<string, number> {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (p.tvl_usd > 0 && p.mcap_usd !== null && p.mcap_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      if (ratio > 0.02 && ratio < 50) {
        const list = byCat.get(p.category) ?? [];
        list.push(ratio);
        byCat.set(p.category, list);
        all.push(ratio);
      }
    }
  }
  const globalMedian = all.length ? median(all) : 0.8;
  const out = new Map<string, number>();
  for (const [cat, xs] of byCat) out.set(cat, clamp(median(xs), 0.2, 3.0));
  out.set("__global__", clamp(globalMedian, 0.2, 3.0));
  return out;
}

function money(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(v >= 100_000_000 ? 0 : 1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

function farmSteps(p: Protocol, implied: number): string[] {
  const cat = (p.category || "protocol").toLowerCase();
  const chain = p.chains[0] || "its main chain";
  const stake = p.tvl_usd >= 200_000_000 ? "$1,000-$5,000" : p.tvl_usd >= 50_000_000 ? "$250-$1,000" : "$50-$250";
  const weeks = p.tvl_usd >= 100_000_000 ? "8-16 weeks" : "4-10 weeks";
  const steps = [
    `Open ${p.name} on ${chain} and connect a fresh wallet; a clean wallet avoids sybil clustering with older farm wallets and costs only gas (about $1-$10 on most chains).`,
    `Deposit ${stake} into the core ${cat} product and keep the position active; consistency over ${weeks} matters more than size for snapshot-based allocations.`,
    `Use one advanced feature weekly (a second market, a longer lock, or a cross-chain route) so the wallet shows real product depth, not a single parked deposit.`,
    `Hold any receipt or points balance untouched until an official token announcement; moving early is the most common way farmers lose eligibility.`,
    `Risk check: the ${money(implied)} implied launch value is a model estimate, not a promise; cap total exposure at what you can leave locked for 3-6 months.`,
  ];
  if (p.chains.length > 1) {
    steps.splice(3, 0, `Repeat a small position on a second chain (${p.chains[1]}); multichain usage has historically been a separate multiplier in launch allocations.`);
  }
  return steps.map((s) => s.slice(0, 600));
}

export interface Radar {
  as_of: string;
  watchlist_size: number;
  early_size: number;
  rows: BoardRow[];
}

export function buildRadar(snapshot: Snapshot): Radar {
  const multiples = peerMultiples(snapshot.protocols);
  const globalMultiple = multiples.get("__global__") ?? 0.8;
  const asOfMs = Date.parse(snapshot.as_of);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watch = new Set(snapshot.watchlist);

  const score = (p: Protocol): BoardRow => {
    const multiple = multiples.get(p.category) ?? globalMultiple;
    const growthPct = p.change_7d === null ? 0 : clamp(p.change_7d, -60, 120);
    const growthFactor = clamp(1 + (growthPct / 100) * 0.5, 0.7, 1.6);
    let ageDays: number | null = null;
    let maturity = 1;
    if (p.listed_at) {
      const listedMs = Date.parse(p.listed_at);
      if (Number.isFinite(listedMs) && Number.isFinite(asOfMs)) {
        ageDays = Math.max(0, Math.round((asOfMs - listedMs) / 86_400_000));
        maturity = clamp(0.7 + (ageDays / 365.25) * 0.15, 0.7, 1.6);
      }
    }
    const breadth = clamp(1 + 0.05 * Math.max(0, p.chains.length - 1), 1, 1.3);
    const implied = Math.round(p.tvl_usd * multiple * growthFactor * maturity * breadth);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: Math.max(1, implied),
      tvl_usd: Math.round(p.tvl_usd),
      category: p.category,
      chains: p.chains,
      primary_chain: p.chains[0] || "",
      change_7d: p.change_7d,
      age_days: ageDays,
      peer_multiple: Math.round(multiple * 100) / 100,
      segment: watch.has(p.slug) ? "watchlist" : "early",
      farm_steps: farmSteps(p, implied),
    };
  };

  const watchlistRows = snapshot.watchlist
    .map((slug) => bySlug.get(slug))
    .filter((p): p is Protocol => p !== undefined)
    .map(score);
  const chosen = new Set(watchlistRows.map((r) => r.slug));
  const earlyRows = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isPreToken(p) && p.tvl_usd < snapshot.floor_usd)
    .map(score)
    .sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, Math.max(0, BOARD_TARGET - watchlistRows.length));

  const rows = [...watchlistRows, ...earlyRows].sort(
    (a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1),
  );
  rows.forEach((r, i) => {
    r.rank = i + 1;
    if (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) {
      r.implied_value_usd = rows[i - 1].implied_value_usd;
    }
  });

  return { as_of: snapshot.as_of, watchlist_size: watchlistRows.length, early_size: earlyRows.length, rows };
}

// The gate's shape, checked before anything is written: null = fine.
export function boardIssue(rows: BoardRow[], snapshot: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board has ${rows.length} rows, outside 100-4000`;
  const slugs = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.rank !== i + 1) return `row ${i}: rank is ${r.rank}, expected ${i + 1}`;
    if (slugs.has(r.slug)) return `duplicate slug ${r.slug}`;
    slugs.add(r.slug);
    if (!(r.implied_value_usd > 0)) return `${r.slug}: implied value is not positive`;
    if (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) return `${r.slug}: implied value rises with rank`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug}: ${r.farm_steps.length} farm steps, outside 3-12`;
    for (const s of r.farm_steps) {
      if (s.length < 20 || s.length > 600) return `${r.slug}: a farm step is ${s.length} characters, outside 20-600`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!slugs.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  return null;
}

export function dataScript(radar: Radar): string {
  return `window.RADAR_DATA = ${JSON.stringify({ as_of: radar.as_of, watchlist_size: radar.watchlist_size, rows: radar.rows })};\n`;
}
