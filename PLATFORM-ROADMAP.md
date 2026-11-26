# Cheki Kiongozi: brief-to-build map

This project uses the name **Cheki Kiongozi**. “Daraja” was the brief's working name. U.S. civic-data products inform browse, source-trail and location-reporting patterns; Kenya's offices, budget cycles, official records and legal rules govern the product. See [DESIGN-INSPIRATION.md](DESIGN-INSPIRATION.md).

## Available in this local prototype

- Voters need no account: `/vote` opens an accountless session and gates grading on provider verification. The administrator workspace and its APIs are protected. `/results` and `/scorecard` are public and expose only published source records and reviewed, threshold-qualified aggregates; private individual ratings remain inaccessible.
- The rating workflow is 1–10 across the seven stated categories, with the latest grade per verified identity, leader and July–June financial year replacing the earlier one. Publication is threshold-gated by office and counts one verified identity once. People’s Grade can show an A–E band only when valid bands are configured.
- Admin data collection and Super Data filters/CSV cover money, audit findings, projects, promises and replies. Public entries require an HTTPS source, source label, source/page locator for amounts, human source review and terms review. Auditor-General categories remain distinct. Promise states include Delivered, In progress, Not started and Broken.
- Results can show published records and a print/save-as-PDF leader scorecard. Results do not disclose voter identities or individual grades. Admin can review votes and publish source records; shared changes appear in the results workspace.
- The PWA shell is installable and caches public shell assets only. The public methodology endpoint and page disclose the current rules and provisional Evidence Grade proposal.
- Planned AI features are resident-facing explainers for civic roles and terms, general civic Q&A and Kiswahili-friendly guidance. They are separate from identity verification, voter submissions, evidence review and official score calculations; no AI service is integrated yet.

## Still required before a pilot or public launch

- **Identity and voter eligibility:** configure an authorized KYC/OTP provider, confirm provider terms and pricing, define the single ward rule, load official ward boundaries and enforce leader-area eligibility. The current pilot uses voter-declared area; the site does not connect directly to NRB. Do not collect real ID data until the provider and privacy review are ready.
- **Professional verification:** professional profiles and licence checks, assignments, ward rotation, conflict checks, geo/time-stamped evidence capture, photo metadata handling, two independent checks for “Not found,” and weather evidence. The current site does not verify professionals or ground truth; admin entries cannot claim otherwise.
- **Annual report generation:** Evidence Grade calculation, component provenance and data-availability notes, human report-card review, provisional/final publication states, historical versions, right-of-reply workflow and a public corrections log. The current People’s Grade and sourced records are separate; the Evidence Grade is not calculated.
- **Official data pipeline:** archived source documents/checksums, extraction and OCR, confidence scoring, reviewer queue, version history and approved source licences. Super Data is manual data entry today; no Kenyan government feed is connected.
- **Feature-phone and language access:** WhatsApp Business flow, USSD/SMS provider, OTP over those channels, English and Kiswahili content, low-data/offline form support and accessible account recovery. These need provider accounts and implementation; they are not active integrations.
- **Safety and reliability:** rate limits by account/device/IP, coordinated-vote anomaly review, comment/photo moderation and legal escalation, breach response, managed encrypted database/session store, backups, monitoring, dependency review and deployment security.
- **Data business:** research/open-data products can use public, sourced records and aggregate data. No billing or paid entitlement is implemented. Never sell voter identifiers, raw ballots, private comments or identifiable verification data; do not sell political placement or score influence.
- **Kenya launch readiness:** pilot county and leader roster, Kenyan privacy/DPIA and ODPC review, lawful processing/retention terms, source licensing, media/defamation and election-period review, hosting/data-residency decision, independence policy and legal entity ownership.

## Copy from proven civic tech

These are ideas from civic tech in other countries that would work here, because Kenya already has the law and the data for them. The descriptions are from general knowledge, not a fresh check. Before copying any of them, confirm that the tool still runs, how it works today and its licence.

**One rule covers all of them:** every flag, photo or report is a question backed by evidence, never an accusation. It follows the display rules below, and it is what has kept these sites trusted and out of court.

### Start with these three

**1. Residents verify projects** (copied from BudgIT's Tracka, Nigeria)
- *How Tracka works:* it publishes where government projects are and what they cost. Local volunteers visit, photograph them and report whether they exist and are finished. The reports go back to the officials responsible.
- *Here:* add a "Verify this project" button to national budget projects and NG-CDF and county budget items on the Money page. Residents nearby upload a dated, geotagged photo with a status (exists / finished / stalled / not found). Faces are blurred, and every upload goes through the admin review queue before it is published.
- *Why it matters:* it turns "the budget says it was built" into "residents confirm it was built". This is the cheapest version of the professional-verification work listed above.
- *Needs:* photo moderation and storage, location-metadata handling, abuse limits, and the "two independent checks for 'Not found'" rule.
- **Status (26 Nov 2026): built in the prototype.** It covers resident photo checks, reviewer face blurring, the two-resident rule for "Could not find it" and the privacy rules; see "Residents verify projects" in the README. Still open:
  - sending each published check to the office responsible;
  - legal review of the photo terms;
  - testing with real residents on real projects.

**2. Report a problem to the right office** (copied from FixMyStreet, mySociety, UK)
- *How FixMyStreet works:* residents pin a problem on a map, such as a pothole or a broken streetlight. It goes straight to the authority responsible and stays public until it is marked fixed.
- *Here:* Ask Kiongozi already works out which office is responsible, so add "Report it". The report goes to the county or constituency office, stays public, and records the office's reply and the date it was fixed.
- *New measure:* "average days to fix" per office, shown on the leader scorecard. It is labelled as separate from the People's Grade.
- *Needs:* a way to deliver reports to offices (verified contact channels), moderation, map pins at ward level, and a right of reply.
- **Status (26 Nov 2026): built in the prototype, with Nakuru as the pilot.** It covers reports, review, routing to verified office contacts, one daily email per office (Brevo or Postmark, or sent by hand from the outbox), an office reply page, resident confirmation of fixes, and fair "days to fix" on scorecards; see "Report a problem" in the README. Still open:
  - connecting an email service and verifying Nakuru's real office contacts;
  - the courtesy letter to those offices;
  - a map view, since reports are grouped by ward but not pinned on a map;
  - WhatsApp updates for residents.

**3. Public information requests** (copied from WhatDoTheyKnow, UK, built on the open-source Alaveteli platform)
- *How WhatDoTheyKnow works:* citizens send freedom-of-information requests through the site. The request, the deadline and the reply, or the lack of one, are all published.
- *Here:* the Access to Information Act, 2016 gives Kenyans this right. Requests for budget documents, project files and contracts become public records, and each office's response time becomes data.
- *Why it matters:* it fills the gaps the Money pages keep hitting, such as "not yet traced" amounts and missing project files.
- *Decide first:* run Alaveteli alongside this site, or build a small request log here. Requests also need legal review of the Act's deadlines and exemptions.
- **Status (26 Nov 2026): built into the site rather than run on Alaveteli.** It reuses the office contacts, outbox and reply page, and follows the Act's deadlines, extension, transfer, deemed refusal and review rules; see the README. Still open:
  - a named Kenyan citizen to make requests (`REQUESTS_REQUESTER_NAME`);
  - legal review of the wording;
  - published information-officer addresses for each office (Nakuru publishes only info@nakuru.go.ke);
  - uploading PDFs: offices currently share links.

### Later, with partners

**4. Procurement red flags** (copied from ProZorro and DoZorro, Ukraine)
- *Here:* use Kenya's Public Procurement Information Portal (PPIP) to show contracts per county and ministry.
- *Flags:* raise automatic flags only from published rules, such as a single bidder, a contract split into many small awards, or a very short tender window. Each flag names the rule that triggered it and is worded as a question.

**5. Automated spending alerts** (copied from Serenata de Amor / "Rosie", Brazil)
- *Here:* run rules over Controller of Budget and Auditor-General figures. Examples: a ministry's travel spending jumps far above its average, or development spending is near zero by the third quarter.
- *Publishing:* each flag is published with its rule, its figures and the source page. This builds on the existing Insights "spending signals".

**6. Voting records and alerts** (copied from TheyWorkForYou, UK)
- *What it does:* it shows how each MP voted on every bill. This was the heart of June 2024, when Kenyans tracked how MPs voted on the Finance Bill.
- *Partner:* work with Mzalendo, which already digitises the Hansard, rather than rebuilding it.
- *Alerts:* add "Alert me when my MP votes on a finance bill" by WhatsApp or SMS. This depends on the WhatsApp/SMS work under feature-phone access above.

**7. Promise ratings** (copied from PolitiFact's promise meters, US, and Chequeado, Argentina)
- *Here:* rate governors' and MPs' manifesto promises as Kept, Compromise, Stalled or Broken, with evidence and dates, using the same evidence rules as What Works.
- *Fit:* this extends the existing promise records. Mzalendo already tracks the President's promises, so link to theirs.

**8. Mapping: Ushahidi** (Kenya)
- *What it is:* Ushahidi was built in Kenya in 2008 for crowdsourced crisis mapping and is used around the world.
- *Here:* its open-source mapping could power project verification (1) and problem reports (2), and it would be a credible Kenyan partner.

Possible partners for 4–6: Mzalendo and Code for Africa.

## Production architecture proposed by the brief

The current Node/JSON app is a local prototype. The brief's production target is a Django + Django REST Framework monolith, PostgreSQL/PostGIS, Celery/Redis for ingestion and report generation, a small React PWA, S3-compatible evidence storage, managed secrets, HTTPS, backups and monitoring. Migrate only after the pilot data model and retention policy are settled. Preserve the endpoint concepts in the brief for OTP, leaders, grades, projects, funds, promises, replies, report cards, methods and corrections.

## Non-negotiable display rules

- No invented figures. A published financial amount needs a source document and page/table/section.
- People’s Grade and Evidence Grade stay separate. No combined letter is enabled.
- Use “citizens’ rating,” “unsupported,” and the Auditor-General’s categories. A gap is not called theft or corruption.
- Keep grades private until review and the per-office minimum. Public outputs are aggregates only.
- Treat the scorecard as provisional until audited figures are available for the year. Every admin publication or status change is logged.
