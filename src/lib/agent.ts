// WhyMove Agent — grounded Solana token move-explainer + due-diligence agent.
// Every figure in the memo comes from a live source below; nothing is invented.
// CoinGecko public API runs keyless (verified 2026-12-13). An optional key
// only raises limits and is read from env, never committed.
const KEY = (import.meta.env.VITE_COINGECKO_API_KEY as string | undefined) || '';
const PLAN = (import.meta.env.VITE_COINGECKO_PLAN as string | undefined) || 'demo';
const CG = PLAN === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
const GT = 'https://api.geckoterminal.com/api/v2'; // CoinGecko's onchain API
const RPC = 'https://api.mainnet-beta.solana.com';

const num = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) ? n : null; };

async function getJson<T>(url: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (url.startsWith(CG) && KEY) headers[PLAN === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = KEY;
  const cacheKey = 'wm:' + url;
  try {
    const hit = localStorage.getItem(cacheKey);
    if (hit) { const { t, v } = JSON.parse(hit); if (Date.now() - t < 3 * 60_000) return v as T; }
  } catch { /* ignore */ }
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  const v = (await res.json()) as T;
  try { localStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), v })); } catch { /* ignore */ }
  return v;
}

export const isMint = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());

export interface Pool {
  name: string; address: string; dex: string; priceUsd: number | null; fdv: number | null;
  reserve: number | null; vol24: number | null; change24: number | null; change1h: number | null;
  buys24: number; sells24: number; createdAt: string | null; baseMint: string | null;
}
interface PoolResp { data?: Array<{ attributes?: Record<string, unknown>; relationships?: { base_token?: { data?: { id?: string } }; dex?: { data?: { id?: string } } } }> }
function parsePools(r: PoolResp): Pool[] {
  return (r.data ?? []).map((d) => {
    const a = d.attributes ?? {};
    const tx = (a.transactions as { h24?: { buys?: number; sells?: number } } | undefined)?.h24;
    const vol = (a.volume_usd as { h24?: string } | undefined)?.h24;
    const chg = a.price_change_percentage as { h24?: string; h1?: string } | undefined;
    const baseId = d.relationships?.base_token?.data?.id ?? '';
    return {
      name: String(a.name ?? '—'), address: String(a.address ?? ''),
      dex: d.relationships?.dex?.data?.id ?? 'dex',
      priceUsd: num(a.base_token_price_usd), fdv: num(a.fdv_usd),
      reserve: num(a.reserve_in_usd), vol24: num(vol),
      change24: num(chg?.h24), change1h: num(chg?.h1),
      buys24: tx?.buys ?? 0, sells24: tx?.sells ?? 0,
      createdAt: (a.pool_created_at as string) ?? null,
      baseMint: baseId.startsWith('solana_') ? baseId.slice(7) : null,
    };
  });
}
// CoinGecko onchain first; GeckoTerminal (same shape) keyless fallback when
// the public tier answers 401/429 on onchain endpoints (observed 2026-12-13).
async function onchain(path: string): Promise<Pool[]> {
  try { return parsePools(await getJson<PoolResp>(`${CG}/onchain${path}`)); }
  catch { return parsePools(await getJson<PoolResp>(`${GT}${path}`)); }
}
export const fetchTrendingPools = () => onchain('/networks/solana/trending_pools?page=1');
export const fetchTokenPools = (mint: string) => onchain(`/networks/solana/tokens/${mint}/pools?page=1`);

export interface EcoCoin { id: string; symbol: string; name: string; price: number; mcap: number | null; change24: number | null; volume: number | null }
export async function fetchEcosystem(): Promise<EcoCoin[]> {
  const r = await getJson<Array<Record<string, unknown>>>(
    `${CG}/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=25&page=1&price_change_percentage=24h`);
  return r.map((c) => ({ id: String(c.id), symbol: String(c.symbol).toUpperCase(), name: String(c.name),
    price: num(c.current_price) ?? 0, mcap: num(c.market_cap),
    change24: num(c.price_change_percentage_24h), volume: num(c.total_volume) }));
}

export interface Market {
  id: string; symbol: string; name: string; image: string; price: number; mcap: number | null;
  rank: number | null; volume: number | null; ch1h: number | null; ch24: number | null; ch7d: number | null;
  athChange: number | null; spark: number[];
}
async function fetchMarket(id: string): Promise<Market | null> {
  const r = await getJson<Array<Record<string, unknown>>>(
    `${CG}/coins/markets?vs_currency=usd&ids=${encodeURIComponent(id)}&price_change_percentage=1h,24h,7d&sparkline=true`);
  const c = r[0]; if (!c) return null;
  const spark = ((c.sparkline_in_7d as { price?: number[] } | undefined)?.price ?? []).filter((n) => Number.isFinite(n));
  return { id: String(c.id), symbol: String(c.symbol).toUpperCase(), name: String(c.name),
    image: String(c.image ?? ''), price: num(c.current_price) ?? 0, mcap: num(c.market_cap),
    rank: num(c.market_cap_rank), volume: num(c.total_volume),
    ch1h: num(c.price_change_percentage_1h_in_currency), ch24: num(c.price_change_percentage_24h_in_currency),
    ch7d: num(c.price_change_percentage_7d_in_currency), athChange: num(c.ath_change_percentage), spark };
}

interface Resolved { id: string | null; mint: string | null; name: string; symbol: string }
async function resolveTicker(q: string): Promise<Resolved> {
  const s = await getJson<{ coins?: Array<{ id: string; name: string; symbol: string }> }>(
    `${CG}/search?query=${encodeURIComponent(q)}`);
  const coins = s.coins ?? [];
  const hit = coins.find((c) => c.symbol.toLowerCase() === q.toLowerCase()) ?? coins[0];
  if (!hit) throw new Error(`CoinGecko search found nothing for "${q}". Try a mint address.`);
  let mint: string | null = null;
  try {
    const d = await getJson<{ platforms?: Record<string, string> }>(
      `${CG}/coins/${hit.id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`);
    mint = d.platforms?.solana || null;
  } catch { /* market-only memo still works */ }
  return { id: hit.id, mint, name: hit.name, symbol: hit.symbol.toUpperCase() };
}

export interface MintSecurity { decimals: number | null; supply: string | null; mintAuthority: string | null; freezeAuthority: string | null; owner: string | null }
async function fetchMintSecurity(mint: string): Promise<MintSecurity | null> {
  try {
    const res = await fetch(RPC, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [mint, { encoding: 'jsonParsed' }] }) });
    const j = await res.json();
    const v = j?.result?.value; const info = v?.data?.parsed?.info;
    if (!v || !info) return null;
    return { decimals: num(info.decimals), supply: info.supply ?? null,
      mintAuthority: info.mintAuthority ?? null, freezeAuthority: info.freezeAuthority ?? null,
      owner: v.owner ?? null };
  } catch { return null; }
}

async function fetchTokenInfo(mint: string): Promise<{ name: string; symbol: string; image: string } | null> {
  try {
    const r = await getJson<{ data?: { attributes?: Record<string, unknown> } }>(`${GT}/networks/solana/tokens/${mint}/info`);
    const a = r.data?.attributes; if (!a) return null;
    return { name: String(a.name ?? ''), symbol: String(a.symbol ?? '').toUpperCase(), image: String(a.image_url ?? '') };
  } catch { return null; }
}

export interface Step { label: string; detail: string; source: string }
export interface Memo {
  name: string; symbol: string; image: string; mint: string | null; coinId: string | null;
  price: number | null; mcap: number | null; fdv: number | null; volume24: number | null;
  ch1h: number | null; ch24: number | null; ch7d: number | null; spark: number[];
  pools: Pool[]; totalLiquidity: number; buys24: number; sells24: number;
  security: MintSecurity | null; ecoMedian24: number | null; solCh24: number | null;
  comparables: EcoCoin[]; steps: Step[]; findings: string[]; risks: string[];
  verdict: string; riskScore: number; at: number;
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
export const pct = (n: number | null, d = 1) => n === null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(d)}%`;
export const usd = (n: number | null | undefined, d = 2) => n === null || n === undefined || Number.isNaN(n) ? '—'
  : n !== 0 && Math.abs(n) < 0.01 ? '$' + n.toPrecision(3)
  : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d });
export const compact = (n: number | null) => n === null ? '—'
  : Math.abs(n) >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : Math.abs(n) >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M'
  : Math.abs(n) >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : usd(n, 0);

/** The agent run: resolve → market → pools → onchain security → context → memo. */
export async function runAgent(query: string, onStep: (s: Step) => void): Promise<Memo> {
  const q = query.trim();
  const steps: Step[] = [];
  const step = (label: string, detail: string, source: string) => { const s = { label, detail, source }; steps.push(s); onStep(s); };

  let resolved: Resolved;
  if (isMint(q)) {
    step('Resolve', `Mint address detected: ${q.slice(0, 6)}…${q.slice(-4)}`, 'input');
    const info = await fetchTokenInfo(q);
    resolved = { id: null, mint: q, name: info?.name || 'Unknown token', symbol: info?.symbol || '???' };
    step('Identify', info ? `${info.name} (${info.symbol})` : 'No token metadata returned — pools will identify it', 'CoinGecko onchain token info');
    var image = info?.image || '';
  } else {
    step('Resolve', `Searching CoinGecko for "${q}"…`, 'CoinGecko /search');
    resolved = await resolveTicker(q);
    step('Identify', `${resolved.name} (${resolved.symbol})${resolved.mint ? ` · Solana mint ${resolved.mint.slice(0, 6)}…${resolved.mint.slice(-4)}` : ' · no Solana mint listed'}`, 'CoinGecko /search + /coins/{id} platforms');
    var image = '';
  }

  const [market, pools, security, eco] = await Promise.all([
    resolved.id ? fetchMarket(resolved.id).catch(() => null) : Promise.resolve(null),
    resolved.mint ? fetchTokenPools(resolved.mint).catch(() => [] as Pool[]) : Promise.resolve([] as Pool[]),
    resolved.mint ? fetchMintSecurity(resolved.mint) : Promise.resolve(null),
    fetchEcosystem().catch(() => [] as EcoCoin[]),
  ]);
  if (market) step('Market', `${market.symbol} ${usd(market.price)} · 1h ${pct(market.ch1h)} · 24h ${pct(market.ch24)} · 7d ${pct(market.ch7d)} · mcap ${compact(market.mcap)}`, 'CoinGecko /coins/markets');
  if (resolved.mint) step('Pools', pools.length ? `${pools.length} Solana pools · top: ${pools[0].name} on ${pools[0].dex}` : 'No pools returned', 'CoinGecko onchain pools');
  if (security) step('Onchain security', `mint authority ${security.mintAuthority ? 'STILL LIVE' : 'revoked'} · freeze authority ${security.freezeAuthority ? 'STILL LIVE' : 'revoked'} · decimals ${security.decimals ?? '—'}`, 'Solana mainnet RPC getAccountInfo');
  const ecoMedian24 = median(eco.map((c) => c.change24).filter((n): n is number => n !== null));
  const sol = eco.find((c) => c.id === 'solana') ?? null;
  if (eco.length) step('Context', `Solana-ecosystem median 24h ${pct(ecoMedian24)} across ${eco.length} coins${sol ? ` · SOL ${pct(sol.change24)}` : ''}`, 'CoinGecko /coins/markets?category=solana-ecosystem');

  const topPool = pools[0] ?? null;
  const price = market?.price ?? topPool?.priceUsd ?? null;
  const ch24 = market?.ch24 ?? topPool?.change24 ?? null;
  const ch1h = market?.ch1h ?? topPool?.change1h ?? null;
  const volume24 = market?.volume ?? (pools.reduce((s, p) => s + (p.vol24 ?? 0), 0) || null);
  const totalLiquidity = pools.reduce((s, p) => s + (p.reserve ?? 0), 0);
  const buys24 = pools.reduce((s, p) => s + p.buys24, 0);
  const sells24 = pools.reduce((s, p) => s + p.sells24, 0);
  const fdv = topPool?.fdv ?? null;
  const mcap = market?.mcap ?? fdv;

  // --- grounded findings: each sentence carries its numbers ---
  const findings: string[] = []; const risks: string[] = [];
  if (ch24 !== null && ecoMedian24 !== null) {
    const rel = ch24 - ecoMedian24;
    findings.push(Math.abs(rel) < 2
      ? `Moved with the market: 24h ${pct(ch24)} vs Solana-ecosystem median ${pct(ecoMedian24)} — no token-specific shock in the data.`
      : rel > 0
        ? `Outperformed its ecosystem by ${rel.toFixed(1)} pts in 24h (${pct(ch24)} vs median ${pct(ecoMedian24)}) — the move is token-specific, not just beta.`
        : `Underperformed its ecosystem by ${Math.abs(rel).toFixed(1)} pts in 24h (${pct(ch24)} vs median ${pct(ecoMedian24)}) — weakness is token-specific.`);
  }
  if (ch1h !== null && Math.abs(ch1h) >= 3)
    findings.push(`Momentum is live: ${pct(ch1h)} in the last hour alone.`);
  if (volume24 !== null && totalLiquidity > 0) {
    const turn = volume24 / totalLiquidity;
    findings.push(`24h volume ${compact(volume24)} is ${turn.toFixed(2)}× total pool liquidity ${compact(totalLiquidity)} — ${turn > 1 ? 'heavy turnover, price discovery is active' : turn > 0.25 ? 'healthy turnover' : 'quiet trading relative to liquidity'}.`);
    if (turn > 3) risks.push(`Volume/liquidity ${turn.toFixed(1)}× is extreme — thin books exaggerate moves and slippage.`);
  }
  if (buys24 + sells24 > 0) {
    const buyShare = buys24 / (buys24 + sells24) * 100;
    findings.push(`Order flow: ${buys24.toLocaleString()} buys vs ${sells24.toLocaleString()} sells in 24h (${buyShare.toFixed(0)}% buys) across ${pools.length} pools.`);
    if (buyShare > 65 && (ch24 ?? 0) > 10) risks.push('Buy-heavy flow into a sharp rise — late entries chase; check pool depth before sizing.');
    if (buyShare < 35) risks.push('Sell-heavy flow — distribution pressure in the last 24h.');
  }
  if (topPool?.createdAt) {
    const ageDays = (Date.now() - new Date(topPool.createdAt).getTime()) / 86_400_000;
    findings.push(`Top pool ${topPool.name} (${topPool.dex}) is ${ageDays < 1 ? 'under a day' : ageDays.toFixed(0) + ' days'} old with ${compact(topPool.reserve)} liquidity.`);
    if (ageDays < 7) risks.push('Top pool is under a week old — new-pool risk: liquidity can vanish fast.');
  }
  if (totalLiquidity > 0 && totalLiquidity < 50_000) risks.push(`Total liquidity only ${compact(totalLiquidity)} — a single wallet can move this price.`);
  if (security?.mintAuthority) risks.push('Mint authority is STILL LIVE onchain — supply can be inflated by the authority holder.');
  if (security?.freezeAuthority) risks.push('Freeze authority is STILL LIVE onchain — token accounts can be frozen.');
  if (security && !security.mintAuthority && !security.freezeAuthority)
    findings.push('Both mint and freeze authorities are revoked onchain — supply is fixed and accounts cannot be frozen.');
  if (mcap !== null && mcap < 100_000_000) risks.push(`Market cap ${compact(mcap)} is long-tail territory (sub-$100M) — volatility and exit risk are structurally higher.`);
  if (market?.athChange !== null && market?.athChange !== undefined)
    findings.push(`Trading ${pct(market.athChange)} from its all-time high (CoinGecko).`);

  // --- risk score 0 (calm) .. 100 (danger), transparent rules ---
  let risk = 20;
  if (security?.mintAuthority) risk += 25;
  if (security?.freezeAuthority) risk += 15;
  if (totalLiquidity > 0 && totalLiquidity < 50_000) risk += 20; else if (totalLiquidity < 500_000) risk += 8;
  if (mcap !== null && mcap < 10_000_000) risk += 15; else if (mcap !== null && mcap < 100_000_000) risk += 7;
  if (ch24 !== null && Math.abs(ch24) > 30) risk += 10; else if (ch24 !== null && Math.abs(ch24) > 15) risk += 5;
  if (!pools.length) risk += 10;
  risk = Math.min(100, risk);
  const verdict = risk >= 65 ? 'HIGH RISK — the data says size like it can go to zero.'
    : risk >= 40 ? 'ELEVATED RISK — tradable only with eyes open and small size.'
    : risk >= 25 ? 'MODERATE — normal long-tail caution applies.'
    : 'RELATIVELY CALM — deep liquidity, authorities revoked, no red flags in the data.';
  step('Verdict', `${verdict} (risk ${risk}/100)`, 'agent rules over the figures above');

  const comparables = eco.filter((c) => c.id !== resolved.id).slice(0, 5);
  return {
    name: market?.name ?? resolved.name, symbol: market?.symbol ?? resolved.symbol,
    image: market?.image || image, mint: resolved.mint, coinId: resolved.id,
    price, mcap, fdv, volume24, ch1h, ch24, ch7d: market?.ch7d ?? null,
    spark: market?.spark ?? [], pools, totalLiquidity, buys24, sells24,
    security, ecoMedian24, solCh24: sol?.change24 ?? null, comparables,
    steps, findings, risks, verdict, riskScore: risk, at: Date.now(),
  };
}

export const PRESETS = [
  { label: 'BONK', query: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { label: 'WIF', query: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { label: 'JUP', query: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { label: 'POPCAT', query: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr' },
  { label: 'SOL', query: 'solana' },
];
