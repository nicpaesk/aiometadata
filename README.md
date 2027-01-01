# ![AIOMETADATA](https://github.com/cedya77/aiometadata/blob/dev/public/logo.png) AIOMetadata: The Ultimate Stremio Metadata Addon

**AIOMetadata** is a next-generation, power-user-focused metadata addon for [Stremio](https://www.stremio.com/). It aggregates and enriches movie, series, and anime metadata from multiple sources (TMDB, TVDB, MyAnimeList, AniList, IMDb, TVmaze, Fanart.tv, MDBList, and more), giving you full control over catalog sources, artwork, and search.

---

## 🚀 Features

- **Multi-Source Metadata**: Choose your preferred provider for each type (movie, series, anime) — TMDB, TVDB, MAL, AniList, IMDb, TVmaze, etc.
- **Rich Artwork**: High-quality posters, backgrounds, and logos from TMDB, TVDB, Fanart.tv, AniList, and more, with language-aware selection and fallback.
- **Anime Power**: Deep anime support with MAL, AniList, Kitsu, AniDB, and TVDB/IMDb mapping, including studio, genre, decade, and schedule catalogs.
- **Custom Catalogs**: Add, reorder, and delete catalogs (including MDBList, streaming, and custom lists) in a sortable UI.
- **Streaming Catalogs**: Integrate streaming provider catalogs (Netflix, Disney+, etc.) with region and monetization filters.
- **Dynamic Search**: Enable/disable search engines per type (movie, series, anime) and use AI-powered search (Gemini) if desired.
- **User Config & Passwords**: Secure, per-user configuration with password and optional addon password protection. Trusted UUIDs for seamless re-login.
- **Global & Self-Healing Caching**: Redis-backed, ETag-aware, and self-healing cache for fast, reliable metadata and catalog responses.
- **Advanced ID Mapping**: Robust mapping between all major ID systems (MAL, TMDB, TVDB, IMDb, AniList, AniDB, Kitsu, TVmaze).
- **Modern UI**: Intuitive React/Next.js configuration interface with drag-and-drop, tooltips, and instant feedback.

---

## 🛠️ Installation

### 1. Hosted Instance

Visit your hosted instance's `/configure` page.  
Configure your catalogs, providers, and preferences.  
Save your config and install the generated Stremio addon URL.

### 2. Self-Hosting (Docker Compose)

```yaml
services:
  aiometadata:
    image: ghcr.io/cedya77/aiometadata:latest
    container_name: aiometadata
    restart: unless-stopped
    ports:
      - "3232:3232"  # Remove this if using Traefik
    # expose:  # Uncomment if using Traefik
    #   - 3232
    init: true
    env_file:
      - .env
    # labels:  # Optional: Remove if not using Traefik
    #   - "traefik.enable=true"
    #   - "traefik.http.routers.aiometadata.rule=Host(`${AIOMETADATA_HOSTNAME?}`)"
    #   - "traefik.http.routers.aiometadata.entrypoints=websecure"
    #   - "traefik.http.routers.aiometadata.tls.certresolver=letsencrypt"
    #   - "traefik.http.routers.aiometadata.middlewares=authelia@docker"
    #   - "traefik.http.services.aiometadata.loadbalancer.server.port=3232"
    #   - "traefik.http.routers.aiometadata.service=aiometadata"
    volumes:
      - ${DOCKER_DATA_DIR}/aiometadata/data:/app/addon/data
    depends_on:
      aiometadata_redis:
        condition: service_healthy
    tty: true
    healthcheck:
      test: ["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://localhost:3232/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s

  aiometadata_redis:
    image: redis:latest
    container_name: aiometadata_redis
    restart: unless-stopped
    volumes:
      - ${DOCKER_DATA_DIR}/aiometadata/cache:/data
    command: redis-server --appendonly yes --save 3600 1
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  #aiometadata_postgres:
  #  image: postgres:latest
  #  container_name: aiometadata_postgres
  #  restart: unless-stopped
  #  environment:
  #    - POSTGRES_DB=aiometadata
  #    - POSTGRES_USER=postgres
  #    - POSTGRES_PASSWORD=password
  #  volumes:
  #    - ${DOCKER_DATA_DIR}/aiometadata/postgres:/var/lib/postgresql/data
  #  healthcheck:
  #    test: ["CMD-SHELL", "pg_isready -U postgres -d aiometadata"]
  #    interval: 10s
  #    timeout: 5s
  #    retries: 5
```

Create a `.env` file with your API keys and settings as shown in [.env.example](.env.example) 

Then run:
```bash
docker compose up -d
```

### 3. Optional add-ons

Three optional pieces of infrastructure have guides of their own, since none is needed to run the addon:

- **[Image Cache](docs/image-cache.md)** — serve artwork from disk instead of re-fetching it upstream.
- **[Self-Hosted Jikan API](docs/self-hosted-jikan.md)** — run your own anime metadata source. The public Jikan API has shut down; the addon defaults to the public Tenrai API, and your own instance gives more headroom.
- **[LumiereDB](docs/lumiere-db.md)** — a self-hosted IMDb database that adds LumiereDB search, people search, and Popular and Trending catalogs for movies and series.

### 4. Sign-in with an identity provider (Optional)

Let people sign in with an existing account instead of a UUID and password, and reach their saved configurations from the list. See **[Sign-in with an identity provider](docs/sso.md)**.

### 5. Jellyfin server (Optional)

Present a configuration as a Jellyfin server, so Jellyfin clients browse your catalogs and collections, play through your stream addon and keep Continue Watching, Next Up and watched state in step with your trackers. See **[Jellyfin server](docs/jellyfin.md)**.


## ⚙️ Configuration

- **Catalogs**: Add, remove, and reorder catalogs (TMDB, TVDB, MAL, AniList, MDBList, streaming, etc.).
- **Providers**: Set preferred metadata and artwork provider for each type.
- **Search**: Enable/disable search engines per type; enable AI search with Gemini API key.
- **Integrations**: Connect MDBList and more for personal lists.
- **Security**: Set user and (optional) addon password for config protection.

All configuration is managed via the `/configure` UI and saved per-user (UUID) in the database.

### Movie Themes

Turn on **Movie Themes** in Search Settings to add a collection to matching movie searches in clients that support addon collections. Leave Catalog Only mode off, provide TMDB access, and refresh the installed manifest. Any enabled Movies Search provider works. The setting is off by default.

Try `christmas movies`, `films about time travel`, `WW2 films` or `movies based on a true story`. The addon looks up any TMDB keyword in the local export. It keeps whole phrases such as `home movies` intact. Common aliases such as `xmas` and `christmas` point to the same card. If the full phrase has no match, it can also recognize plurals and simple typing mistakes in explicit movie or film requests. Ambiguous corrections are skipped. The movie provider always gets your original text. Movie results keep their order and the addon appends an optional collection after them.

A bare title like `White Christmas` can have its own collection when the entire spelling matches a TMDB keyword. The addon won't remove `Movie` from `Bee Movie` or change a bare `Gremlins` search to `Gremlin`. Explicit requests like `Gremlins movies` can show both the movie and the Gremlin Movies collection. Exact plural labels take precedence. A regular English plural can use an indexed singular, including when a movie has the same name. An ambiguous request like `Frances films` can show the film Frances alongside the France Movies collection without searching for a film called France.

If the original phrase returns no films, Movie Themes can make one additional title lookup for a verified subject with a trailing `movies` or `films`. For example, `Gremlins movies` can also search for `Gremlins`. This uses the selected TMDB, IMDb Suggestions or Hybrid provider and adds only exact movie or original-title matches on the first page. It never uses a guessed spelling for a title search. A nonempty movie search never triggers this lookup.

Known aliases can share a collection. Spelling recovery only affects the collection, only for recognized topics in explicit requests such as `christams movies` with no movie or keyword match. During keyword index startup, ordinary movie searches can return without a collection.

**Suggest similar spellings** is an additional setting, off by default. It can add one clearly labeled keyword without replacing an exact match or changing any title query. For example, `Zoombie movies` can offer both Zoombie and Zombie. If only a nearby keyword exists, `Knowing` can keep the movie and offer Snowing as a separate suggestion. Candidates use a single letter insertion, removal, substitution or adjacent swap in a word of at least six letters. This option currently checks short phrases of up to 32 ASCII letters and spaces. A single recognized topic wins over other candidates. Unresolved ties are skipped. The existing TMDB index handles these lookups locally.

The matcher preserves punctuation when multiple tags share a normalized spelling. If two distinct tags match an explicit request and neither has an exact spelling, up to two collections can appear. For example, `Maries movies` can offer Marie and Mary. Each card respects exclusions and opens its own keyword. For example, `roller skating` and `roller-skating` have different TMDB IDs. You can omit Latin accents in explicit requests when the result is unambiguous. Single Han, kana or Hangul characters need a movie phrase such as `猫の映画`.

Alongside English, the addon recognizes movie requests in French, Spanish, Portuguese, German, Italian, Dutch, Polish, Russian, Arabic, Chinese, Japanese and Korean. Try `films de Noël`, `películas de Navidad` or `关于时间旅行的电影`. Sixteen common topics have translated aliases and display names based on your configured language. Other topics use the installed keyword names. A bare name like `Noël` keeps its own indexed identity.

[Optional Elasticsearch support](docs/movie-theme-search.md) extends **Suggest similar spellings** to explicit theme requests with longer words and multilingual spellings. For example, `películas de navidadd` can suggest Christmas. The server sends just the subject to its configured cluster. Bare titles stay on the local theme matcher. Leaving Elasticsearch unconfigured, or losing it during a search, keeps the existing local behavior.

The card opens a temporary collection of films tagged with that keyword. Discover requests start when you open the card. All themes share a hidden source catalog. Opening one leaves your saved catalogs and Home unchanged.

**Include related keywords** is off by default. Turn it on to expand Christmas, Time Travel, End of the World, World War I, World War II, Zombie and Romantic Comedy. For example, Time Travel then includes films tagged `time travel`, `time machine` or `time paradox`. The addon combines these tags in one TMDB Discover query. It skips missing or excluded tags and keeps a single keyword for all other themes.

Themes follow your content restrictions and Hide Watched settings. Enable **Include watched movies in themes** to let AIOStreams filter by the active profile’s history while other catalogs keep their usual settings.

### Hybrid Search

For **Hybrid Search (IMDb + TMDB)**, choose it under **Search → Movies Search**.
The existing movie search catalog sends title queries to both services in
parallel. IMDb suggestions help with misspellings, while TMDB adds localized
titles and further pages. Movies found by both services get a ranking boost.
Only matching IDs count, so remakes with the same title stay separate. A
suggestion needs resolvable metadata to appear. Enter `tt0068646` or `tmdb:238`
for a direct lookup. Numeric titles such as `1917` still use title search.

If a search service fails, the other can still supply results. When TMDB
details are unavailable, a matching IMDb ID can supply a card via Cinemeta.
That fallback is disabled when digital availability or excluded TMDB keywords
must be checked. Verified details take priority over conflicting mappings, and
an excluded movie stays excluded under its matching IMDb ID. The addon saves
the initial ranking with each continuation so a recovering provider cannot
shift the next page. Incomplete results are retried after two minutes and sent
with `Cache-Control: no-store`. Self-hosters can adjust the independent
`IMDB_SUGGESTION_TIMEOUT_MS` and `HYBRID_TMDB_TIMEOUT_MS` limits (each request
stage defaults to 5000 ms).

---

## 🔌 API & Endpoints

- `/stremio/:userUUID/:compressedConfig/manifest.json` — Stremio manifest (per-user config)
- `/api/config/save` — Save user config (POST)
- `/api/config/load/:userUUID` — Load user config (POST)
- `/api/config/update/:userUUID` — Update user config (PUT)
- `/api/config/is-trusted/:uuid` — Check if UUID is trusted (GET)
- `/api/cache/*` — Cache health and admin endpoints
- `/poster/:type/:id` — Poster proxy with fallback and RPDB support
- `/resize-image` — Image resize proxy
- `/api/image/blur` — Image blur proxy

---

## 🧩 Supported Providers

- **Movies/Series**: TMDB, TVDB, IMDb, TVmaze
- **Anime**: MyAnimeList (MAL), AniList, Kitsu, AniDB, TVDB, IMDb
- **Artwork**: TMDB, TVDB, Fanart.tv, AniList, RPDB
- **Personal Lists**: MDBList, MAL, AniList
- **Streaming**: Netflix, Disney+, Amazon, and more (via TMDB watch providers)

---

## 🧑‍💻 Development

```bash
# Backend
npm run dev:server

# Frontend
npm run dev
```

- Edit `/addon` for backend, `/configure` for frontend.
- Uses Redis for caching, SQLite/PostgreSQL for config storage.

---

## 🤝 Contributing

We welcome community contributions! However, to keep review times manageable, we have specific guidelines. **Please read the [CONTRIBUTING.md](docs/contributing.md) guide before opening issues or pull requests.**

---

## 📋 Operator obligations

The license of this code does not cover the data it fetches. Whoever runs an
instance is bound by the terms of every provider it talks to, and is the API
licensee for any server-wide keys it configures (the `BUILT_IN_*_API_KEY`
settings serve every user of that instance under the operator's account).

The main obligations, as published on 14 Nov 2026 (details, sources and the
providers not covered here are in [docs/provider-terms.md](docs/provider-terms.md)):

- **Commercial use is not allowed** by TMDB's standard license (a written
  agreement with TMDB is required) or by the IMDb datasets, which are for
  personal and non-commercial use only.
- **Commercial use needs a license above $150/month** of revenue on Simkl and
  AniList, and **written authorization** on MyAnimeList's official API.
- **Scraping:** Letterboxd's terms prohibit automated extraction, and Jikan
  scrapes MyAnimeList, whose agreement prohibits scraping. A commercial
  instance should get permission or switch these off (`JIKAN_ENABLED=false`).
- **Attribution shown to users:** the configure page's About dialog (click
  the version number) shows what each provider asks for: TMDB's logo and
  notice (also below), TheTVDB with a link, a "not endorsed by Trakt" line, a
  visible Simkl link, and a credit to TVmaze, whose data is CC BY-SA 4.0.
- **Caching:** TMDB content may be cached for at most 6 months, including in
  the meta cold store and the image cache.
- **AI providers:** Gemini and OpenRouter users must be 18 or older. Only the
  paid Gemini tier may serve users in the EEA, UK and Switzerland. OpenRouter
  forbids reselling model access.

### TMDB attribution

<img src="public/tmdb_icon.png" alt="TMDB" height="24">

This product uses TMDB and the TMDB APIs but is not endorsed, certified, or
otherwise approved by TMDB.

---

## 📄 License

AIOMetadata v4 is source-available. The core is under the
[GNU AGPL-3.0-or-later](LICENSE), with an additional permission that lets it be
combined with the v4 feature modules. The feature modules (the Jellyfin server,
the trackers and the dashboard) are under the
[Functional Source License 1.1, ALv2 Future License](LICENSE-FSL.md). Each
release of them becomes Apache-2.0 two years after it is published.

In short: running it for yourself, your household or your organization is
fine, and so is modifying it. Offering v4 as a commercial hosted service is
not, until the release you run turns Apache-2.0. v3.9.0 and earlier keep the
GPL-3.0 they were released under.

[LICENSING.md](LICENSING.md) says which files are under which license and
answers common questions. [NOTICE](NOTICE) carries the notices for earlier and
bundled work, and [TRADEMARKS.md](TRADEMARKS.md) covers the name and logo.

---

## 💖 Sponsors

Thanks to the sponsors who support AIOMetadata's development:

- [ElfHosted](https://elfhosted.com/)

---

## 🙏 Credits

- [Stremio](https://www.stremio.com/)
- [TMDB](https://www.themoviedb.org/)
- [TVDB](https://thetvdb.com/)
- [MyAnimeList](https://myanimelist.net/)
- [AniList](https://anilist.co/)
- [Fanart.tv](https://fanart.tv/)
- [MDBList](https://mdblist.com/)
- [RPDB](https://rpdb.net/)

**Special thanks to [MrCanelas](https://github.com/mrcanelas), the original developer of the TMDB Addon for Stremio, whose work inspired and laid the groundwork for this project.**

---

## ⚠️ Disclaimer

This addon aggregates metadata from third-party sources. Data accuracy and availability are not guaranteed.
