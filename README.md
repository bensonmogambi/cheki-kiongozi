<h1 align="center">🗳️ Cheki Kiongozi</h1>

<p align="center">
  <b>A civic scorecard for Kenyan leaders</b><br/>
  Residents grade their leaders · Sourced public records follow the money · Offices answer in public
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node 20+" />
  <img src="https://img.shields.io/badge/Storage-JSON-555555?style=for-the-badge" alt="JSON store" />
  <img src="https://img.shields.io/badge/Access%20to%20Information%20Act-2016-006600?style=for-the-badge" alt="Access to Information Act 2016" />
  <img src="https://img.shields.io/badge/Pilot-Nakuru-BB0000?style=for-the-badge" alt="Nakuru pilot" />
  <img src="https://img.shields.io/badge/AI%20guide-Claude-D97757?style=for-the-badge" alt="Claude AI guide" />
  <img src="https://img.shields.io/badge/Status-MVP-F7931E?style=for-the-badge" alt="MVP" />
</p>

---

## 📖 Overview

Cheki Kiongozi keeps the **People's Grade** separate from **sourced public records** and the proposed **Evidence Grade**.

The working MVP includes:
- a public voter flow;
- private admin review and data collection;
- a separate results workspace;
- printable scorecards;
- source-linked exports;
- persistent records and admin backups.

> ⚠️ **This is an operable local MVP for a supervised demonstration and workflow pilot.** The voter identity check is simulated. See [Before a real voter pilot](#-before-a-real-voter-pilot).

<!-- Add screenshots: save them in docs/screenshots/ and uncomment -->
<!--
<p align="center">
  <img src="docs/screenshots/scorecard.png" width="48%" />
  <img src="docs/screenshots/money.png" width="48%" />
</p>
-->

## 🌍 About the Project

**What problem does this solve, and for whom?**
Kenyans elect leaders every five years but have few ways to judge them in between. Budget figures are buried in PDFs, potholes and dry taps get reported to no one in particular, and requests for public documents often go unanswered. Cheki Kiongozi is for **residents** who want a say, **journalists and civil society** who need sourced data, and **public offices** that want to show their record.

**How does it work, in plain words?**
A resident verifies once, then grades the leaders for their own county, constituency or ward from 1 to 10. On the Money page they can see what their county was given, what it spent and which projects that money paid for, each figure linked to the official document and page. If a road is broken or a tap is dry, they report it and it goes to the right office by email. If they want a contract or budget document, the site sends a formal request under the Access to Information Act and counts down the legal deadline. Offices reply through a private link, and residents confirm whether the problem was actually fixed.

**Why does it matter, and what makes it different?**
It turns opinions and paperwork into one public record. What residents feel (the **People's Grade**) is kept separate from what the documents show (the **Evidence Grade**), so neither drowns out the other. Nothing is guessed: missing data says "Not reported", not zero. It is fair to leaders, too: offices can reply, money is never labelled "lost", and every leader is treated the same whatever their party.

## ✨ Highlights

| | |
|---|---|
| 🧑‍⚖️ **People's Grade** | Verified residents grade leaders from 1 to 10. Every score is checked automatically, and suspicious ones are held for a person to review. |
| 💰 **Money trail** | County budgets, NG-CDF and the national budget, following money from allocated to released, spent, traced and delivered |
| 📨 **Information requests** | Built on the **Access to Information Act, 2016**, with its deadlines, extensions, transfers and Commission review |
| 🕳️ **Report a problem** | FixMyStreet-style reports routed to the right office by daily email, with resident-confirmed "days to fix" |
| 📸 **Residents verify projects** | Tracka-style project checks with photos, a blurring tool, and fair "could not find it" findings |
| 📚 **What Works library** | Evidence-graded programmes, with transparent "could this work in your county?" matching |
| 🔄 **Leader directory sync** | Names and photos from official sites only, with every change approved by a person |
| 🔐 **Privacy by design** | Raw ID and phone numbers are never stored, locations are rounded to 100 m, and photos are stripped and blurred |
| 🤖 **Ask Kiongozi** | An AI civic guide ("Who fixes the potholes on my road?") with a built-in offline fallback |
| 📊 **Real Nakuru data** | Every figure read from an official document with its page, and nothing estimated |

## 📑 Contents

- **Getting started:** [Quick start](#-quick-start-local-demonstration) · [End-to-end workflow](#-end-to-end-workflow) · [Admin accounts](#-admin-accounts) · [Tests](#-tests)
- **Scoring:** [Automatic review](#-automatic-review) · [Identity & double voting](#-identity-and-double-voting) · [Insights](#-insights-data) · [Shareable scorecards](#-shareable-scorecards)
- **Money:** [Money trail](#-money-trail) · [National budget](#-national-budget) · [Real data (Nakuru pilot)](#-real-data-nakuru-pilot) · [Entering real data](#️-entering-real-data-admin)
- **Residents & offices:** [Ask for documents](#-ask-for-documents-information-requests) · [Report a problem](#️-report-a-problem) · [Residents verify projects](#-residents-verify-projects)
- **Knowledge:** [What Works library](#-what-works-library) · [Ask Kiongozi](#-ask-kiongozi-ai-civic-guide)
- **Data:** [Data explorer](#-your-data-data-explorer) · [Leader directory sync](#-leader-directory-sync) · [Counties, constituencies & wards](#️-counties-constituencies-and-wards) · [Link previews](#-link-previews)
- **Going further:** [Before a real voter pilot](#-before-a-real-voter-pilot)

---

## 🚀 Quick Start (local demonstration)

Install **Node.js 20 or later**, then run:

```powershell
npm run demo
```

Open the local address printed in the terminal (normally **http://127.0.0.1:4173**).

- The demo creates its own `data-demo` store and **does not change** `data/scorecard.json`.
- A built-in demo admin exists: email **`admin`**, password **`admin`** (walkthroughs only). On first start, a one-time setup link is also printed in the terminal.

### 🧪 Demo voter flow

1. Enter any **test-only** 6–12 digit ID and a test phone number.
2. Accept the consent checkbox.
3. Use the OTP shown on screen (**`000000`** by default).

> ⚠️ This is a **simulation**: it checks no identity database, sends no SMS, and verifies no real person. Use test data only. Demo mode is locked to localhost and refuses to start in production.

### ▶️ Non-demo app

```powershell
npm start
```

The first start prints an admin setup link. Sessions end when the server restarts.

---

## 🔁 End-to-End Workflow

| # | Who | What they do |
|---|---|---|
| 1 | **Admin** | Sign in, set the publication threshold and grade bands, review submitted ratings, count or exclude them, enter sourced money/audit/project/promise/reply records, then publish records after checking the source and reuse terms. |
| 2 | **Voter** | Open `/vote` without an account, complete the configured identity check, grade a leader from 1–10, and see the private review state. |
| 3 | **Public** | Anyone can open `/results` and any leader scorecard without signing in. Only admin-published records and reviewed, threshold-qualified aggregate grades appear; private submissions stay hidden. |
| 4 | **Super Data** | Filter records and download the public CSV. Admins can also download a private full backup. |

> 🔒 Keep private backups restricted: they contain account and voter records.

**Storage:** admin data and decisions, ratings and results share the same persistent JSON store in `data/` (or `SCORECARD_DATA_DIR`). Each update preserves the prior version as `scorecard.json.bak`. Copy backups to a restricted, separate location regularly.

---

## 🧑‍⚖️ Scoring

### 🤖 Automatic review

Every score is checked by the system when it is submitted (`review.mjs`). Scores that pass are published immediately. Scores that trip a check are held in the admin review queue, with the reason shown:

- all answers the same extreme value (all 1s or all 10s);
- an unusual surge for one leader (more than `REVIEW_SURGE_PER_HOUR`, default 25, in an hour and over three times their usual pace);
- one voter scoring more than 6 leaders in 10 minutes;
- a leader name that does not look like a name (digits, links, repeated letters).

Identity, one-score-per-leader and the home-area rule are enforced before a score is saved. Admins can still exclude any counted score. Set `REVIEW_MODE=manual` to hold every score for a person instead.

### 🪪 Identity and double voting

- **Raw ID and phone numbers are never stored.** At verification the server computes keyed hashes (HMAC, key in `IDENTITY_HASH_SECRET`) and looks them up in a separate identity store (`identities.json`), which maps them to a random voter token.
- **Scores can't be traced to a person.** Scores in `scorecard.json` carry only that token, so the scores file alone cannot be linked to anyone.
- **Double voting is blocked.** The same ID with a new phone, or the same phone with a new ID, is refused and recorded as a flag (without the numbers).
- **Old identities are removed.** Identity rows from closed financial years are deleted at startup.

**Home area:** each verified voter has one home area per financial year, stored with their token in the identity store and set by their first score.

| Office | Voter must live in the same… |
|---|---|
| Governor, Senator, Woman Rep, CEC, Chief Officer | County |
| MP, NG-CDF Manager | Constituency |
| MCA, Ward Administrator | Ward |

Counties are matched to the official list of 47. In this pilot the home area is self-declared at the first score; a real launch should take it from the voter register. Keep `identities.json` and the HMAC key in separate, restricted places.

### 📊 Insights (data)

`/insights` shows a leader × service heatmap, where each leader should focus next, and published spending against resident scores ("money not felt", "under-funded need", "money showing results").

- `/api/insights` returns the JSON and `/api/insights.csv` the download.
- Only reviewed scores count. A leader needs at least `INSIGHTS_MIN_VOTES` residents (default 5), and a service needs at least 5 ratings before its score is shown.
- Signals are prompts for questions, not proof of waste.

### 📤 Shareable scorecards

Every leader page (`/scorecard`), every leaderboard card (`/results`) and the end of the scoring flow (`/vote`) has a share button.

- Shared cards always show the leader's **combined score from all residents**, never one person's answers.
- It draws a scorecard image in three sizes (post 1080×1350, wide 1600×900 for X, story 1080×1920) with the grade, category bars, focus areas and hashtags.
- It offers download, phone share, "Post on X" and WhatsApp.
- Demo data is stamped "DEMO DATA" on the image.

---

## 💰 Money

### 🧾 Money trail

`/money` follows each county budget and NG-CDF allocation: allocated, released, spent, the part traced to published projects and purchases, the part spent but not yet traced, and the part not spent.

- Items show their status: completed, ongoing, stalled, not started, or paid but not delivered.
- Residents can ask where money went. The count of questions is public; the question text is private.
- Admins publish the office's reply, or hide a question, under "Money questions" on `/admin`. Replies then appear on the budget.
- Ask Kiongozi reads the same figures.

### 🏛️ National budget

<details>
<summary><b>National projects on the Money page</b></summary>

The Money page follows national projects through the full chain:

1. **Planned target** (Programme Based Budget)
2. **Allocated → released → spent**, and pending bills (Controller of Budget)
3. **Delivered vs target** (ministry performance reports)
4. **Auditor-General findings**, in the auditor's own categories (unsupported, irregular, unaccounted-for, stalled, completed but not in use), with report page and Public Accounts Committee status

Programmes with no measurable target are labelled as such. **The site never labels money "lost".**

Admins import projects as JSON under "National budget projects" on `/admin` (an "Insert template" button shows the format). Every project needs an https source, and every audit finding its report link. Start with one sector, or the largest 20–30 projects.

</details>

<details>
<summary><b>The National budget page (<code>/budget</code>)</b></summary>

Linked from the Money page, it shows each financial year as a whole:

1. Approved, revised, released and spent; the split between debt repayment, salaries, running costs and development; and revenue against target.
2. Every budget speech promise, as promised → released → spent → delivered.
3. Each sector with allocation, spending, targets met, and the ministry and Cabinet Secretary, linking to its projects.
4. Money moved by supplementary budgets, from where to where.
5. Auditor-General findings per ministry in the auditor's categories, with what the Public Accounts Committee did.
6. A year-on-year comparison (for example, whether debt repayment is crowding out development), with a table view.

Every section links to its report and page. Admins add a year as JSON under "National budget year" on `/admin` (template button provided). Ask Kiongozi answers questions about the whole budget from the same figures.

</details>

### 📍 Real data (Nakuru pilot)

`real-data.mjs` loads sourced Nakuru records on start-up, in both demo and live mode. Each record is added only if missing, so admin corrections are kept. **Every figure was read from the linked official document on 26 Nov 2026, and nothing is estimated.**

<details>
<summary><b>County development budget, FY 2024/25</b></summary>

Sources: Nakuru County Treasury's Q4 Budget Progress Review Report and the Mwananchi Guide 2024/25.

- KSh 9,310,143,003 allocated (revised); KSh 3,616,293,400 spent (39%).
- Seven official facts, each with its page: the whole budget, whole spending (65%), own-source revenue, project status counts, and the departments that spent least.
- Ten items: the Njoro industrial park with its reported spending, and nine named allocations whose payments the county has not yet reported. These show "Not reported", not zero.

</details>

<details>
<summary><b>NG-CDF FY 2024/25</b></summary>

The approved allocation for all 11 Nakuru constituencies, from the NG-CDF Board's records as published by Mzalendo. Released and spent amounts are not published, so the site says "Not published yet".

</details>

<details>
<summary><b>Leaders</b></summary>

Governor Susan Kihika (county website), the Senator, the Woman Representative and the 11 MPs. The MPs, Senator and Woman Representative come from Parliament's member lists, read with the project's own parser, and each links to the official profile.

</details>

<details>
<summary><b>National budget FY 2024/25 (<code>/budget</code>, "official figures")</b></summary>

Sources: the Controller of Budget's National Government Budget Implementation Review Report FY 2024/25 (Parliament Library copy, a scan) and the Budget Statement of 13 June 2024.

- **Totals:** approved KSh 4.49 trillion, revised KSh 4.37 trillion, released KSh 3,986.70 billion (95% of net estimates, as reported), spent KSh 4,031.11 billion (94%, as reported).
- **Where the money went:** debt KSh 1,585.17 billion, salaries KSh 645.50 billion, development KSh 545.80 billion, and the remainder.
- **Tax:** KSh 2,257,811,663,464 collected against a target of about KSh 2.31 trillion.
- **Promises:** eight budget-speech promises with their pages, including the report's finding that Free Day Secondary Education spent 33% of its revised budget.
- **Sectors:** spending and the reported percentage for all ten. Only Education's allocation is shown, because the other nine are not legible in the scan and are not guessed.
- **Budget changes:** the largest changes by ministry.
- **Method:** figures come from the report's text, never its scanned tables, and are cross-checked: debt, salaries, development and the remainder add up to total spending, and releases add up from the four parts the report lists.
- **Audit:** the section links to the Auditor-General, whose site was down when checked. No audit figures are shown until they can be read.
- **Updates:** the official year has a version number, so a corrected version replaces older copies automatically unless an admin has edited it.

</details>

<details>
<summary><b>Office contact and sample data</b></summary>

- **Office contact:** the county's only published address, info@nakuru.go.ke (from its contact page). It starts **switched off** under Office contacts, so nothing is emailed until you switch it on.
- **Sample data:** `/admin` → Data → "Show sample (demo) data on the public site" hides every DEMO record from public pages, so only real records show. Resident scores are not affected.

</details>

### ✍️ Entering real data (admin)

On `/admin`:

- **Leader directory:** see [Leader directory sync](#-leader-directory-sync). The CSV import (office, full name, county, area, https source) sends each line to the same review queue.
- **Budgets, add or update:** the whole amount (allocated, released, spent), the official source with page, and every item it paid for (title, project or purchase, category, budget, paid, status). Items can be pasted as CSV from a spreadsheet. It appears on the Money page on save.
- **Money questions:** publish the office's reply or hide abuse.

---

## 🏘️ Residents & Offices

### 📨 Ask for documents (information requests)

*Adapted from mySociety's WhatDoTheyKnow.* `/requests` (the "Requests" menu link, and "Request the documents" on every budget) lets residents ask a public office for budget documents, payment records, project files or contracts under the **Access to Information Act, 2016** (Cap. 7M; text checked against the Kenya Law consolidation as at 31 Dec 2022).

<details open>
<summary><b>⚖️ The law, as built in (<code>requests.mjs</code>)</b></summary>

| Rule | Section |
|---|---|
| A request is in writing, with enough detail to identify the records | s.8 |
| No reason is needed | s.4(2) |
| No fee to ask | s.12(1) |
| A decision is due within **21 days** | s.9(1) |
| …or within **48 hours** where life or liberty is concerned | s.9(2) |
| The office can extend **once**, by up to **14 days**, giving a reason | s.9(3) |
| …or **transfer** the request to the office that holds the information; the deadline still counts from the first request | s.10 |
| **No answer in time counts as a refusal** | s.9(6) |
| The requester can ask the **Commission on Administrative Justice** to review it within **30 days**. The page links to the Commission's Access to Information Center. | s.14 |

</details>

<details>
<summary><b>How requests work</b></summary>

- **Review:** `/admin` → Reports → Information requests. The reviewer checks that a request asks for public records, not personal information, can tidy the wording, chooses the office, and approves it. A formal request email (one per request, citing the Act, with the office's reply link) goes into the outbox. The 21 days start when it is sent.
- **Office replies:** through the same private reply link as problem reports. An office can acknowledge, extend, provide the information (with https links to documents), provide part of it with reasons, refuse with reasons, or transfer. Replies that arrive by ordinary email or post can be recorded by an admin.
- **Requester:** gets a private link, and can say whether the answer is complete. If it isn't, or the office refused or stayed silent, the page shows the last date to ask the Commission for a review.
- **Who requests are made by:** the Act gives the right to citizens (s.4), so requests are sent in the name of one named Kenyan citizen. Set it with `REQUESTS_REQUESTER_NAME`. Until it is set, approved requests wait in the outbox. Demo mode never sends requests.
- **Figures per office:** requests sent, answered, on time, refused, no answer in time, and still waiting.
- **Limits:** 3 new requests per 15 minutes per connection.

</details>

### 🕳️ Report a problem

*Adapted from mySociety's FixMyStreet.* `/problems` (the "Problems" menu link) lets residents report a pothole, broken streetlight, dry tap, garbage, a dispensary or market problem, an ECDE centre, or a school building. Ask Kiongozi links there when a question is about one of these.

<details>
<summary><b>Reporting, review and routing</b></summary>

- **Report:** the resident chooses the type, county → constituency → ward, says exactly where, and describes it. A photo and the problem's location (rounded to about 100 m) are optional. No account is needed. The resident gets a **private link** to follow the report and confirm the fix.
- **Review:** `/admin` → **Reports** → Problem reports. The reviewer removes names of private people, blurs faces and number plates (the same tool as project checks), checks which office it goes to, and publishes. Rejected reports, and their photos, are never public.
- **Routing:** county departments handle roads, streetlights, water, waste, health, markets and ECDE; the constituency's NG-CDF office handles school buildings. An office can take "Something else" as a fallback. Only offices in **Office contacts** receive reports. Each needs an official email address and an https link to the page that publishes it. A report with no verified office is published but waits, and those days don't count against anyone.

</details>

<details>
<summary><b>Emails to offices</b></summary>

- **Daily email:** from 07:00 East Africa Time, each office gets one email listing its new reports. It includes the place, description, a map link, the photo, the public page and the office's private **reply link**. **Prepare emails now** builds them immediately.
- **Without an email service** (and always in demo mode), emails wait in the outbox. Copy one, send it from your own email, then press **I sent this myself**.
- **Automatic sending:** set `MAIL_PROVIDER` (`brevo` or `postmark`), `MAIL_API_KEY`, `MAIL_FROM` (an address on your domain, verified with the provider) and `PUBLIC_BASE_URL` (the site's https address).

</details>

<details>
<summary><b>Replies, fixes and "days to fix"</b></summary>

- **Office replies:** through the reply link, with no account: "We have seen this", "Work has started", "Fixed" (a note is required), or "Not our office" (they say which office; the report is re-routed and its clock resets). Make a new reply link from Office contacts if one leaks. The page removes the link from the address bar.
- **Residents confirm fixes:** when an office says "Fixed", anyone can answer "Yes, it's fixed" or "No, still broken", with an optional photo (reviewed before it's shown). A dispute reopens the report and the clock keeps running. A fix nobody disputes within 14 days counts as fixed.
- **Days to fix** counts from the day the office was actually emailed, not from the day of the report, and only for fixes residents accepted. The median is shown once an office has 3 fixes. The table on `/problems` also shows reports with no reply after 7 days. The Governor's and MP's scorecards show the same figures for their offices, separately from residents' scores.

</details>

<details>
<summary><b>Privacy, demo and code</b></summary>

- **Privacy:** the public never sees who reported a problem or its exact location; the office and reviewer see the rounded location. Photos are cleaned of camera data.
- **Limits:** 4 reports and 10 fix answers per 15 minutes per connection.
- **Demo:** a Nakuru pilot with 4 offices (addresses end in `.invalid`, so nothing can be delivered) and 7 reports in different states.
- **Code:** `problems.mjs` (rules, email), `problems.js` / `problems.html` (public), `office.js` / `office.html` (office replies), `admin-problems.js` (review, contacts, outbox), tests in `test/problems.test.mjs`.

</details>

### 📸 Residents verify projects

*Adapted from BudgIT's Tracka (Nigeria).* Every county/NG-CDF budget item and every national project on `/money` has a **Verify this project** button. A resident says what they saw, adds a photo they took, and can add a note and their location. No account or ID is needed.

The choices are: built and in use · built, not in use · work going on · started, no work going on · could not find it.

<details>
<summary><b>Photos, review and fair findings</b></summary>

- **Photos:** the page resizes the photo before uploading, so the original file, and the GPS data it may carry, never leaves the phone. The server re-encodes it as WebP, which strips any camera data that is left. Photos need the optional `sharp` package; without it, the button says checks aren't switched on.
- **Review:** nothing is public until a person reviews it on `/admin` → Money → **Resident project checks**. The reviewer drags boxes over faces, children, number plates and house numbers and presses **Blur marked areas**. Each area is reduced to a few blurred blocks and the unblurred original is deleted. **Publish** stays disabled until the reviewer confirms that nothing recognisable remains. A rejected check's photo is deleted. A published check can be withdrawn later.
- **Privacy:** a location is rounded to about 100 m, shown only to the reviewer, and deleted once the check is decided. Who sent a check is stored only as a keyed hash, used to tell different residents apart and to allow one check per project per resident every 30 days. Checks from a verified voter are tagged "Verified resident".
- **Fair findings:** "Could not find it" is shown as a finding only after two different residents report it. Until then the item reads "needs 1 more check". Each item shows the most-reported observation, the count of each, and the photos.
- **Limits:** 5 checks per 15 minutes per IP address, and photos of at most about 3 MB after resizing.
- **Code:** `checks.mjs` (rules, photo cleaning and blurring), `checks.js` (Money page), `admin-checks.js` (review), tests in `test/checks.test.mjs`. Demo mode seeds five labelled demo checks with placeholder pictures.

</details>

---

## 🧠 Knowledge

### 📚 What Works library

`/works` lists programmes that work, from Kenyan counties and other countries (marked **International**), with why they work, who runs them, cost, results and which counties could consider them. Each programme has its own page (`/program?id=…`).

**Code:** `works.mjs` (rules, matching), `works.js`, `program.js`, `programs.js` (cards on the home page, Money page and scorecards), `admin-works.js`.

<details>
<summary><b>Evidence standards</b></summary>

- **Working vs Promising.** A programme is shown as **Working** only with at least two years of results, a named source for every result, a comparison figure it beat (national average or similar areas, same years) and no serious unresolved audit finding. Anything short of that is **Promising**. A separate **Stalled or failing** list uses the same evidence standard.
- **Evidence labels** on every claim: Randomised evaluation, Independent evaluation, Audited, Official data, Self-reported by implementer. Press releases and social media posts are refused as evidence of results.
- **Status** (Running, Disrupted, In dispute, Paused, Stopped) sits at the top with a date and source. "Keep it running" appears only on Working programmes whose status is Running. A programme in dispute shows one neutral line for each side, each linked to an official statement or court record.
- **Currency.** Foreign costs need the rate to KSh and its date; the page shows both amounts.
- **Who.** The programme and institution come first; the leader in office at launch appears with term dates. To hide leader names during a campaign, set `HIDE_LEADERS_IN_CAMPAIGN=true`, `CAMPAIGN_START=YYYY-MM-DD` and `CAMPAIGN_END=YYYY-MM-DD`.

</details>

<details>
<summary><b>"Could this work in your county?", the review queue and demo data</b></summary>

- **Transparent matching:** a county is suggested when a problem the programme solves (its indicator) is worse there than the national figure and its requirements (minimum budget, facility internet) are plausibly met, ranked by the size of the gap. Each suggestion explains itself in one line and says "could consider", never "should adopt". Scorecards show "Programs that could help here". County profiles and national figures are added as JSON under "County profiles" on `/admin`; every figure needs a year and a source.
- **Review queue:** the admin quick form, the JSON import (an "Insert template" button shows every field) and the public "Suggest a program" form all go to the queue on `/admin`. Nothing is public until an admin approves it, and who submitted and who approved is logged. Public suggestions are "noted for research", never published directly.
- **Demo data** (`npm run demo`): eight programmes in fictional places ("Demo County Lakeside", "Demoland") and placeholder county figures for Nakuru, Kisumu and Turkana, all labelled demo. When you add real programmes, the hardest part is the comparison figure: without one, a programme stays Promising.

Older "Programs that work" records were carried over into the library once, on first start.

</details>

### 🤖 Ask Kiongozi (AI civic guide)

The landing page guide answers questions such as *"Who fixes the potholes on my road?"* and links to scoring the responsible office. Without configuration it uses a built-in guide (`guide.mjs`), so it works offline and in demos.

To answer with Claude, run `npm install` and set an Anthropic credential before starting the server:

```powershell
$env:ANTHROPIC_API_KEY = "sk-ant-..."
npm run demo
```

- It uses `claude-opus-5-5` with structured JSON output and the server-side refusal fallback.
- Questions are rate-limited (20 per 15 minutes per visitor), capped at 400 characters, not stored, and sent to Anthropic only when a credential is set.
- Any API error falls back to the built-in guide. Set `CK_AI_GUIDE=off` to force the built-in guide.
- It never processes voter submissions, verifies identities or calculates grades.

---

## 🗂 Data

### 🔍 Your data (data explorer)

`/admin` → **Data** lets you pick any of 10 datasets: scores, problem reports, requests, project checks, budgets, budget items, national projects, office contacts, leaders, and the activity log.

- Filter by any category, search, set dates, count by any column, and download CSV or JSON.
- Downloads never contain voter identities, reporter keys, exact locations, reply links or private text, and each one is logged.

See [DATA.md](DATA.md) for where everything is stored.

### 🔄 Leader directory sync

Keeps the names and official photos of MPs, Senators, Woman Representatives, Governors and MCAs up to date **from official sites only**, with a human approval step. **No change to a name or photo goes live until an admin approves it.**

<details>
<summary><b>Sources and fetching</b></summary>

- **Sources** (`directory/adapters/`): Parliament of Kenya member lists (MPs and Woman Representatives, Senators) and county assembly sites (Nairobi to start). The Council of Governors site blocks automated access in its robots.txt, so Governors, by-elections and Gazette notices come in through the CSV import with the official link as the source. These gaps are listed in the coverage report. News sites, social media and search-engine images are never used.
- **Polite fetching** (`directory/fetcher.mjs`): obeys robots.txt, identifies itself as `ChekiKiongoziBot` with a link to the method page (set `PUBLIC_URL`), waits 3 s between requests to a site, caches pages and revalidates them, and retries with backoff.
- **Schedule:** weekly by default (`DIRECTORY_SYNC_DAYS=7`); off in the local demo unless `DIRECTORY_SYNC=on`; `DIRECTORY_SYNC=off` turns it off anywhere. Admins can also press "Run sync now" on `/admin`. Preview without saving anything: `npm run sync-directory -- --pages 2`.

</details>

<details>
<summary><b>Changes, review and history</b></summary>

- **Change proposals:** new leader, name change, new photo, seat vacated, leader replaced, each with the source link. Seats missing from a source are proposed as vacated only after a complete run that found at least 80% as many members as last time, so a broken page cannot empty the directory. Rejected changes are not proposed again.
- **Review** on `/admin`: old and new side by side (name, photo, source, profile), Approve / Reject, and edit the name or office before approving. Bulk approval covers only new names and photos with no warnings. Every decision is logged with who and when.
- **History:** each leader has terms with start and end dates. A replaced leader's term is ended, never deleted, so old scorecards still show who held the seat. Only name, office, term, official photo and sources are stored, the same for every leader whatever their party.

</details>

<details>
<summary><b>Photos, name matching and coverage</b></summary>

- **Photos** (`directory/photos.mjs`, uses `sharp`): downloaded only from the adapter's own official host, cropped to a square head-and-shoulders frame, and stored as WebP (20–40 KB) with the source URL and terms. Cards show initials when there is no photo or in low-data mode. Alt text reads "Office, Area: Name".
- **Name matching** (`directory/names.mjs`): ignores titles and honours (Hon., Sen., Dr., Eng., Amb., H.E., CBS, EGH…), word order and case. Initials and one-letter spelling differences are flagged as "likely" for a person to check, never treated as the same person automatically.
- **Public reports:** every leader card and scorecard has a "Wrong name or photo?" link that adds a report to the same queue.
- **Coverage report** on `/admin`: for each office and county, seats with an approved name and photo, last checked dates, and which sources failed. MCAs will have gaps.
- **Adding a county assembly:** see the steps at the top of `directory/adapters/county-assembly.mjs` (usually a few lines of config plus a saved copy of the page for the tests).

</details>

### 🗺️ Counties, constituencies and wards

`assets/kenya-areas.json` holds all **47 counties, 290 constituencies and 1,450 wards** from The National Assembly Constituencies and County Assembly Wards Order, 2012 (Legal Notice 14 of 2012), via github.com/pkiage/data-Kenya-Counties-Constituencies-Wards.

Residents pick their constituency and ward from these lists, and the server rejects a constituency that is not in the chosen county or a ward that is not in the chosen constituency. Check it against IEBC's current list after any boundary review.

### 🔗 Link previews

Every page sends Open Graph and X card tags, so shared links unfold into a large preview. Leader scorecard links carry that leader's live grade in the title and description. The preview image is `assets/og-card.jpg`. Behind a proxy, set `X-Forwarded-Proto` so preview links use https.

---

## 🔐 Admin Accounts

**Real deployment (`npm start`):** the first start prints a one-time link (`/setup?token=...`). Open it, enter your email and a password that meets the rules, and confirm it. The link stops working once an admin exists.

> Password rules: 12+ characters, at least 3 of lower/upper/digit/symbol, not common, and not containing your email name.

**Demo (`npm run demo`):** a built-in demo admin exists (email `admin`, password `admin`) for walkthroughs only. Sign in with it, add your own admin under "Admin accounts & security" on `/admin`, then sign in as yourself.

**From the command line** (either mode). Stop the server first, because a running server would overwrite the change when it next saves.

```bash
npm run create-admin -- you@example.org            # production data (./data)
npm run create-admin -- you@example.org --demo     # demo data (./data-demo)
npm run create-admin -- you@example.org --reset    # new password for an existing admin
```

The password is asked for without echoing (or read from `ADMIN_PASSWORD`) and stored only as a salted **scrypt** hash. A password below the rules is accepted only with `--temporary`: that account can sign in but cannot change anything until it sets a strong password (the admin page opens on "Change your password").

<details>
<summary><b>After your first sign-in</b></summary>

Under "Admin accounts & security":
- **Change your password.**
- **Turn on two-step sign-in.** There's nothing to scan: type the setup key into Google Authenticator, Microsoft Authenticator or Authy, then enter the 6-digit code. From then on every sign-in needs the code.
- Adding another admin requires your own current password.
- Changing a password signs out your other sessions.
- Every sign-in, new admin and security change is written to the audit log.

</details>

---

## 🧪 Tests

```bash
npm test
```

Runs the tests in `test/`. They never contact live websites. They cover:
- directory adapters against saved copies of the official pages, change detection, name matching, robots.txt and fetcher behaviour;
- What Works inclusion criteria, status rules, currency conversion and matching.

---

## 🚧 Before a Real Voter Pilot

> ⚠️ **The simulated voter check is only for walkthroughs.**

- [ ] **Identity:** a real pilot needs an authorized Kenyan identity-check provider, its OTP delivery, the required privacy review and provider credentials. Configure the server variables documented in [IDENTITY-VERIFICATION.md](IDENTITY-VERIFICATION.md), and **never turn on demo mode for real voters**. The application does not connect directly to the National Registration Bureau.
- [ ] **Grades:** the admin must publish the approved threshold and grade bands before public grades appear. Admin settings persist and are logged. The demo defaults are for testing only.
- [ ] **Eligibility:** voter-declared county/ward is not an official eligibility check.
- [ ] **Records:** public records require an HTTPS source, human review, reuse-terms clearance and a page/table locator for amounts. Four sample Njoro NG-CDF entries are loaded as private drafts, not proof of completed work; see [SAMPLE-DATA-SOURCES.md](SAMPLE-DATA-SOURCES.md).
- [ ] **Wording:** do not label reported project status as independently verified.
- [ ] **Infrastructure:** before exposing it to the public internet, move to a managed database/session store, HTTPS deployment, managed secrets, account recovery, monitoring, tested restore procedures and a security/privacy review.

**Not implemented yet:** professional field verification, government data feeds, USSD/SMS access, payments, managed database hosting and legal/DPIA approval.

> 🚫 **Never sell** voter IDs, phone numbers, individual ratings, identity hashes or private comments. The intended data product is sourced public records and safe aggregates.

---

## 👨‍💻 Developer

**Benson Mogambi**, Full-Stack Software Engineer

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2?style=flat-square&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/benson-mogambi-a5b201213)
[![GitHub](https://img.shields.io/badge/GitHub-181717?style=flat-square&logo=github)](https://github.com/bensonmogambi)
[![Email](https://img.shields.io/badge/Email-EA4335?style=flat-square&logo=gmail&logoColor=white)](mailto:mogambibenson2@gmail.com)
