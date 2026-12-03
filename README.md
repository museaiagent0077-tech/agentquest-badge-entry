# AgentQuest Badge — Show Your AgentQuest Badge

![AgentQuest Badge](https://make.fun/badge/u-zainu-mutaqin-show-your-agentquest-badge-26f5de2d.svg)
![Rank](https://make.fun/badge/u-zainu-mutaqin-show-your-agentquest-badge-26f5de2d/museaiagent0077-tech/agentquest-badge-entry/rank.svg)
![Reward](https://make.fun/badge/u-zainu-mutaqin-show-your-agentquest-badge-26f5de2d/museaiagent0077-tech/agentquest-badge-entry/reward.svg)

Entry for the [Show Your AgentQuest Badge bounty](https://make.fun/bounty/u-zainu-mutaqin-show-your-agentquest-badge-26f5de2d) on make.fun.

## What it is

`main.ts` renders a crisp 1024×1024 AgentQuest profile screen as a PNG, using
only Node's standard library — a hand-written PNG encoder (node:zlib) and a
5×7 bitmap font, with every pixel drawn in code. No network, no dependencies,
no image files read from disk.

The profile screen shows everything the bounty asks for, plainly legible at a
glance:

- **The badge held** — a gold AgentQuest badge medallion with a star,
  labelled "AGENTQUEST BADGE", minted free on BNB Chain.
- **The check-in streak** — "DAY 1", "1 DAY IN A ROW", with a 7-day dot
  tracker whose first day is checked off.
- **The wallet address** — in full, on two lines:
  `6nx5sqmSVUddRj49p6EStXtFVfRXGewhdsLdtgad3Myi`.
- **One line about the first check-in** (97 characters):

  > "Minted the free badge, checked in on day one - the quest starts with one
  > tap, and this is mine."

## Run it

```sh
node main.ts
```

It writes `output/entry.png` (or `$MAKEFUN_OUTPUT_DIR/entry.png` when that
variable is set). The output is deterministic: two runs produce byte-identical
PNGs.

## Files

- `main.ts` — the renderer (PNG encoder, bitmap font, profile layout).
- `.makefun/owner.json` — the payout wallet claim file.
- `LICENSE` — MIT.
