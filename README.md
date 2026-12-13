# WhyMove Agent

**Ask why a Solana token moved — get a memo where every number is traceable.**

Live: https://whymove-agent.vercel.app

Paste a ticker or a Solana mint address. The agent resolves the token, pulls
CoinGecko market data and onchain DEX pools, checks mint/freeze authority
directly on Solana mainnet, compares the move against the Solana-ecosystem
median, and writes a grounded due-diligence memo with a transparent risk
score. It can also investigate the biggest trending mover on its own and
watch a token with 60-second rescans. Read-only — it never asks for a
signature and never trades.

Built for the Long Tail hackathon, AI Agents track (CoinGecko × Superteam).

![WhyMove Agent](docs/screenshot-1.png)
![Memo and grounded findings](docs/screenshot-2.png)
![Pools, watch log and trending](docs/screenshot-3.png)

## Run it

```bash
npm install
npm run dev     # local dev
npm run build   # production build (tsc + vite)
```

No API key is required: the app runs keyless on the CoinGecko public API.
Copy `.env.example` to `.env` only if you want to add a CoinGecko Demo/Pro
key to raise rate limits. Never commit a real key.

## How Coingecko API is used

CoinGecko is the core data layer; the memo is impossible without it:

- `GET /search` + `GET /coins/{id}` — resolve a ticker to a coin and its
  Solana mint (`platforms.solana`).
- `GET /coins/markets?ids=…&price_change_percentage=1h,24h,7d&sparkline=true`
  — price, market cap, rank, volume, 1h/24h/7d moves, ATH distance, 7d sparkline.
- `GET /coins/markets?category=solana-ecosystem` — ecosystem median 24h move
  (the benchmark that separates token-specific moves from market beta) and
  the comparables table.
- Onchain pools: `GET /onchain/networks/solana/trending_pools` and
  `GET /onchain/networks/solana/tokens/{mint}/pools` — DEX, liquidity,
  volume, buy/sell counts, pool age. When the public tier answers 401/429
  on onchain endpoints, the agent falls back to GeckoTerminal (CoinGecko's
  onchain API, same response shape) so the demo never dies keyless.
- Token identity for raw mints via onchain token info.

Every figure in the UI is attributed to CoinGecko API, and the agent trace
shows each step with its source endpoint. Unknown values render as unknown —
nothing is fabricated.

## How Solana is used

- Solana mainnet JSON-RPC `getAccountInfo` (jsonParsed) on the mint account:
  mint authority, freeze authority, decimals and supply — the security flags
  in the memo come straight from chain state.
- Solana DEX pool activity (Orca, Raydium, …) for liquidity, order flow and
  pool-age risk.
- Mint-address input is validated as a Solana address; ticker input resolves
  to its Solana mint through CoinGecko platforms.

## The agent

`src/lib/agent.ts` is the whole agent: resolve → market → pools → onchain
security → ecosystem context → memo. Findings are rule-based over live
figures (relative move vs ecosystem median, volume/liquidity turnover,
buy/sell imbalance, pool age, authority flags, sub-$100M long-tail flag),
and the 0–100 risk score is transparent arithmetic over the same inputs —
no black box, no invented numbers. Watch mode rescans every 60 seconds and
logs price drift; "Investigate biggest mover" scans trending pools and
investigates the largest 24h mover autonomously.

## Stack

React + Vite + TypeScript, no backend, deployed on Vercel. Design: glass
HUD dashboard (ui-ux-pro-max design system, hallmark floor, better-motion
timings), futuristic neon on near-black, reduced-motion respected.
