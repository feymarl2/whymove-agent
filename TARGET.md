# Target lock — Long Tail: AI Agents with Coingecko Data

Source (primary, read in full 2026-12-13 12:54 WIB):
https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/

## Verified terms
- Prizes VERIFIED: 1st $3,000 USDC + 1-yr Lite plan; 2nd $2,000 + Lite;
  3rd $1,250 + Lite; 4th–5th Analyst plan only (no cash).
- Deadline: 15 Dec 2026 23:59 UTC = 16 Dec 06:59 WIB (per listing header /
  prior verified check); results 22 Dec.
- Worldwide; CoinGecko regional eligibility applies. Indonesia: VERIFIED
  eligible in the Analytics-track check of the same hackathon.
- One project, one track; a team may enter several tracks with DIFFERENT
  projects and win once per track (FAQ, explicit). LongTail Lens is in
  Analytics; WhyMove Agent is a different product (token-level agent vs
  wallet-level report).
- CoinGecko API data must be core. Project must use Solana (onchain data /
  wallet / program). Never commit API keys; fabricated results = out.
- Analyst key claim closed 12 Dec 23:59 UTC → build keyless on the public
  API (verified HTTP 200 2026-12-13: /search, /coins/markets, onchain pools
  via GeckoTerminal fallback, Solana RPC getAccountInfo).

## What judges look for (verbatim criteria → how this build answers)
1. Usefulness — "Would someone use it next week?" → one-click answer to
   "why did this token move / is it safe to touch?" for any Solana token.
2. Coingecko data at work — /search, /coins/markets (price, mcap, 1h/24h/7d,
   sparkline, solana-ecosystem category median + comparables), onchain
   trending pools + per-token pools. Every memo figure cites its source.
3. Execution — live app + public repo + README a judge can run from.
4. Solana integration — mainnet RPC mint/freeze authority + supply check,
   Solana DEX pools, mint resolution. Read-only, never signs.
5. Design and demo — futuristic glass HUD, agent trace visible, 32s video.
Track lens: "does it act reliably on its own, and are its answers grounded?"
→ Investigate-biggest-mover auto-scan, 60s watch mode with log, step trace
with sources, unknown values shown as unknown (never faked).

## Submit checklist (official "What to submit")
- [ ] Live app link
- [ ] Public GitHub repo
- [ ] Demo video ≤3 min (YouTube/Loom/X, public)
- [ ] README: setup + .env.example, "How Coingecko API is used",
      "How Solana is used", 2–4 screenshots
- [ ] CoinGecko attribution wherever data is shown
Not considered: slides/mock-ups, mention-only CoinGecko, reskin of a
template/recipe, leaked keys, fabricated results, same project in 2 tracks.
