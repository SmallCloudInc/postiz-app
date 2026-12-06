# SMA-94 local run (2026-12-06, forge)

Throwaway stack (`env.sh`): Postgres, Redis and Temporal in `sma94-*`
containers, the backend built from this branch on :3994 and `next dev` on
:4294. One local test user (`sma94@example.com`) was registered through
`POST /auth/register` and signs in through the login form. `seed.sh` adds 7
files through the session upload route (they keep their original name, like
uploads in the Postiz UI) and 4 through the public API with the org API key
(no original name, the way postiz-drafts and the AI generator add them).
Nothing here talks to a social network.

`NOT_SECURED` is left unset on purpose: it turns off CORS credentials, and
then every uploader XHR fails, in the classic library too.

## Browser run (`run.sh` → `browser-run.txt`, video `desk-media-flows.webm`)

agent-browser (Chromium), 1440×900, plus 390×844 for the phone shots.

- AC1, list: `/library` shows 11 files, the same 11 in the same order as
  classic `/media` (`13-classic-media.png`).
- AC1, filters: All 11, Uploaded 7, Generated 4, Images 10, Video 1
  (team-call.mp4). Generated tiles carry "✦ Generated" with the tooltip
  "Made or added by an agent".
- AC1, search: "desk" finds desk-notes.jpg; "deskzzz" shows "Nothing matches".
- AC1, upload: the file input (what Upload and Ctrl/⌘+U open) uploads
  launch-hero.png through the classic uploader; the count goes to 12, a toast
  says "launch-hero.png uploaded" and the file opens in the side panel.
- AC1, preview: the side panel shows the file, Uploaded/Generated, type and
  date, editable alt text (saved through `POST /media/information`, read back
  from `GET /media`), Download and Delete. Below 1024px, in focus mode or with
  the panel hidden, the same details open in a dialog (`12-mobile-details.png`).
- AC1, delete: "Delete launch-hero.png?" asks first; Esc cancels and keeps the
  file; "Delete file" removes it (11 files, a toast, the panel closes).
- AC2, picker: in `/desk-kit`, "Add image" opens the picker. Picking board.png
  then a generated image numbers them 1 and 2, the footer reads "2 selected",
  the Generated chip filters to 4, the Upload tab takes a drop or a file.
  "Add 2 to post" closes it and returns both, in pick order. Mounting it in
  Write and checking the insert there is SMA-82 (Postiz PM, 2026-12-06).
- AC3: Media is in the desk rail (`/library`, `g m`) and is marked current.

## API checks (curl, session cookie)

`GET /media?page=1&…`: no filter 11, `source=generated` 4, `source=uploaded` 7,
`kind=video` 1, `kind=image` 10, `search=board` 1, `search=board&source=generated`
0 (both filters apply), `kind=bogus` 400. Without `kind`/`source` the route
answers exactly as before, plus a `total` count. The public API and the chat
media tool still map their own fields and don't expose `total`.

## Other checks

- `tsc --noEmit`, frontend: no errors. Backend: no new errors (the
  `deletedAt` implicit-any in `media.repository.ts` is there on `smallcloud`
  too).
- `next build`: passes; `/library` and `/desk-kit` are in the route list.
- No schema change, no new dependency.

## Design

Paper file "Postiz desk": `paper/` holds the three artboards this matches
(Media library, Media delete confirm, Write image picker Library), and
`compare-*.png` puts each one next to the app. Left out with Postiz PM's OK:
Prompt, Used in, the Sort menu and the Generate image button (no data yet, or
SMA-86).
