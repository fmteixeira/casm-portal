# CASM · Clube de Airsoft de São Miguel

Single-page site built with Vite, React, TypeScript, Tailwind CSS v4 and React Router.

**Language: European Portuguese (pt-PT).** All site and admin text is written in Portuguese from
Portugal, never Brazilian Portuguese (e.g. "telemóvel", not "celular"; "tu", not "você").

**Mobile-first.** Most visitors, and the admins, use a phone. Design and test every page at
phone width first, then scale up.

```sh
npm install
echo DEV_NO_AUTH=1 > .dev.vars   # once: lets /admin work on localhost without logging in
npm run dev      # http://localhost:5173 (site + Worker, with local KV and R2)
npm test         # event logic tests
npm run deploy   # build and deploy to Cloudflare
```

## Routes

| URL | Page |
| --- | --- |
| `/` | Início |
| `/sobre` | Sobre nós |
| `/eventos`, `/eventos/<date>-<title>` | Next 4 events, event detail |
| `/admin` | Admin page (Cloudflare Access login) |
| `/como-participar` | Como participar |
| `/galeria?tipo=fotos\|videos` | Gallery (the filter lives in the query string) |
| `/galeria/<album>/<file>` | Gallery with that photo open in the viewer |
| `/contactos` | Contactos |

The site uses browser-history URLs, so the host must serve `index.html` for unknown paths
(SPA fallback).

## Hosting (Cloudflare)

One Cloudflare Worker (`wrangler.jsonc`) serves the site on casm.pt and www.casm.pt:

- **Static files** (the Vite build) are free static-asset requests, with the SPA fallback.
  `public/_headers` sets long-lived caching for hashed files in `/assets`.
- **`worker/index.ts`** runs only for `/api/*` and `/img/*`, plus a daily cron at 04:00 UTC.
- **KV** (`DATA`) holds two JSON documents, `events` and `images`. Every save also keeps the
  previous version as `events:backup:<time>` / `images:backup:<time>` for 30 days.
- **R2** (`IMAGES`, bucket `casm-images`) holds uploaded photos, resized in the browser before upload.
- `.node-version` pins Node 24.

`npm run build` bundles the site and the Worker (via `@cloudflare/vite-plugin`); `npx wrangler deploy`
ships them.

## Events and photos (`/admin`)

`/admin` is a mobile-first admin page for events and photos. Cloudflare Access protects `/admin` and
`/api/admin/*` (email one-time code), and the Worker also checks the Access token on every admin call
(`ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in `wrangler.jsonc`). Admins are added by email in
**Zero Trust → Access → Applications → casm-admin → Policies**.

- **Weekly games** follow one rule (default Sunday 09:00–12:30, Azores time). Games are generated from
  the rule, not stored years ahead. Each game is locked in 12 weeks ahead with a title and photo drawn
  from the title list and the event photos, without repeats until each list runs out. Editing one game
  changes only that game. Changing the rule moves every game not edited by hand.
- **One-off events** (holidays, field cleaning) are created by hand, or copied from another event.
- **Photos** are marked for the gallery (by album), the home slideshow and/or the event pool.
- **Page text** is edited in the **Páginas** tab, starting with Sobre nós (sections, photos, photo strip).
  It is saved in the KV document `pages`; a page not saved there uses its copy from `content/`.
- **Page images** (page headers, Sobre timeline and photo strip, home tiles) can be swapped for library
  photos in **Definições → Imagens das páginas**. Unswapped ones keep the image from `content/`.
- Past events are dropped from the data on every save and by the daily cron. The site shows the next
  4 events.

Logic lives in `worker/events.ts` (tested in `worker/events.test.ts`); shared types in `shared/types.ts`.

## Content

Page copy and fixed page images live in `content/` and are bundled at build time. Events, the home
slideshow and the gallery come from the Worker (`GET /api/site`); until the photo library has gallery
or slideshow photos, the site falls back to the albums and slides in `content/`.

```
content/
  site.json                     contacts, social links, club details
  <category>/<post>/post.json   one folder per post
  <category>/<post>/*.jpg       that post's media
```

Media paths in a `post.json` are relative to its folder. A post can point to another post's file
(`"../../galeria/jogos-2026/briefing.jpg"`) instead of copying it. A missing file logs a
`[content] media not found` warning in the browser console.

| Category | Post fields |
| --- | --- |
| `galeria` | `title`, `date?`, `items: [{ file, alt, type?: "video", poster? }]`. Albums are sorted newest `date` first. `.mp4`/`.webm` files are treated as videos. |
| `parceiros` | `name`, `url?`, `logo?`, `order?`. A partner without a logo shows its name. |
| `paginas` | Copy and images for each page (`inicio`, `sobre`, `eventos`, `galeria`, `como-participar`, `contactos`). The shapes are in `src/content/types.ts`. |

Text in `[brackets]` is placeholder copy from the design and still needs real values.

## Notes

- The contact form has no server. It opens the visitor's email app with the message filled in, addressed to `site.json` → `email`.
- The play button on the home page "O que é o CASM?" image only appears when `site.json` → `videoUrl` is set.
- `public/brand/casm-logo.png` is the original logo. The UI uses a resized copy at `src/assets/casm-logo.png`.
