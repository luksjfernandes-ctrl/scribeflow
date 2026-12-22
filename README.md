<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" />
  <img src="https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/supabase-realtime-3FCF8E?logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/tiptap-editor-1a1a2e" alt="TipTap" />
  <img src="https://img.shields.io/badge/deploy-vercel-000?logo=vercel" alt="Vercel" />
</p>

# ScribeFlow

**An open-source writing studio for novelists and long-form writers, in the browser.**

ScribeFlow is a free alternative to [Scrivener 3](https://www.literatureandlatte.com/scrivener/overview), built with React, TipTap and Supabase. Organize a manuscript in a binder, write in a distraction-free composition mode, keep characters and research next to the text, and export the book to PDF, DOCX, RTF or plain text.

**[Try it live](https://scribeflow-psi.vercel.app)** · the interface is in Brazilian Portuguese.

![ScribeFlow editor in Portuguese: the binder (Estrutura) with three chapters, the chapter page, and the Inspector (Detalhes) with synopsis, label and notes](docs/screenshots/editor.jpg)

---

## What it does

- **Binder**: a document tree with drag-and-drop, colored folders and five structural folders (Manuscript, Characters, Places, Research, Trash).
- **Composition mode**: a dark, full-screen page that dims every paragraph except the one you are writing, with typewriter scrolling.
- **Inspector**: synopsis, label, status, notes, word target, comments, bookmarks and saved versions for each document.
- **Corkboard, Outliner and Scrivenings**: see the book as index cards, as a table, or as one continuous text.
- **Quick search** (`⌘O` / `Ctrl+O`) across titles, synopses and text, plus statistics and writing targets.
- **Export**: compile the documents marked "Include in Compile" to PDF, DOCX, RTF or TXT. EPUB shows in the menu but is not available yet.
- **Sync that doesn't lose text**: autosave to Supabase, live updates between tabs and devices, and conditional saves, so two devices editing the same chapter never overwrite each other silently (the other version is kept as a snapshot).

![ScribeFlow composition mode: centered prose on a near-black background, with earlier paragraphs dimmed and the current one bright](docs/screenshots/composition-mode.jpg)

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `⌘S` | Save now |
| `⌘O` | Quick search |
| `⇧⌘F` or `F11` | Composition mode (`Esc` to leave) |
| `⇧⌘E` | Export |
| `⌘P` | My projects |
| `⌥⌘,` | Project settings |

On Windows and Linux, use `Ctrl` instead of `⌘`.

---

## Run it yourself

### Prerequisites

- **Node.js 20.19+ or 22.12+** (Vite 8 requires it; CI runs on Node 22)
- A [Supabase](https://supabase.com) account (the free tier works)

### 1. Clone and install

```bash
git clone https://github.com/luksjfernandes-ctrl/scribeflow.git
cd scribeflow
npm ci
```

### 2. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run `supabase_schema.sql`. It is idempotent: running it again is safe.
3. In **Settings → API**, copy the **Project URL** and the **anon public key**.
4. Enable **Email/Password** in **Authentication → Providers**.
5. **For a public deployment, set up custom SMTP** in **Authentication → Emails →
   SMTP Settings** (Resend, Brevo, Amazon SES or any SMTP provider), then raise the
   email limit in **Authentication → Rate Limits**. Supabase's built-in email
   service only delivers to members of your Supabase team, a couple of emails per
   hour, so new users would never receive the confirmation link.
6. In **Authentication → URL Configuration**, set the Site URL to your domain and
   list only your own exact URLs as redirect URLs. Avoid wildcards on shared
   domains such as `*.vercel.app`: anyone can create a deployment whose name
   matches the pattern and receive password-reset links there.

> **Upgrading an existing install?** Run the files in `supabase/migrations/` that
> are newer than your install, in order, in the SQL Editor. They are idempotent.

### 3. Configure the environment

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

### 4. Run locally

```bash
npm run dev
```

The dev server listens on port 3000: open [http://localhost:3000](http://localhost:3000).
To use another port, run `npx vite --port 5173`.

### 5. Check your changes

```bash
npm run lint    # TypeScript, no emit
npm test        # unit tests, plus the schema on an in-memory Postgres (PGlite)
npm run build   # production build in dist/
```

The tests need no Supabase project and no network. CI runs the same three
commands on every pull request.

### 6. Deploy (Vercel)

The repo ships a `vercel.json` configured for Vite. After importing the repo
into Vercel, add three environment variables in **Project → Settings →
Environment Variables**:

```
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
CRON_SECRET
```

`CRON_SECRET` is any long random string (for example `openssl rand -hex 32`).
Vercel sends it to the daily `/api/keep-alive` cron, which pings Supabase so a
free-tier project doesn't pause from inactivity. The endpoint refuses every call
without it.

> **Note:** if the project pauses anyway, un-pause it in the Supabase dashboard,
> then re-run `supabase_schema.sql` if anything is missing.

---

## Limits

The database enforces per-account limits, so one account can't fill a free-tier
project for everyone: 2 MB of text per document, 5 MB of saved versions per
document, 25 MB and 20,000 documents per account, and 100 books per account.
The numbers live in `supabase_schema.sql` and `src/lib/limits.ts`, and a test
checks that they match.

---

## Tech stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript, Vite |
| Editor | TipTap (ProseMirror) |
| Styling | Tailwind CSS |
| Backend | Supabase (PostgreSQL, Auth, Realtime) |
| Drag and drop | dnd-kit |
| Export | pdfmake (PDF, with EB Garamond), docx (DOCX), own RTF and TXT writers |
| Animation | Motion |
| Validation | Zod |
| Tests | `node:test` with tsx, PGlite for the schema |
| Deploy | Vercel |

---

## Project structure

```
src/
├── App.tsx            # Main application: state, sync, shortcuts
├── components/        # Binder, Editor, Inspector, Corkboard, Outliner,
│                      # Scrivenings, CompositionMode, QuickSearch, modals
├── export/            # Compile, PDF, DOCX, RTF and TXT writers, fonts
├── extensions/        # TipTap extensions: paragraph focus, comments
├── hooks/             # Structural folders, composition prefs, viewport
├── lib/               # Supabase client, save queue (docWriter), conflicts,
│                      # limits, binder order, plain text, trash
└── utils/             # Icons, URL sanitizing
api/keep-alive.ts      # Daily cron that keeps the Supabase project awake
supabase_schema.sql    # Full schema: tables, RLS, limits, triggers
supabase/migrations/   # Incremental upgrades for existing installs
tests/                 # node:test suites
```

---

## Security

- Report vulnerabilities privately; see [SECURITY.md](SECURITY.md). Please don't
  open public issues for security problems.
- The `VITE_SUPABASE_ANON_KEY` shipped to the browser is public by design: the
  data is protected by Row Level Security, not by keeping that key secret.
- CI runs `supabase_schema.sql` on an in-memory Postgres and checks that one
  account can't read or change another's data and that every limit holds
  (`tests/schema-seguranca.test.ts`).
- Vercel serves the app with a strict Content Security Policy and the usual
  security headers (`vercel.json`).

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The project is in maintenance mode:
bug fixes are welcome; new features are unlikely to be merged soon.

---

## License

[MIT](LICENSE). Use it, fork it, build on it.

---

## Author

**Lucas Jonas Fernandes** · GitHub: [@luksjfernandes-ctrl](https://github.com/luksjfernandes-ctrl)
