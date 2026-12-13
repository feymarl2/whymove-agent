import { useEffect, useRef, useState } from 'react';
import { runAgent, fetchTrendingPools, PRESETS, pct, usd, compact, type Memo, type Pool, type Step } from './lib/agent';

const cls = (n: number | null) => n === null ? '' : n >= 0 ? 'up' : 'down';

function Spark({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 560},${86 - ((v - min) / span) * 76}`).join(' ');
  const up = data[data.length - 1] >= data[0];
  return <svg viewBox="0 0 560 96" className="spark" role="img" aria-label="7 day price sparkline">
    <polyline points={pts} fill="none" stroke={up ? '#8be04e' : '#ff5c7a'} strokeWidth="2.5" />
  </svg>;
}

interface WatchEntry { at: number; symbol: string; price: number | null; ch24: number | null; risk: number; note: string }

export default function App() {
  const [q, setQ] = useState(PRESETS[0].query);
  const [memo, setMemo] = useState<Memo | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [trending, setTrending] = useState<Pool[]>([]);
  const [watching, setWatching] = useState(false);
  const [log, setLog] = useState<WatchEntry[]>([]);
  const [copied, setCopied] = useState(false);
  const lastPrice = useRef<number | null>(null);
  const queryRef = useRef(q); queryRef.current = q;

  async function analyze(query: string, fromWatch = false) {
    setBusy(true); setErr(''); setCopied(false);
    if (!fromWatch) setSteps([]);
    try {
      const m = await runAgent(query, (s) => { if (!fromWatch) setSteps((prev) => [...prev, s]); });
      setMemo(m);
      const prev = lastPrice.current;
      const delta = prev !== null && m.price !== null && prev > 0 ? (m.price / prev - 1) * 100 : null;
      lastPrice.current = m.price;
      setLog((l) => [{ at: m.at, symbol: m.symbol, price: m.price, ch24: m.ch24, risk: m.riskScore,
        note: delta === null ? 'baseline scan' : `moved ${pct(delta, 2)} since last scan` }, ...l].slice(0, 12));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }

  useEffect(() => { analyze(PRESETS[0].query); fetchTrendingPools().then(setTrending).catch(() => {}); }, []);
  useEffect(() => {
    if (!watching) return;
    const id = setInterval(() => analyze(queryRef.current, true), 60_000);
    return () => clearInterval(id);
  }, [watching]);

  const share = memo ? `WhyMove Agent memo — ${memo.name} (${memo.symbol})\nPrice ${usd(memo.price)} · 24h ${pct(memo.ch24)} vs Solana-ecosystem median ${pct(memo.ecoMedian24)}\nLiquidity ${compact(memo.totalLiquidity)} · buys/sells ${memo.buys24.toLocaleString()}/${memo.sells24.toLocaleString()} · risk ${memo.riskScore}/100\n${memo.verdict}\nData by @coingecko_api · Solana onchain` : '';

  return <main>
    <div className="bg" aria-hidden="true" />
    <header>
      <div className="kicker">Long Tail hackathon — AI Agents track</div>
      <h1>WhyMove <span>Agent</span></h1>
      <p>Ask why a Solana token moved. The agent gathers CoinGecko market data, onchain pools and mint-authority security from Solana mainnet, then writes a memo where every number is traceable. Read-only, never signs.</p>
    </header>

    <section className="card">
      <div className="row">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ticker (BONK) or Solana mint address…"
          aria-label="Ticker or mint address" onKeyDown={(e) => e.key === 'Enter' && analyze(q)} />
        <button onClick={() => analyze(q)} disabled={busy}>{busy ? 'Agent working…' : 'Run agent'}</button>
        <button className="watch" disabled={busy || !trending.length} onClick={() => {
          const mover = [...trending].filter((t) => t.baseMint && t.change24 !== null)
            .sort((a, b) => Math.abs(b.change24!) - Math.abs(a.change24!))[0];
          if (mover?.baseMint) { setQ(mover.baseMint); analyze(mover.baseMint); }
        }}>⚡ Investigate biggest mover</button>
        <button className={watching ? 'watch on' : 'watch'} onClick={() => setWatching(!watching)}>
          {watching ? '■ Watching (60s)' : '▶ Watch mode'}
        </button>
      </div>
      <div className="row chips">
        {PRESETS.map((p) => <button key={p.label} className="chip" onClick={() => { setQ(p.query); analyze(p.query); }}>{p.label}</button>)}
      </div>
      {err && <p className="down">{err}</p>}
      {steps.length > 0 && <ol className="trace">
        {steps.map((s, i) => <li key={i}><strong>{s.label}</strong> {s.detail} <em>— {s.source}</em></li>)}
      </ol>}
    </section>

    {memo && <section className="card">
      <div className="memo-head">
        {memo.image && <img src={memo.image} alt="" width={44} height={44} />}
        <div>
          <h2>{memo.name} <span className="sym">{memo.symbol}</span></h2>
          <p className="muted">{memo.mint ? `Mint ${memo.mint.slice(0, 6)}…${memo.mint.slice(-4)} · ` : ''}scanned {new Date(memo.at).toLocaleTimeString()}</p>
        </div>
        <div className="risk"><span>Risk</span><strong>{memo.riskScore}<small>/100</small></strong></div>
      </div>
      <p className="verdict">{memo.verdict}</p>
      <div className="grid">
        <div><span>Price</span><strong>{usd(memo.price)}</strong></div>
        <div><span>1h / 24h / 7d</span><strong><b className={cls(memo.ch1h)}>{pct(memo.ch1h)}</b> · <b className={cls(memo.ch24)}>{pct(memo.ch24)}</b> · <b className={cls(memo.ch7d)}>{pct(memo.ch7d)}</b></strong></div>
        <div><span>Market cap</span><strong>{compact(memo.mcap)}</strong></div>
        <div><span>Volume 24h</span><strong>{compact(memo.volume24)}</strong></div>
        <div><span>Pool liquidity</span><strong>{compact(memo.totalLiquidity)}</strong></div>
        <div><span>Buys / sells 24h</span><strong>{memo.buys24.toLocaleString()} / {memo.sells24.toLocaleString()}</strong></div>
        <div><span>Ecosystem median 24h</span><strong className={cls(memo.ecoMedian24)}>{pct(memo.ecoMedian24)}</strong></div>
        <div><span>Mint / freeze authority</span><strong>{memo.security ? `${memo.security.mintAuthority ? 'LIVE' : 'revoked'} / ${memo.security.freezeAuthority ? 'LIVE' : 'revoked'}` : '—'}</strong></div>
      </div>
      <Spark data={memo.spark} />
      <h3>Why it moved — grounded findings</h3>
      <ul className="findings">{memo.findings.map((f, i) => <li key={i}>{f}</li>)}</ul>
      {memo.risks.length > 0 && <><h3>Risk flags</h3>
        <ul className="risks">{memo.risks.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
      <div className="row">
        <button onClick={() => { navigator.clipboard.writeText(share); setCopied(true); }}>{copied ? 'Copied ✓' : 'Copy memo'}</button>
        {memo.mint && <a className="btnlink" href={`https://www.geckoterminal.com/solana/tokens/${memo.mint}`} target="_blank" rel="noreferrer">GeckoTerminal ↗</a>}
        {memo.coinId && <a className="btnlink" href={`https://www.coingecko.com/en/coins/${memo.coinId}`} target="_blank" rel="noreferrer">CoinGecko ↗</a>}
      </div>
      <p className="attr">Market data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a> · pools via CoinGecko onchain / GeckoTerminal · security via Solana mainnet RPC. Verdict and risk score are the agent's rules over that data, not financial advice.</p>
    </section>}

    {memo && memo.pools.length > 0 && <section className="card">
      <h2>Solana pools</h2>
      <div className="scroll"><table>
        <thead><tr><th>Pool</th><th>DEX</th><th>Price</th><th>24h</th><th>Volume</th><th>Liquidity</th><th>Buys/Sells</th></tr></thead>
        <tbody>{memo.pools.slice(0, 8).map((p) => <tr key={p.address}>
          <td><a href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer">{p.name}</a></td>
          <td>{p.dex}</td><td>{usd(p.priceUsd)}</td>
          <td className={cls(p.change24)}>{pct(p.change24)}</td>
          <td>{compact(p.vol24)}</td><td>{compact(p.reserve)}</td>
          <td>{p.buys24.toLocaleString()} / {p.sells24.toLocaleString()}</td></tr>)}</tbody>
      </table></div>
    </section>}

    {log.length > 0 && <section className="card">
      <h2>Agent watch log {watching && <span className="live">● live, rescans every 60s</span>}</h2>
      <ul className="log">{log.map((e, i) => <li key={i}>
        <span>{new Date(e.at).toLocaleTimeString()}</span> <strong>{e.symbol}</strong> {usd(e.price)} · 24h {pct(e.ch24)} · risk {e.risk}/100 · {e.note}
      </li>)}</ul>
    </section>}

    {trending.length > 0 && <section className="card">
      <h2>Trending Solana pools — tap to investigate</h2>
      <div className="scroll"><table>
        <thead><tr><th>Pool</th><th>24h</th><th>Volume</th><th>Liquidity</th><th></th></tr></thead>
        <tbody>{trending.slice(0, 10).map((p) => <tr key={p.address}>
          <td>{p.name}</td><td className={cls(p.change24)}>{pct(p.change24)}</td>
          <td>{compact(p.vol24)}</td><td>{compact(p.reserve)}</td>
          <td>{p.baseMint && <button className="chip" onClick={() => { setQ(p.baseMint!); analyze(p.baseMint!); }}>Why?</button>}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="attr">Data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a> (onchain trending pools)</p>
    </section>}

    {memo && memo.comparables.length > 0 && <section className="card">
      <h2>Solana-ecosystem comparables</h2>
      <div className="scroll"><table>
        <thead><tr><th>Coin</th><th>Price</th><th>24h</th><th>Market cap</th></tr></thead>
        <tbody>{memo.comparables.map((c) => <tr key={c.id}>
          <td>{c.name} <span className="sym">{c.symbol}</span></td><td>{usd(c.price)}</td>
          <td className={cls(c.change24)}>{pct(c.change24)}</td><td>{compact(c.mcap)}</td></tr>)}</tbody>
      </table></div>
      <p className="attr">Data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a> (solana-ecosystem category)</p>
    </section>}
  </main>;
}
