# Your data: what is collected, where it is stored, how to get it

## Where it is stored

Everything stays on the server that runs the site. Nothing is sent to an outside database or analytics service.

| Folder | Used by |
|---|---|
| `data/` | the live site (`npm start`) |
| `data-demo/` | demo mode (`npm run demo`) |

Inside that folder:

| File or folder | What is in it |
|---|---|
| `scorecard.json` | Almost everything: resident scores, problem reports, project checks, information requests, budgets and their items, the national budget, What Works programmes, office contacts, the email outbox, admin accounts and the activity log. It is saved after every change. |
| `scorecard.json.bak` | The copy from just before the last save. |
| `identities.json` | The separate list that stops double voting: random voter tokens and each voter's home area. ID numbers are never stored. |
| `project-photos/`, `problem-photos/` | Residents' photos, after camera data is removed. Photos waiting for review are in `pending/` and only admins can see them. |
| `leader-photos/` | Official leader photos from the directory sync. |
| `source-cache/` | Copies of official pages the directory sync read. |

Back up the whole folder. "Download private backup" on `/admin` → Records gives you `scorecard.json` in one file.

## What is collected, and from where

| Dataset | Collected from |
|---|---|
| Resident scores | Score a leader (`/vote`) |
| Problem reports | Report a problem (`/problems`) |
| Information requests | Ask for documents (`/requests`) |
| Resident project checks | "Verify this project" on `/money` |
| Budgets and budget items | The admin budget editor, plus the real Nakuru records in `real-data.mjs` |
| National budget projects and years | Admin imports |
| Office contacts | Admin, Reports tab |
| Leaders directory | Parliament's website (directory sync), county websites and admin imports |
| Activity log | Every publish, review, import and download |

## Is it sorted?

Each kind of data is kept in its own list. Each record carries its county, constituency, ward, office, date and status, so it can be filtered and counted in any of those ways. Public pages show only reviewed records. Private parts stay private: who reported something, exact locations, office reply links, and comment and question text.

## How to get something specific

Go to `/admin` → **Data**.

1. **Choose a dataset**, for example "Problem reports".
2. **Narrow it down.** Pick values from the dropdowns (county, ward, status, office...), search for any word, or set a date range.
3. **Count by** any column to see totals. For example, problem reports counted by ward, or scores counted by leader.
4. **Download CSV**, which opens in Excel or Google Sheets, or **Download JSON**. A download contains every row that matches your filters. The table on screen shows only the first 200.

Examples:

| To get | Choose |
|---|---|
| Every unfixed pothole report in Njoro | Problem reports · county Nakuru · constituency Njoro · category "Road, pothole or drainage" · search "Reported" |
| How each MP is scored | Resident scores · office MP · count by leader |
| Which offices ignore information requests | Office contacts, then look at the "requests overdue" column |
| All NG-CDF allocations | County and NG-CDF budgets · level ng-cdf |

Downloads never include voter identities or tokens, reporter keys, exact locations, office reply links, private comments or money-question text. Every download is recorded in the activity log.

## Real data and sample data

- **Real records** are marked "Official source" and link to the exact official page or document they came from. For the Nakuru pilot these are:
  - the national budget for FY 2024/25, from the Controller of Budget and the budget speech;
  - the county's FY 2024/25 development budget, with its official facts;
  - 11 NG-CDF allocations;
  - 14 current leaders;
  - the county's published contact address.
  The full list, with sources, is in `real-data.mjs`.
- **Sample records** say "DEMO" and exist only to show how features work. Switch them off for the public site under `/admin` → Data → "Show sample (demo) data on the public site". Resident scores are not affected by this switch.
