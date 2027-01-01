// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import type { Request, Response } from 'express';

const format = 'application/x-ndjson';

// Only the first movie search page can add a theme. Keep regular Stremio
// requests (including wildcard Accept) and in-process reads on their JSON path.
export function movieThemeStream(
  req: Request, res: Response, titles: readonly unknown[],
  project: (page: { metas: unknown[] }) => void,
) {
  if (req.method !== 'GET' || req.params.forJellyfin === '1' || req.params.id !== 'search.movie') return;
  res.vary('Accept');
  if (req.accepts('application/json', format) !== format) return;

  // Copy before applying the ordinary public response projection. A cached
  // title can be shared with a concurrent reader that needs its private fields.
  let movies: unknown[] | undefined;
  return {
    preview(cards: readonly unknown[]) {
      if (res.destroyed || res.writableEnded || res.headersSent) return;
      const page = { metas: structuredClone([...titles]) };
      project(page);
      const line = JSON.stringify({ metas: [...page.metas, ...cards], done: false });
      res.setHeader('Content-Type', format + '; charset=utf-8');
      res.setHeader('Cache-Control', 'private, no-store, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', '*');
      movies = page.metas;
      res.write(line + '\n');
    },
    finish(cards: readonly unknown[]) {
      if (!movies) return false;
      if (!res.destroyed && !res.writableEnded) {
        const metas = [...movies, ...cards];
        res.locals.resultCount = metas.length;
        res.locals.hasResults = metas.length > 0;
        res.end(JSON.stringify({ metas, done: true }) + '\n');
      }
      return true;
    },
  };
}
