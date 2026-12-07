# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/olangsukses99-ctrl/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/olangsukses99-ctrl/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar over the sealed DefiLlama snapshot (758 protocols, as of 2026-11-14). It finds the protocols that record no token — no market cap, no CoinGecko id, no symbol — and ranks them by implied launch value: TVL × the median mcap/TVL of tokenised peers in the same category (computed from the snapshot itself), adjusted for 7-day growth, years live without a token, and multichain breadth. The board covers all 40 watchlist protocols plus 180 early pre-token protocols below the $50M floor, each with a concrete farm plan (amounts, time, risks). The static dashboard is sortable and filterable, with a detail view that shows the full model breakdown per protocol.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

This writes `board.json`, `data.js`, a copy of `dashboard/` and `screenshots/`, and `dossier.json` (built with the vendored `vendor/makefun-board.ts`) into `out/`. Node 22, standard library only, no network; the same snapshot always produces byte-identical output.

---

<sub>Entered on [make.fun](https://make.fun/?ref=f7bbn3w1&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
