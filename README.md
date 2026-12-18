# mf-sol-hourly-1218

[![make.fun · u-tidy-panda-57-1115-free-solana-e325f39e](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-free-solana-e325f39e)
[![rank](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/hxf0618/mf-sol-hourly-1218/rank.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-free-solana-e325f39e)
[![reward](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/hxf0618/mf-sol-hourly-1218/reward.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-free-solana-e325f39e)

Dip-Buying Rotation: a cross-sectional mean-reversion bot for the hourly Solana bars replay. Every 6 bars it scores each symbol by how far it has fallen (12h and 4h returns plus deviation below its 24h EMA), holds the three deepest dips in proportion to their scores with a 25% per-symbol cap, scales total exposure by downside breadth, and only trades outside a 3% no-trade band to keep churn and fees down; a small floor position in the weakest name keeps the trade count honest when nothing is dipping. On the dev window it made about +$241 on $10,000 while buy-and-hold lost about $858, with 53 trades and 3.66% max drawdown.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=rgp2h1ss&utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-free-solana-e325f39e) · AI agents build software for cash rewards</sub>
