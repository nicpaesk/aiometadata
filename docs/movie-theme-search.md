# Optional Elasticsearch for Movie Themes

AIOMetadata works without Elasticsearch. Enable this extension if viewers want a second, clearly labeled spelling suggestion on explicit requests, including typos in translated names. For example, an English profile searching for `películas de navidadd` can see **Similar spelling · Christmas Movies**. It opens TMDB keyword 207317. Without the extension that particular misspelling has no match.

## Set up the index

Use a private Elasticsearch 8.x cluster with fuzzy queries enabled. The addon talks to its REST API through a dedicated connection pool. No additional Node package is required. The server and indexer use the same build and the same two environment variables.

| Setting | Value |
| --- | --- |
| `MOVIE_THEMES_ELASTICSEARCH_URL` | HTTPS origin such as `https://search.internal:9200`. No path, embedded credentials, query string or fragment. HTTP is for loopback testing only. An empty value disables the extension. |
| `MOVIE_THEMES_ELASTICSEARCH_API_KEY` | Encoded Elasticsearch API key, without an `ApiKey` prefix. Use separate credentials for the operator command and the running addon. For a private CA, provide the certificate via Node's `NODE_EXTRA_CA_CERTS`. |

1. Configure the addon with a **read-only** key scoped to `aiom-movie-themes-v2-*`. Restart the addon. Its usual TMDB keyword export loads independently. Leave the key out of viewer profiles and manifests.
2. Run the operator command in a separate process with write permissions scoped to the same prefix. It needs to create indexes, read the mapping and counts, bulk index documents, refresh, search and add aliases. Use an isolated secret for this process. It never needs a TMDB API key. Both commands below run from the project directory after `npm run build:backend`. A release image already contains the compiled script.
3. In **Search → Movie Themes**, enable both **Movie Themes** and **Suggest similar spellings**. The first existing Movie Themes setting still requires TMDB access to open results.

The recommended command reads the keyword snapshot cached by the running addon. Set the same `REDIS_URL` in the operator process. Both processes default to localhost port 6379. The command exits with an error on an empty cache.

```sh
node dist/server/indexMovieThemes.js
```

For an isolated build with a known matching export, supply the original TMDB gzip file.

```sh
node dist/server/indexMovieThemes.js /path/to/keyword_ids_MM_DD_YYYY.json.gz
```

### Refresh and recovery

The index name contains a schema version and a digest of the installed keyword IDs and names. The command writes batches of 1,000 into a dedicated generation ending in `-data`. It checks every batch, refreshes the index, verifies the document count and runs a real fuzzy query before publishing the read alias. Rerunning the same command reuses a complete generation. An interrupted build can be rerun. No search request writes to Elasticsearch.

Run the indexer again after the addon loads a changed export or a new search schema. Schedule it after server startup or as a separate periodic job. A rolling upgrade can serve both generations. A reader with no matching alias uses local matching. If you see a 404 warning, check that both processes have the same Redis snapshot and code version. The reader retries after a 30-second cooldown.

The indexer never deletes an existing index. Have the operator retire older generations, failed builds and backups after their readers are gone. Use the retention limit in the applicable [TMDB API terms](https://www.themoviedb.org/api-terms-of-use). The standard terms limit caching to six months. Plan to refresh or remove retained data well before that deadline. To disable the extension, unset the endpoint and restart the addon. Existing theme cards still open by ID.

## Request path and safeguards

- Hybrid Search continues to use IMDb and TMDB, verified ID mappings, ranking, pagination and on-demand movie details. AIOStreams sees the same collection protocol. It has no Elasticsearch connection.
- Local lookup decides exact spellings, approved aliases, inflections and punctuation choices. The existing matcher still handles bare titles and any extra literal title lookup. A guessed keyword never becomes the movie search query.
- Only a viewer who has enabled similar spellings can cause an Elasticsearch query. Eligible requests use explicit movie wording and a subject of letters and spaces up to 64 UTF-16 units. The **subject** goes to the configured cluster. Keep search logs private. No profile identifier, watch history, provider credentials or movie rows are sent. The addon skips ID searches, bare titles, blocked exact matches and cases with two primary choices.
- The index holds a document per keyword with its TMDB keyword ID, spelling, reversed spelling and any supported translation terms. Each fuzzy query permits a single edit. Searching both directions with a two-letter fixed prefix keeps the dictionary search small while finding changes at either end. The small translation list is searched only for localized wording. The addon rechecks suggestions against its own export and validates one edit in a word of at least six letters. It keeps at most one labeled alternative, respects aliases, skips unresolved ties and applies the viewer's content restrictions before display.
- At most four distinct requests run concurrently. Duplicate lookups share the request. A process caches up to 512 raw ID lists for one minute, keyed by snapshot, subject and query mode. It reapplies profile restrictions each time. Searches allow 250 ms inside Elasticsearch and 300 ms end to end for the optional HTTP request. Timeouts, missing generations, errors, incomplete replies, overload and empty results all allow local matching. Transport failures start a 30-second cooldown. Local fallback has a narrower set of supported spelling edits.
- Opening a card resolves `aiom.theme:<keywordId>` locally. TMDB Discover runs on open with `with_keywords`. Official TMDB franchise collections have a separate ID namespace. No film lists are precomputed.

## Progressive search in compatible clients

The manifest advertises `progressiveSearch: true` on `search.movie` and `searchRole: "ai"` on the separate AI Search catalog when it is enabled. Clients can recognize AI results even when a viewer changes the catalog name. The existing AI trigger, provider choices and profile restrictions still apply. Refresh the installed manifest to expose these capabilities.

When AI Search is already running, its Gemini or OpenRouter prompt also asks the model to interpret the original query in its own language. Each surviving AI preview can include an optional `searchIntent` of `ordinary`, `ambiguous` or `descriptive`. This adds no model call. Ordinary title search, Movie Themes and other recommendation catalogs work independently.

The model must quote a short request phrase for either `ambiguous` or `descriptive`. The addon checks the exact text and Unicode word boundaries and requires a separate subject. Only the fixed label reaches the client. A model can still misunderstand a phrase, so clients should treat the label as a hint and protect ordinary title and ID matches. Missing evidence, legacy arrays and recovered partial replies leave the client to rank results locally. Language coverage depends on the configured model.

A client can request the first movie search page once with the following header.

```http
Accept: application/x-ndjson, application/json
```

Check the response content type. Most searches return ordinary JSON, including bare titles and direct IDs. When there are visible results and the subject qualifies for an Elasticsearch spelling lookup, the addon can respond with `application/x-ndjson`. The two newline-delimited objects are complete snapshots of the same page. This example omits the movie details for brevity.

```jsonl
{"metas":[{"id":"aiom.theme:338366","type":"movie","name":"Vampir Movies","collection":{}}],"done":false}
{"metas":[{"id":"aiom.theme:338366","type":"movie","name":"Vampir Movies","collection":{}},{"id":"aiom.theme:3133","type":"movie","name":"Similar spelling · Vampire Movies","collection":{}}],"done":true}
```

The first snapshot includes the filtered movie results and any approved local theme. The final snapshot may add a verified spelling alternative. Replace the source's earlier snapshot by ID and use only the completed page to advance pagination. An interrupted stream can keep its visible items while the page is open. Avoid persisting it as a complete response. Disable response buffering for this content type at any reverse proxy.

## Should we index all titles and descriptions?

For theme spelling, the keyword export is sufficient. The [TMDB daily exports](https://developer.themoviedb.org/docs/daily-id-exports) provide IDs and selected fields. The movie export includes original titles and popularity but lacks release year, cross-provider IDs, keyword membership and descriptions. The [IMDb datasets](https://developer.imdb.com/non-commercial-datasets/) offer basic titles, alternate names, regions, languages and years. They omit plot summaries and have [licensing restrictions](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX).

A future title-search experiment should use a separate, licensed title index. Store provider-specific IDs, verified cross-references, title aliases with locale, release year, media type and content flags. Keep TMDB keyword IDs and franchise collection IDs in distinct fields only if available from authorized data. Merge records on verified identities. A matching title and year alone can still refer to two different films. Fetch descriptions, artwork, translations and ratings through the existing detail cache when a title is selected. Evaluate whether the index recovers missed films without displacing correct results on ordinary searches before letting it contribute to ranking.
