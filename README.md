# Cheki Kiongozi

Cheki Kiongozi is a civic scorecard for Kenyan leaders. It keeps the People’s Grade separate from sourced public records and the proposed Evidence Grade. The working MVP includes a public voter flow, private admin review and data collection, a separate results workspace, printable scorecards, source-linked exports, persistent records and admin backups.

## Run the local demonstration

Install Node.js 20 or later, then run:

```powershell
npm run demo
```

Open the local address printed in the terminal (normally `http://127.0.0.1:4173`). The demo creates its own `data-demo` store and does not change `data/scorecard.json`. On first start, use the one-time setup link printed in the terminal to create the administrator.

Demo voter flow: enter any **test-only** 6–12 digit ID and a test phone number, accept the consent checkbox, then use the OTP shown on screen (`000000` by default). This is a simulation: it checks no identity database, sends no SMS, and verifies no real person. Use test data only. Demo mode is locked to localhost and refuses to start in production.

## End-to-end workflow

1. **Admin:** sign in, set the publication threshold and grade bands, review submitted ratings, count or exclude them, enter sourced money/audit/project/promise/reply records, then publish records after checking the source and reuse terms.
2. **Voter:** open `/vote` without an account, complete the configured identity check, grade a leader from 1–10, and see the private review state.
3. **Public results:** anyone can open `/results` and any leader scorecard without signing in. Only admin-published records and reviewed, threshold-qualified aggregate grades appear; private submissions stay hidden.
4. **Super Data:** filter records and download the public CSV. Admins can also download a private full backup. Keep private backups restricted; they contain account and voter records.

Admin data and decisions, ratings and results share the same persistent JSON store in `data/` (or `SCORECARD_DATA_DIR`). Each update preserves the prior version as `scorecard.json.bak`; copy backups to a restricted, separate location regularly. To start the non-demo app, run `npm start`. The first start prints an admin setup link. Sessions end when the server restarts.

## Automatic review

Every score is checked by the system when it is submitted (`review.mjs`). Scores that pass are published immediately; scores that trip a check are held in the admin review queue with the reason shown:

- all answers the same extreme value (all 1s or all 10s);
- an unusual surge for one leader (more than `REVIEW_SURGE_PER_HOUR`, default 25, in an hour and over three times their usual pace);
- one voter scoring more than 6 leaders in 10 minutes;
- a leader name that does not look like a name (digits, links, repeated letters).

Identity, one-score-per-leader and the home-area rule are enforced before a score is saved. Admins can still exclude any counted score. Set `REVIEW_MODE=manual` to hold every score for a person instead.

## Money trail

`/money` follows each county budget and NG-CDF allocation: allocated, released, spent, the part traced to published projects and purchases, the part spent but not yet traced, and the part not spent. Items show their status (completed, ongoing, stalled, not started, paid but not delivered). Residents can ask where money went; the count is public, the question text is private. Admins publish the office’s reply, or hide a question, under “Money questions” on `/admin`; replies then appear on the budget. Ask Kiongozi reads the same figures.

## Admin accounts

**Real deployment (`npm start`):** the first start prints a one-time link (`/setup?token=...`). Open it, enter your email and a password that meets the rules (12+ characters, at least 3 of lower/upper/digit/symbol, not common, not containing your email name), and confirm it. The link stops working once an admin exists.

**Demo (`npm run demo`):** a built-in demo admin exists (email `admin`, password `admin`) for walkthroughs only. Sign in with it, add your own admin under “Admin accounts & security” on `/admin`, then sign in as yourself.

**From the command line** (either mode; stop the server first, because a running server would overwrite the change when it next saves):

```
npm run create-admin -- you@example.org            # production data (./data)
npm run create-admin -- you@example.org --demo     # demo data (./data-demo)
npm run create-admin -- you@example.org --reset    # new password for an existing admin
```

The password is asked for without echoing (or read from `ADMIN_PASSWORD`) and stored only as a salted scrypt hash. A password below the rules is accepted only with `--temporary`: that account can sign in but cannot change anything until it sets a strong password (the admin page opens on “Change your password”).

After your first sign-in, under “Admin accounts & security”: change your password, and turn on two-step sign-in (scan nothing; type the setup key into Google Authenticator, Microsoft Authenticator or Authy, then enter the 6-digit code). From then on every sign-in needs the code. Adding another admin requires your own current password. Changing a password signs out your other sessions. Every sign-in, new admin and security change is written to the audit log.

## What Works library

`/works` lists programs that work, from Kenyan counties and other countries (marked **International**), with why they work, who runs them, cost, results and which counties could consider them. Each program has its own page (`/program?id=…`). Code: `works.mjs` (rules, matching), `works.js`, `program.js`, `programs.js` (cards on the home page, Money page and scorecards), `admin-works.js`.

- **Working vs Promising.** A program is shown as **Working** only with at least two years of results, a named source for every result, a comparison figure it beat (national average or similar areas, same years) and no serious unresolved audit finding. Anything short of that is **Promising**. A separate **Stalled or failing** list uses the same evidence standard.
- **Evidence labels** on every claim: Randomised evaluation, Independent evaluation, Audited, Official data, Self-reported by implementer. Press releases and social media posts are refused as evidence of results.
- **Status** (Running, Disrupted, In dispute, Paused, Stopped) sits at the top with a date and source. “Keep it running” appears only on Working programs whose status is Running. A program in dispute shows one neutral line for each side, each linked to an official statement or court record.
- **Currency.** Foreign costs need the rate to KSh and its date; the page shows both amounts.
- **Who.** The program and institution come first; the leader in office at launch appears with term dates. To hide leader names during a campaign, set `HIDE_LEADERS_IN_CAMPAIGN=true`, `CAMPAIGN_START=YYYY-MM-DD` and `CAMPAIGN_END=YYYY-MM-DD`.
- **“Could this work in your county?”** Transparent matching: a county is suggested when a problem the program solves (its indicator) is worse there than the national figure and its requirements (minimum budget, facility internet) are plausibly met, ranked by the size of the gap. Each suggestion explains itself in one line and says “could consider”, never “should adopt”. Scorecards show “Programs that could help here”. County profiles and national figures are added as JSON under “County profiles” on `/admin`; every figure needs a year and a source.
- **Review queue.** The admin quick form, the JSON import (an “Insert template” button shows every field) and the public “Suggest a program” form all go to the queue on `/admin`. Nothing is public until an admin approves it; who submitted and who approved is logged. Public suggestions are “noted for research”, never published directly.
- **Demo data** (`npm run demo`): eight programs in fictional places (“Demo County Lakeside”, “Demoland”) and placeholder county figures for Nakuru, Kisumu and Turkana, all labelled demo. When you add real programs, the hardest part is the comparison figure: without one, a program stays Promising.

Older “Programs that work” records were carried over into the library once on first start.

## Entering real data (admin)

On `/admin`:

- **Leader directory**: see “Leader directory sync” below. The CSV import (office, full name, county, area, https source) sends each line to the same review queue.
- **Budgets: add or update**: the whole amount (allocated, released, spent), the official source with page, and every item it paid for (title, project or purchase, category, budget, paid, status). Items can be pasted as CSV from a spreadsheet. It appears on the Money page on save.
- **Money questions**: publish the office’s reply or hide abuse.

## National budget

The Money page follows national projects through the full chain: planned target (Programme Based Budget), allocated → released → spent and pending bills (Controller of Budget), delivered vs target (ministry performance reports), and Auditor-General findings in the auditor’s own categories (unsupported, irregular, unaccounted-for, stalled, completed but not in use) with report page and Public Accounts Committee status. Programmes with no measurable target are labelled as such. The site never labels money “lost”. Admins import projects as JSON under “National budget projects” on `/admin` (an “Insert template” button shows the format); every project needs an https source and every audit finding its report link. Start with one sector or the largest 20–30 projects.

The **National budget page** (`/budget`, linked from the Money page) shows each financial year as a whole: (1) approved, revised, released and spent, the split between debt repayment, salaries, running costs and development, and revenue against target; (2) every budget speech promise as promised → released → spent → delivered; (3) each sector with allocation, spending, targets met and the ministry and Cabinet Secretary, linking to its projects; (4) money moved by supplementary budgets, from where to where; (5) Auditor-General findings per ministry in the auditor’s categories, with what the Public Accounts Committee did; (6) a year-on-year comparison (for example, whether debt repayment is crowding out development), with a table view. Every section links to its report and page. Admins add a year as JSON under “National budget year” on `/admin` (template button provided). Ask Kiongozi answers questions about the whole budget from the same figures.

## Leader directory sync

Keeps the names and official photos of MPs, Senators, Woman Representatives, Governors and MCAs up to date from official sites only, with a human approval step. **No change to a name or photo goes live until an admin approves it.**

- **Sources** (`directory/adapters/`): Parliament of Kenya member lists (MPs and Woman Representatives, Senators) and county assembly sites (Nairobi to start). The Council of Governors site blocks automated access in its robots.txt, so Governors, by-elections and Gazette notices come in through the CSV import with the official link as the source. These gaps are listed in the coverage report. News sites, social media and search-engine images are never used.
- **Polite fetching** (`directory/fetcher.mjs`): obeys robots.txt, identifies itself as `ChekiKiongoziBot` with a link to the method page (set `PUBLIC_URL`), waits 3 s between requests to a site, caches pages and revalidates them, and retries with backoff.
- **Schedule**: weekly by default (`DIRECTORY_SYNC_DAYS=7`); off in the local demo unless `DIRECTORY_SYNC=on`; `DIRECTORY_SYNC=off` turns it off anywhere. Admins can also press “Run sync now” on `/admin`. Preview without saving anything: `npm run sync-directory -- --pages 2`.
- **Change proposals**: new leader, name change, new photo, seat vacated, leader replaced, each with the source link. Seats missing from a source are proposed as vacated only after a complete run that found at least 80% as many members as last time, so a broken page cannot empty the directory. Rejected changes are not proposed again.
- **Review** on `/admin`: old and new side by side (name, photo, source, profile), Approve / Reject, edit the name or office before approving. Bulk approval covers only new names and photos with no warnings. Every decision is logged with who and when.
- **History**: each leader has terms with start and end dates. A replaced leader’s term is ended, never deleted, so old scorecards still show who held the seat. Only name, office, term, official photo and sources are stored, the same for every leader whatever their party.
- **Photos** (`directory/photos.mjs`, uses `sharp`): downloaded only from the adapter’s own official host, cropped to a square head-and-shoulders frame, stored as WebP (20–40 KB) with the source URL and terms. Cards show initials when there is no photo or in low-data mode. Alt text reads “Office, Area: Name”.
- **Name matching** (`directory/names.mjs`): ignores titles and honours (Hon., Sen., Dr., Eng., Amb., H.E., CBS, EGH…), word order and case; initials and one-letter spelling differences are flagged as “likely” for a person to check, never treated as the same person automatically.
- **Public reports**: every leader card and scorecard has a “Wrong name or photo?” link that adds a report to the same queue.
- **Coverage report** on `/admin`: for each office and county, seats with an approved name and photo, last checked dates, and which sources failed. MCAs will have gaps.
- **Adding a county assembly**: see the steps at the top of `directory/adapters/county-assembly.mjs` (usually a few lines of config plus a saved copy of the page for the tests).

## Tests

`npm test` runs the tests in `test/` (directory adapters against saved copies of the official pages, change detection, name matching, robots.txt and fetcher behaviour; What Works inclusion criteria, status rules, currency conversion and matching). They never contact live websites.

## Counties, constituencies and wards

`assets/kenya-areas.json` holds all 47 counties, 290 constituencies and 1,450 wards from The National Assembly Constituencies and County Assembly Wards Order, 2012 (Legal Notice 14 of 2012), via github.com/pkiage/data-Kenya-Counties-Constituencies-Wards. Residents pick their constituency and ward from these lists, and the server rejects a constituency that is not in the chosen county or a ward that is not in the chosen constituency. Check it against IEBC’s current list after any boundary review.

## Link previews

Every page sends Open Graph and X card tags, so shared links unfold into a large preview. Leader scorecard links carry that leader’s live grade in the title and description. The preview image is `assets/og-card.jpg`. Behind a proxy, set `X-Forwarded-Proto` so preview links use https.

## Shareable scorecards

Every leader page (`/scorecard`), every leaderboard card (`/results`) and the end of the scoring flow (`/vote`) has a share button. Shared cards always show the leader’s combined score from all residents, never one person’s answers. It draws a scorecard image in three sizes (post 1080×1350, wide 1600×900 for X, story 1080×1920) with the grade, category bars, focus areas and hashtags, and offers download, phone share, “Post on X” and WhatsApp. Demo data is stamped “DEMO DATA” on the image.

## Insights (data)

`/insights` shows a leader × service heatmap, where each leader should focus next, and published spending against resident scores (“money not felt”, “under-funded need”, “money showing results”). `/api/insights` returns the JSON and `/api/insights.csv` the download. Only reviewed scores count, a leader needs at least `INSIGHTS_MIN_VOTES` residents (default 5), and a service needs at least 5 ratings before its score is shown. Signals are prompts for questions, not proof of waste.

## Identity and double voting

Raw ID and phone numbers are never stored. At verification the server computes keyed hashes (HMAC, key in `IDENTITY_HASH_SECRET`) and looks them up in a separate identity store (`identities.json`), which maps them to a random voter token. Scores in `scorecard.json` carry only that token, so the scores file alone cannot be linked to a person. The same ID with a new phone, or the same phone with a new ID, is refused and recorded as a flag (without the numbers). Identity rows from closed financial years are deleted at startup.

Each verified voter has one home area per financial year, stored with their token in the identity store and set by their first score: county-wide offices (Governor, Senator, Woman Rep, CEC, Chief Officer) only in their county, MP and NG-CDF Manager only in their constituency, MCA and Ward Administrator only in their ward. Counties are matched to the official list of 47. In this pilot the home area is self-declared at the first score; a real launch should take it from the voter register. Keep `identities.json` and the HMAC key in separate, restricted places.

## Ask Kiongozi (AI civic guide)

The landing page guide answers questions such as “Who fixes the potholes on my road?” and links to scoring the responsible office. Without configuration it uses a built-in guide (`guide.mjs`), so it works offline and in demos.

To answer with Claude, run `npm install` and set an Anthropic credential before starting the server:

```powershell
$env:ANTHROPIC_API_KEY = "sk-ant-..."
npm run demo
```

It uses `claude-opus-5-5` with structured JSON output and the server-side refusal fallback. Questions are rate-limited (20 per 15 minutes per visitor), capped at 400 characters, not stored, and sent to Anthropic only when a credential is set. Any API error falls back to the built-in guide. Set `CK_AI_GUIDE=off` to force the built-in guide.

## Before a real voter pilot

The simulated voter check is only for walkthroughs. A real pilot needs an authorized Kenyan identity-check provider, its OTP delivery, the required privacy review and provider credentials. Configure the server variables documented in [IDENTITY-VERIFICATION.md](IDENTITY-VERIFICATION.md); never turn on demo mode for real voters. The application does not connect directly to the National Registration Bureau.

The admin must publish the approved threshold and grade bands before public grades appear. Admin settings persist and are logged. The demo defaults are for testing only. Voter-declared county/ward is not an official eligibility check. Professional field verification, government data feeds, USSD/SMS access, payments, managed database hosting and legal/DPIA approval are not implemented integrations. Do not label reported project status as independently verified.

Public records require an HTTPS source, human review, reuse-terms clearance and a page/table locator for amounts. Four sample Njoro NG-CDF entries are loaded as private drafts, not proof of completed work; see [SAMPLE-DATA-SOURCES.md](SAMPLE-DATA-SOURCES.md). The “Ask Kiongozi” civic guide on the landing page explains which office handles a problem and links to scoring that office. It never processes voter submissions, verifies identities or calculates grades. Never sell voter IDs, phone numbers, individual ratings, identity hashes or private comments. The intended data product is sourced public records and safe aggregates.

This is an operable local MVP for a supervised demonstration and workflow pilot. Before exposing it to the public internet, move to a managed database/session store, HTTPS deployment, managed secrets, account recovery, monitoring, tested restore procedures and a security/privacy review.
