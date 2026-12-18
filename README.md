# Kertas

Kertas ("paper" in Malay and Indonesian) is a browser-only resume builder that produces PDFs applicant tracking systems (ATS) can read.
Importing and checking use plain, deterministic rules, and the app works fully without AI. An **optional AI assistant**
uses your own API key (see below). No account and no app server are needed: resume data stays in the browser
(it autosaves to `localStorage`) unless you turn on AI, in which case only the text a feature needs goes straight to your AI provider.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit + round-trip tests
npm run build      # static site in dist/ (host anywhere)
```

## Features

- **Import from LinkedIn**: upload the PDF from *Profile → More → Save to PDF*. The parser in `src/import/linkedinPdf.ts` reads LinkedIn's two-column layout.
- **Import an existing resume** as a PDF, Word `.docx` or `.txt` file, or drag and drop it anywhere on the page (`src/import/resumeParser.ts`).
  Fields the parser is unsure about are highlighted for review. Text it couldn't place is listed so you can copy it.
- **Live preview** of the real PDF (`@react-pdf/renderer` draws it, and `pdf.js` shows it).
- **3 ATS-safe templates**: Classic, Modern and Compact. All use one column, standard fonts, standard headings and selectable text, with no tables, images or hyphenation.
- **ATS checklist** of rule-based checks (`src/ats/rules.ts`). Click an item to jump to the field.
- **Bullet check** under each job's and project's bullet points (`src/ats/bullets.ts`, no AI): flags weak openings
  ("Responsible for", "Helped", "Worked on"), bullets that don't start with an action verb, "I"/"we", filler words,
  repeated opening verbs, very short or long bullets, and bullets without a number. Where a rewrite is safe
  ("Responsible for managing…" → "Managed…", in present tense for a current job), it offers it as a one-click fix
  with Undo. The checklist adds two tips from it: start job bullets with action verbs, and give at least half a number.
- **What the ATS sees** (a switch at the top of the ATS check tab): the downloadable PDF is read back with the built-in
  importer, the way an applicant tracking system reads it, and every field is compared with what you wrote
  (`src/ats/readBack.ts`). Details read differently are marked with a "Go to" button, and the plain text it read can be copied.
- **Several resumes**: the switcher above the editor lists them. **Copy for another job** duplicates the open resume
  with its own job posting and cover letter, and resumes can be renamed or deleted (with Undo).
- **Cover letter** for each resume (the **Resume / Cover letter** switch above the editor). It uses the resume's name,
  contact details and template, adds the date, greeting and sign-off, and downloads as its own PDF.
- **Layout options**: text size, margins, Letter or A4 paper, and date format. Sections can be reordered or hidden, and you can add custom sections.
- **Backup / restore** of every resume, job posting and cover letter to a `.json` file. Restoring adds the resumes in the
  file and replaces nothing; older single-resume backups still work. **Start over** deletes all resumes on the device.

## Optional AI assistant (bring your own key)

Click **Add AI** in the toolbar and choose **Claude (Anthropic)**, **OpenAI**, **Google Gemini**, **OpenRouter**, or
**Other (OpenAI-compatible)** for a local server such as Ollama or LM Studio. Paste your API key, pick a model
(**Load list** fetches the models your key can use), and click **Test connection**.

- **Read imported files with AI**: the file's text is sent to the provider, which fills in the fields. The import
  review shows who filled them in and lets you switch to the built-in reader. If the AI fails, the built-in reader is used.
- **Write with AI** in the header of each job's and project's bullet points (it says **Improve with AI** once there are
  bullets). Type rough notes, one per line (for example "Develop a finance tracker mobile app"). The AI asks 3 to 5
  follow-up questions about results, scale, tools and your role ("Did it save the company money or time?"). If an
  answer is still vague, it asks a few more, for up to three rounds, then writes the bullet points straight in (with Undo).
- **Write with AI** in the Summary header (or the AI menu) asks no questions: pick or type how the summary should
  introduce you ("Software engineer with 5 years of experience"; suggestions come from your resume), and the AI writes
  it as a short pitch to the hiring manager.
- **Tailor to a job** (right-hand tab): paste a job posting to see matched and missing keywords, skills to add, and a tailored summary.
  The posting is saved with the resume, so each resume can aim at a different job.
- **Write my cover letter** (cover letter view): from the resume and that resume's job posting, plus anything you want
  to mention, the AI writes 250 to 350 words without greeting or sign-off (the app adds them). It never sends your contact details.
- **Interview prep** (a third tab, **Resume / Cover letter / Interview prep**, shown only when AI is set up): likely
  questions for that resume's job posting in four groups (about you, your experience, the job, questions to ask them),
  talking points drafted from the resume, and a practice panel with a stopwatch, quick checks while you type (speaking
  time, a number, "I" versus "we") and AI feedback on your answer. Questions, notes and the last practice answer are
  saved with each resume and kept in backups. If AI is turned off, the tab is hidden and the prep stays saved.

While the AI works, a full-screen overlay shows what it is doing and blocks the rest of the page; **Stop** (or Esc)
cancels the request. Every suggestion is shown for review and can be edited; nothing changes until you apply it. The prompts tell the model never to invent
facts or numbers. The writing tools never send your name or contact details; only importing sends the whole file.
Requests go directly from the browser to the provider (`src/ai/providers.ts`). The key stays in `localStorage` only if
"Remember my key" is ticked; it is never included in backups.

To try the AI features without a key, run `node scripts/mock-ai-server.mjs` and choose **Other (OpenAI-compatible)** with
the address `http://localhost:5199/v1`. It returns canned answers. Set `DELAY_MS=8000` to slow it down and see the overlay.

## How the import is tested

`tests/roundtrip.test.tsx` renders a full resume with each template, reads the PDF back with the importer,
and requires the result to match exactly. This proves the exported PDFs are machine-readable in the right order.
`npx vite-node scripts/make-fixtures.tsx` writes sample files to `tests/fixtures/files/` for manual testing.

## Known limits

- The LinkedIn parser is tested against a mock built to LinkedIn's export layout. Check it against a real export,
  because LinkedIn can change its PDF format.
- The PDF fonts (Helvetica/Times) cover English and Western European text. Other scripts (for example Chinese, Arabic
  or Cyrillic) are simplified or dropped, and the checklist warns when this happens.
- Scanned (image-only) PDFs and old `.doc` files can't be imported. The app explains this when it happens.
- Two-column resumes may import with mixed-up lines.
- AI answers depend on the model you choose and can contain mistakes, so review every suggestion.
