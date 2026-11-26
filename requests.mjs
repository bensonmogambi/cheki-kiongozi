// Cheki Kiongozi · public information requests under Kenya's Access to Information Act, 2016 (Cap. 7M),
// after mySociety's WhatDoTheyKnow. A request, its deadline and the reply (or the silence) are public.
//
// Rules taken from the Act (Kenya Law consolidation, legislation as at 31 December 2022):
//   s.4(1)  every citizen has the right of access to information held by the State.
//   s.4(2)  the requester's reasons do not affect that right.
//   s.8(1)  the application must be in writing, in English or Kiswahili, with sufficient particulars.
//   s.9(1)  a decision within 21 days of receipt.  s.9(2) within 48 hours if it concerns life or liberty.
//   s.9(3)  one extension only, of not more than 14 days (large volume, or consultations needed).
//   s.9(6)  no response within the period: the application is deemed rejected.
//   s.10    transfer to the public entity holding the information within 5 days; the decision is still
//           due within 21 days of the date the application was first made.
//   s.12(1) no fee for making an application; s.12(2) copies at no more than actual cost.
//   s.14    the applicant may apply to the Commission (CAJ) for review within 30 days of being notified.
export const ACT = {
  title: 'Access to Information Act, 2016 (Cap. 7M)',
  url: 'https://new.kenyalaw.org/akn/ke/act/2016/31/eng@2022-12-31',
  commission: { name: 'Commission on Administrative Justice (Office of the Ombudsman)', url: 'https://www.ombudsman.go.ke/access-information-center', email: 'info@ombudsman.go.ke' }
};
export const DECISION_DAYS = 21, URGENT_HOURS = 48, MAX_EXTENSION_DAYS = 14, TRANSFER_DAYS = 5, REVIEW_DAYS = 30;
export const STATUS = {
  pending: 'Waiting for review',
  approved: 'Approved, being sent',
  awaiting: 'Waiting for the office',
  extended: 'Office extended the deadline',
  answered: 'Information provided',
  partial: 'Partly provided',
  refused: 'Refused',
  overdue: 'No answer in time: treated as refused (s.9(6))',
  transferred: 'Sent on to another office',
  withdrawn: 'Withdrawn',
  rejected: 'Not published'
};
export const OFFICE_ACTIONS = {
  acknowledged: 'We have received it',
  extended: 'We need more time (one extension, up to 14 days)',
  answered: 'Here is the information',
  partial: 'Some of it, with reasons for the rest',
  refused: 'We refuse, with reasons',
  transferred: 'Another office holds this'
};
export const REJECT_REASONS = {
  personal: 'Asks for personal information about a private person',
  abuse: 'Abusive or accuses a named person',
  duplicate: 'Already requested',
  unclear: 'Too unclear to send',
  not_public: 'Not held by a public body'
};
const DAY = 864e5;
const str = (v, max) => typeof v === 'string' ? v.trim().replace(/[<>\u0000-\u0009\u000b-\u001f]/g, '').slice(0, max) : '';
const oneLine = (v, max) => str(v, max).replace(/\s+/g, ' ');
const httpsLinks = v => (Array.isArray(v) ? v : String(v || '').split(/\s+/)).map(x => String(x).trim()).filter(x => /^https:\/\/[^\s<>"]+$/.test(x)).slice(0, 5);

/** Validates a request. Returns { request } or { error }. */
export function normaliseRequest(raw, offices) {
  if (!raw || typeof raw !== 'object') return { error: 'Please send the form again.' };
  const office = offices.find(o => o.id === raw.officeId && o.active !== false);
  if (!office) return { error: 'Choose the office that holds the information.' };
  const subject = oneLine(raw.subject, 140), details = str(raw.details, 1500);
  if (subject.length < 8) return { error: 'Give the request a short title, e.g. “Payment records for the Njoro aggregation park”.' };
  if (details.length < 40) return { error: 'Say exactly which documents or records you want, and for which period (s.8: “sufficient particulars”).' };
  if (raw.understood !== true) return { error: 'Confirm that you understand the request and any reply will be public.' };
  return { request: { officeId: office.id, subject, details, urgent: raw.urgent === true, budgetId: oneLine(raw.budgetId, 80) || null, itemId: oneLine(raw.itemId, 60) || null } };
}

/** When the decision is due. Transfers keep the original date (s.10(3)). */
export function dueAt(r) {
  const start = r.firstSentAt || r.sentAt; if (!start) return null;
  const base = Date.parse(start) + (r.urgent ? URGENT_HOURS * 3600e3 : DECISION_DAYS * DAY);
  return new Date(base + (r.extensionDays || 0) * DAY).toISOString();
}
const DECIDED = new Set(['answered', 'partial', 'refused']);
/** The status the public sees, including "overdue" once the deadline passes with no decision. */
export function effectiveStatus(r, now = new Date()) {
  if (['awaiting', 'extended'].includes(r.status) && r.sentAt && now > new Date(dueAt(r))) return 'overdue';
  return r.status;
}

/** Applies an office's reply. Returns an error string or null. */
export function officeReply(r, action, { message = '', links = [], extensionDays = 0, by = 'office' } = {}, now = new Date()) {
  if (!OFFICE_ACTIONS[action]) return 'Choose a reply.';
  if (!['awaiting', 'extended'].includes(r.status) || !r.sentAt) return 'This request is not waiting for a decision.';
  const msg = str(message, 2000), urls = httpsLinks(links);
  if (action === 'extended') {
    if (r.extensionDays) return 'The Act allows one extension only (s.9(3)).';
    const d = Math.round(Number(extensionDays));
    if (!(d >= 1 && d <= MAX_EXTENSION_DAYS)) return `An extension can be 1 to ${MAX_EXTENSION_DAYS} days (s.9(3)).`;
    if (msg.length < 10) return 'Give the reason for the extension: a large amount of information, or consultations needed (s.9(3)).';
    if (now > new Date(dueAt(r))) return 'The deadline has already passed, so it can no longer be extended.';
    r.extensionDays = d; r.status = 'extended';
  } else if (action === 'answered' || action === 'partial') {
    if (!urls.length && msg.length < 20) return 'Add a link to the documents (https), or write the information in the reply.';
    if (action === 'partial' && msg.length < 20) return 'Say what was withheld and why (s.9(4)(c)).';
    r.status = action; r.decidedAt = now.toISOString(); r.decidedBy = r.officeId;
  } else if (action === 'refused') {
    if (msg.length < 20) return 'Give the reasons, including why the information is exempt (s.9(4)(c)).';
    r.status = 'refused'; r.decidedAt = now.toISOString(); r.decidedBy = r.officeId;
  } else if (action === 'transferred') {
    if (msg.length < 5) return 'Say which public body holds the information (s.10).';
    r.status = 'transferred'; r.transferredFrom = r.officeId; r.officeId = null; r.sentAt = null;
  } else r.acknowledgedAt ||= now.toISOString();
  r.events.push({ at: now.toISOString(), type: 'office_' + action, by: by === 'admin' ? 'admin_recorded' : 'office', message: msg, links: urls, extensionDays: action === 'extended' ? r.extensionDays : undefined });
  r.updatedAt = now.toISOString();
  return null;
}

/** The requester (private link) says whether the reply answers the request. */
export function requesterVerdict(r, complete, note = '', now = new Date()) {
  if (!DECIDED.has(r.status) && effectiveStatus(r, now) !== 'overdue') return 'There is no decision to respond to yet.';
  r.events.push({ at: now.toISOString(), type: complete ? 'requester_satisfied' : 'requester_unsatisfied', by: 'requester', message: str(note, 600) });
  r.requesterVerdict = complete ? 'complete' : 'incomplete';
  return null;
}

/** The last day to ask the Commission for a review (s.14(2)): 30 days from the decision, or from the deemed refusal. */
export function reviewDeadline(r, now = new Date()) {
  const s = effectiveStatus(r, now);
  const from = s === 'overdue' ? dueAt(r) : (['refused', 'partial'].includes(s) || (s === 'answered' && r.requesterVerdict === 'incomplete')) ? r.decidedAt : null;
  return from ? new Date(Date.parse(from) + REVIEW_DAYS * DAY).toISOString() : null;
}

const days = ms => Math.max(0, Math.round(ms / DAY * 10) / 10);
const median = l => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Per-office figures: only requests that were actually sent to that office. */
export function officeStats(office, requests, now = new Date()) {
  const mine = requests.filter(r => (r.firstSentAt || r.sentAt) && (r.officeId === office.id || r.decidedBy === office.id));
  const decided = mine.filter(r => DECIDED.has(r.status) && r.decidedBy === office.id);
  const onTime = decided.filter(r => Date.parse(r.decidedAt) <= Date.parse(dueAt(r)));
  const overdue = mine.filter(r => effectiveStatus(r, now) === 'overdue');
  return {
    officeId: office.id, name: office.name, sent: mine.length,
    answered: decided.filter(r => r.status !== 'refused').length, refused: decided.filter(r => r.status === 'refused').length,
    onTime: onTime.length, overdue: overdue.length, waiting: mine.filter(r => ['awaiting', 'extended'].includes(r.status) && effectiveStatus(r, now) !== 'overdue').length,
    medianDaysToDecide: decided.length >= 3 ? Math.round(median(decided.map(r => days(Date.parse(r.decidedAt) - Date.parse(r.firstSentAt || r.sentAt)))) * 10) / 10 : null
  };
}

/** What the public sees: no requester key. */
export function publicRequest(r, offices, now = new Date()) {
  const o = offices.find(x => x.id === r.officeId), from = offices.find(x => x.id === r.transferredFrom);
  const s = effectiveStatus(r, now), due = dueAt(r);
  return {
    id: r.id, subject: r.subject, details: r.details, urgent: Boolean(r.urgent), demo: Boolean(r.demo),
    status: s, statusLabel: STATUS[s], office: o ? { name: o.name } : null, transferredFrom: from ? { name: from.name } : null,
    sentAt: r.firstSentAt || r.sentAt || null, dueAt: due, decidedAt: r.decidedAt || null, extensionDays: r.extensionDays || 0,
    daysLeft: due && ['awaiting', 'extended'].includes(s) ? Math.ceil((Date.parse(due) - now) / DAY) : null,
    reviewBy: reviewDeadline(r, now), requesterVerdict: r.requesterVerdict || null,
    budgetId: r.budgetId || null, itemId: r.itemId || null,
    events: (r.events || []).map(e => ({ at: e.at, type: e.type, by: e.by, message: e.message || '', links: e.links || [] }))
  };
}

/** The formal request email: one email per request, so each has its own date of receipt. */
export function buildRequestEmail(r, office, { baseUrl, requester }, now = new Date()) {
  const reply = `${baseUrl}/office?t=${office.token}`;
  const text = [
    `To the Information Access Officer, ${office.name}`, '',
    `REQUEST FOR INFORMATION UNDER SECTION 8 OF THE ACCESS TO INFORMATION ACT, 2016`, '',
    `Subject: ${r.subject}`, '',
    r.details, '',
    r.urgent ? `This request concerns the life or liberty of a person. Under section 9(2) the information is due within 48 hours.` : `Under section 9(1) of the Act, a decision is due within 21 days of receipt of this request.`,
    `No fee is payable for this application (section 12(1)). If copies carry a fee, please state it with the calculation (section 11(1)(c)).`,
    `If the information is held by another public entity, please transfer the request within 5 days (section 10).`, '',
    `This request is made by ${requester}, a citizen of Kenya, through Cheki Kiongozi, a non-partisan civic website. The request and your reply are published at:`,
    `${baseUrl}/requests?id=${r.id}`, '',
    `You can reply, attach links to documents, extend the deadline once, or transfer the request here (no account needed):`,
    reply, '',
    `Replies sent by email to this address are also accepted and will be recorded on the public page.`, '',
    `Yours faithfully,`, requester
  ].join('\n');
  return { kind: 'request', requestId: r.id, officeId: office.id, to: office.atiEmail || office.email, subject: `Access to Information request: ${r.subject}`, text, problemIds: [], createdAt: now.toISOString() };
}

/** Marks a request as sent once its email has really gone (or an admin delivered it by hand). */
export function markSent(r, mail, at = new Date()) {
  if (r.sentAt) return;
  r.sentAt = at.toISOString(); r.firstSentAt ||= r.sentAt; r.status = 'awaiting';
  r.events.push({ at: r.sentAt, type: 'sent', by: 'system', message: mail.status === 'delivered_by_hand' ? `Sent to ${mail.to} by a site admin.` : `Emailed to ${mail.to}.` });
}

/** Who requests are made in the name of. The Act gives the right to citizens (s.4), so a named person is required. */
export function requesterName(env = process.env) {
  if (env.MVP_DEMO_MODE === 'true') return 'DEMO requester (no request is sent in demo mode)';
  const n = oneLine(env.REQUESTS_REQUESTER_NAME || '', 120);
  return n.length >= 5 ? n : '';
}
