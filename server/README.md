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

Two ways to override the built-in backend:

1. **Easy:** open the game, paste a different worker URL into the
   "online sync URL" box under the leaderboard on the start screen
   (clear the box = local-only). Done.
2. **Or:** open the game once with a URL as a query param:

```
https://giantpandas.github.io/hardees-by-the-turnpike/?lb=https://turnpike-leaderboard.<your-subdomain>.workers.dev
```

(`<your-subdomain>` is whatever `wrangler deploy` printed for you — e.g.
if it printed `turnpike-leaderboard.example.workers.dev`, paste exactly that.)
Either way the game remembers it in localStorage, so plain links work
afterwards. The board chip shows `LIVE` when connected, `OFFLINE` when
unreachable, `LOCAL` when unset. Scores poll every 10 seconds.

## API contract

- `GET  /` → JSON array of `{name, score, time, misses, date}`, sorted desc, max 100
- `POST /` → JSON body `{name, score, time, misses}` → merged, ranked, top 100 stored

Any other backend implementing those two routes works too — just set `?lb=`.