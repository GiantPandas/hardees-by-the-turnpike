# Online leaderboard backend (Cloudflare Workers + KV)

The game is a static GitHub Pages site, so a shared leaderboard needs a tiny
store. This Worker is the whole backend: one file, free tier, no auth.

## Deploy (~2 minutes, free)

```bash
npm install -g wrangler
wrangler login                      # opens browser, one click

cd server
wrangler kv namespace create LEADERBOARD
# copy the printed id into wrangler.toml (id = "...")

wrangler deploy
# prints your URL, e.g. https://turnpike-leaderboard.<you>.workers.dev
```

## Point the game at it

Open the game with the worker URL as a query param once:

```
https://giantpandas.github.io/hardees-by-the-turnpike/?lb=https://turnpike-leaderboard.<you>.workers.dev
```

The game remembers it in localStorage, so plain links work afterwards.
The board chip on the start screen shows `LIVE` when connected,
`OFFLINE` when the endpoint is unreachable, `LOCAL` when unset.
Scores poll every 10 seconds, so the board updates online during play.

## API contract

- `GET  /` → JSON array of `{name, score, time, misses, date}`, sorted desc, max 100
- `POST /` → JSON body `{name, score, time, misses}` → merged, ranked, top 100 stored

Any other backend implementing those two routes works too — just set `?lb=`.