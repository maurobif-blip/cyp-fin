/* ===== CYP FIN: the rules of the shared database =====
   The same text runs in three places: inside the Google script (Code.gs), inside the app
   (to show a change at once and to work on one phone without a database), and in the tests.
   It never talks to Google directly: everything it needs comes through "store". */
/* the nature the reviewer gives a request: Normal is shown as Routine; Emergency added for Clement, 1/12 */
var FIN_NATURES = ['Normal', 'Exceptional', 'Emergency'];
var FIN_STATUSES = ['Review', 'Waiting', 'To revise', 'Approved', 'Next week', 'Not approved', 'Paid', 'Cancelled'];
var FIN_ROLES = ['head', 'director', 'accountant', 'viewer', 'vouchers'];
var FIN_TZ_MINUTES = 120; /* Zambia, UTC+2 */
/* departments that ask but are not a section of the budget. The part says who reviews: S social (the Administrator), C commercial */
var FIN_DEPTS = [['TRA', 'Transport', 'S'], ['MEW', 'Mechanics workshop', 'S'], ['MNT', 'Maintenance', 'S'], ['HRS', 'Human Resources', 'S'], ['MCP', 'Mary Christine', 'S'], ['HFH', 'Holy Family', 'S'],
  /* beta 1.31: the other projects of APG23 in Ndola and Mansa (Vadia, 9/12; Elisabeth: all of the association but Rainbow). They use the social account until Mauro says otherwise */
  ['HFS', 'Holy Family Special School', 'S'], ['OPP', 'Old People project', 'S'], ['APS', 'APJ23 Secretariat', 'S'], ['APA', 'APJ23 Administration', 'S'], ['DCL', 'Daisy Clement', 'S'], ['FAT', 'Fatima Home', 'S'], ['ABN', 'ABA Ndola', 'S'], ['ABM', 'ABA Mansa', 'S'], ['KBT', 'Kantu Bantungwa', 'S'],
  ['GIG', 'Gigi Bonta', 'C'], ['FRM', 'Agriculture', 'C'], ['IGA', 'IGA', 'C'], ['MML', 'Mealie Meal', 'C'], ['PIG', 'Piggery', 'C'],
  /* the two departments of before the accounts: the requests already made keep them, nobody chooses them for a new one */
  ['ELE', 'Electrical works', 'C', 'old'], ['CPP', 'Carpentry production', 'C', 'old']];
/* the bank accounts read on the statements every Monday (Chiwele, 1/12): one for the social part, five for the commercial one.
   Each department pays from one account; the commercial departments are the accounts themselves. */
var FIN_ACCTS = [['SOC', 'Social', 'S'], ['FRM', 'Agriculture', 'C'], ['GIG', 'Gigi Bonta', 'C'], ['IGA', 'IGA', 'C'], ['MML', 'Mealie Meal', 'C'], ['PIG', 'Piggery', 'C']];
var FIN_ACCT_OF = { ELE: 'IGA', CPP: 'IGA' };
function finIsAcct(id) { for (var i = 0; i < FIN_ACCTS.length; i++) if (FIN_ACCTS[i][0] === id) return true; return false; }
function finOldDept(code) { for (var i = 0; i < FIN_DEPTS.length; i++) if (FIN_DEPTS[i][0] === code) return FIN_DEPTS[i][3] === 'old'; return false; }
/* the account a department pays from: the social part has one account, the commercial part one for each activity */
function finAcct(code) { if (finPart(code) !== 'C') return 'SOC'; var a = FIN_ACCT_OF[String(code)]; return a || (finIsAcct(String(code)) ? String(code) : 'SOC'); }
/* where the balances of an account are kept: the social account is the cash counted of before, kept as it was */
function finAcctList(s, id) { if (id === 'SOC') return s.cash || (s.cash = []); if (!s.bank) s.bank = {}; return s.bank[id] || (s.bank[id] = []); }
function finPart(code) { for (var i = 0; i < FIN_DEPTS.length; i++) if (FIN_DEPTS[i][0] === code) return FIN_DEPTS[i][2]; return 'S'; }
/* a request is reviewed before the Director sees it: the reviewer gives it its budget lines */
function finReviewOn(s) { return !s || s.review !== false; }
function finRevParts(u) { var p = (u.reviews || []).slice(); if (u.role === 'accountant' && !p.length) p.push('C'); return p; }
/* the education departments (centres, skills, sport, family, school): the Head of Department (part E) reviews them first,
   then the social reviewer, then the Director (Mauro, 25/11) */
var FIN_EDU = ['LUI', 'NKW', 'CSC', 'MIN', 'UCC', 'FAM', 'SCH', 'MEC', 'COM', 'CAR', 'AGR', 'TEN', 'FOO', 'BAS', 'GOL'];
function finEdu(code) { return FIN_EDU.indexOf(String(code)) >= 0; }
/* the reviewer who sends the department's requests to the Director */
function finFinal(u, code) { return finRevParts(u).indexOf(finPart(code)) >= 0; }
/* reviews the department at one of the two steps, or the department is sent straight to this reviewer */
function finReviews(u, code) { return finFinal(u, code) || (finRevParts(u).indexOf('E') >= 0 && finEdu(code)) || (u.revDepts || []).indexOf(String(code)) >= 0; }
/* the reviewer a department is sent to, set on the reviewer's profile (Mauro, 1/12): one reviewer for each department */
function finAssigned(users, code, exceptId) {
  for (var i = 0; i < users.length; i++) { var x = users[i]; if (x.active !== false && !x.deleted && x.id !== exceptId && finRevParts(x).length && (x.revDepts || []).indexOf(String(code)) >= 0) return x; }
  return null;
}
/* can review this request now: the stage names the part whose reviewer has it (E education, S social, C commercial);
   requests saved before the stages go to the reviewer of the department's part */
function finCanRev(u, r) { if (r.by === u.id) return false; if (r.stage) return finRevParts(u).indexOf(r.stage) >= 0; return finFinal(u, r.section); }
/* who reviews a new request (Mauro, 25/11). Nobody reviews his own request: Mulenga's requests go to Chiwele, Chiwele's to
   Mulenga, the education reviewer's to the social reviewer. Then the department goes to the reviewer it is set on (Mauro, 1/12).
   A department set on nobody goes to the reviewer set on the requester (Social, Commercial, Education), or else by department:
   education departments to the education reviewer, the others to their part.
   Education is reviewed in two steps: the education reviewer, then the social reviewer. '' = nobody: the old rule */
function finRoute(users, u, code) {
  var p = finRevParts(u), has = function (part) { for (var i = 0; i < users.length; i++) { var x = users[i]; if (x.active !== false && x.id !== u.id && finRevParts(x).indexOf(part) >= 0) return true; } return false; };
  var s = p.indexOf('S') >= 0, c = p.indexOf('C') >= 0;
  if (s && c) return '';
  if (s || c) return has(s ? 'C' : 'S') ? (s ? 'C' : 'S') : '';
  if (p.indexOf('E') >= 0) return has('S') ? 'S' : '';
  var a = finAssigned(users, code, u.id);
  if (a) { var ap = finRevParts(a), nat = finEdu(code) ? 'E' : finPart(code); return ap.indexOf(nat) >= 0 ? nat : ap[0]; }
  var w = ['S', 'C', 'E'].indexOf(u.revBy) >= 0 ? u.revBy : finEdu(code) ? 'E' : finPart(code);
  if (w === 'E' && !has('E')) w = 'S';
  return has(w) ? w : '';
}
function finOpenLines(items) { for (var i = 0; i < (items || []).length; i++) if (!items[i].line) return true; return false; }

function finNewDb() {
  return { v: 1, rev: 0, seq: 0, users: [], requests: [], deadlines: [], comments: [], vouchers: [],
    settings: { rev: 0, noticeDays: 5, approvalDay: 1, dayV2: true, countFrom: '2026-12-01', weeks: {}, weeksExp: {}, weeksDate: {}, plan: {}, monthly: ['SCH', 'FAM'] }, opIds: [] };
}

/* ---- dates: plain yyyy-mm-dd strings, no time zones inside ---- */
function finIsDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')); }
function finDayNum(s) { return Math.round(Date.parse(s + 'T00:00:00Z') / 86400000); }
function finDayStr(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
function finAddDays(s, n) { return finDayStr(finDayNum(s) + n); }
function finWeekday(s) { return new Date(Date.parse(s + 'T00:00:00Z')).getUTCDay(); } /* 0 Sunday */
function finToday(nowIso) { return new Date(Date.parse(nowIso) + FIN_TZ_MINUTES * 60000).toISOString().slice(0, 10); }
/* working days after "from", up to and including "to" */
function finWorkDays(from, to) {
  var a = finDayNum(from), b = finDayNum(to), n = 0;
  if (b - a > 800) b = a + 800;
  for (var d = a + 1; d <= b; d++) { var w = (((d + 4) % 7) + 7) % 7; if (w !== 0 && w !== 6) n++; }
  return n;
}
/* the last day on which asking still gives "days" working days of notice */
function finAskBy(needed, days) {
  var d = finDayNum(needed), left = days, guard = 0;
  while (left > 0 && guard < 90) { var w = (((d + 4) % 7) + 7) % 7; if (w !== 0 && w !== 6) left--; d--; guard++; }
  return finDayStr(d);
}
/* the Monday of the week of a day: the name of that week */
function finWeekKey(s) { var w = finWeekday(s); return finAddDays(s, -((w + 6) % 7)); }
function finAddMonth(s) {
  var y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  m++; if (m > 12) { m = 1; y++; }
  var last = new Date(Date.UTC(y, m, 0)).getUTCDate(); if (d > last) d = last;
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
}

/* ---- people ---- */
/* the money of the project (funding, tranches, cash) goes only to who sees everything (24/11) */
var FIN_FIXED = [['salaries', 'Salaries'], ['statutory', 'NAPSA, PAYE, NHIMA'], ['vat', 'VAT'], ['profit', 'Tax on profit']];
/* beta 1.28 (Mauro, 14/12): the day of the month each fixed payment has to be paid by; Chiwele can change it */
var FIN_FIX_DAY = { salaries: 27, statutory: 10, vat: 15, profit: 15 };
function finFixDay(f) { var d = Number(f && f.day); return d >= 1 && d <= 31 ? d : FIN_FIX_DAY[f && f.kind] || 28; }
var FIN_MONEY_KEYS = ['weeks', 'weeksDate', 'weeksExp', 'monthExp', 'monthEur', 'monthLog', 'tranche', 'cash', 'bank', 'monthSoc', 'deposits', 'fixed', 'fixedPaid', 'closed'];
/* the year of the budget that is open (Mauro, 15/12: January to December; 2027 is the first real year) */
function finYear(s) { var y = Number(s && s.year); return y >= 2026 && y <= 2099 ? y : 2027; }
/* a budget written from the Excel of the Director: sections of the social part, and of the commercial departments that have one */
var FIN_COM_CODES = ['GIG', 'FRM', 'IGA', 'MML', 'PIG'];
function finBudgetOk(b) {
  if (!b || !Array.isArray(b.sections) || !b.sections.length || b.sections.length > 80) return 'sections';
  var codes = {}, ids = {}, n = 0;
  for (var i = 0; i < b.sections.length; i++) {
    var sc = b.sections[i];
    if (!sc || !/^[A-Z]{2,4}$/.test(String(sc.code)) || codes[sc.code] || !finText(sc.name, 60)) return 'section';
    codes[sc.code] = 1;
    if (!Array.isArray(sc.lines) || !sc.lines.length || sc.lines.length > 400) return 'lines';
    for (var j = 0; j < sc.lines.length; j++) {
      var l = sc.lines[j]; n++;
      if (!Array.isArray(l) || l.length < 6 || !/^[A-Z]{2,4}-\d{2,3}$/.test(String(l[0])) || ids[l[0]] || !finText(l[1], 120)) return 'line';
      ids[l[0]] = 1;
      for (var k = 2; k <= 5; k++) if (typeof l[k] !== 'number' || !(l[k] >= 0) || l[k] > 1e9) return 'number';
    }
  }
  return n > 3000 ? 'lines' : '';
}
function finPubSettings(s, all) {
  if (all) return s;
  var o = {}; for (var k in s) if (s.hasOwnProperty(k)) o[k] = s[k];
  for (var i = 0; i < FIN_MONEY_KEYS.length; i++) o[FIN_MONEY_KEYS[i]] = FIN_MONEY_KEYS[i] === 'cash' || FIN_MONEY_KEYS[i] === 'deposits' || FIN_MONEY_KEYS[i] === 'fixed' || FIN_MONEY_KEYS[i] === 'fixedPaid' ? [] : {};
  o.accts = true;
  return o;
}
/* a request approved for less than asked keeps what was asked; the parts in which it is needed follow the new amount */
function finRestore(r) {
  if (r.asked == null) return;
  r.amount = r.asked; if (r.parts0) r.parts = r.parts0;
  delete r.asked; delete r.parts0;
}
function finLower(r, a) {
  var orig = r.amount; if (!(a < orig - 0.004)) return;
  r.asked = orig;
  if (r.parts && r.parts.length) {
    r.parts0 = r.parts; var acc = 0, k = a / orig;
    r.parts = r.parts.map(function (p, i, l) { var x = i < l.length - 1 ? Math.round(p.amount * k * 100) / 100 : Math.round((a - acc) * 100) / 100; acc += x; return { date: p.date, amount: x }; });
  }
  r.amount = a;
}
function finPublicUser(u) {
  return { id: u.id, name: u.name, title: u.title || '', role: u.role, sections: u.sections || [], reviews: u.reviews || [], revBy: u.revBy || '', revDepts: u.revDepts || [], deleted: !!u.deleted, admin: !!u.admin, bankGo: !!u.bankGo, transfers: !!u.transfers, stmt: !!u.stmt, active: u.active !== false, salt: u.salt, rev: u.rev || 0 };
}
function finFind(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
function finHasSection(u, code) { return (u.sections || []).indexOf(code) >= 0; }
function finSeesAll(u) { return u.role === 'director' || u.role === 'accountant' || u.role === 'viewer' || u.role === 'vouchers' || !!u.admin; }
/* who fills the payment vouchers (beta 1.20, Mauro 8/12: today Elisabeth): the person with that role, the Accountant, the administrator */
/* beta 1.25 (Vadia, 11/12): the steps of the money (voucher, giving out, storing) are for the reviewers of the social and the commercial
   part, Mulenga and Chiwele; the reviewers of education only review */
function finPays(u) { return !!u.admin || (u.role === 'accountant' && finRevParts(u).some(function (p) { return p === 'S' || p === 'C'; })); }
/* beta 1.26 (Elisabeth, 14/12): who goes to the bank (takes money out, puts money in) and who makes the bank transfers (only Gloria)
   is a tick on the person. Until someone has the tick, the rule of before holds: the Director goes to the bank, the reviewers pay */
function finAnyTick(db, k) { return (db.users || []).some(function (x) { return !!x[k] && x.active !== false && !x.deleted; }); }
/* beta 1.32 (Mauro, 16/12): the bank statements are Chiwele's, first thing on Monday. The tick "Writes the bank statements" on the person;
   until someone has it, the reviewers of the commercial part. Only they and the administrator have From the bank */
function finStmt(db, u) { return !!u.admin || !!u.stmt || (!finAnyTick(db, 'stmt') && u.role === 'accountant' && finRevParts(u).indexOf('C') >= 0); }
function finBankGo(db, u) { return !!u.admin || !!u.bankGo || finStmt(db, u) || (!finAnyTick(db, 'bankGo') && u.role === 'director'); }
function finTransfers(db, u) { return !!u.admin || !!u.transfers; }
function finByTransfer(db, q) { return q.pay === 'bank' && finAnyTick(db, 'transfers'); }
/* beta 1.26 (Elisabeth, 14/12): a request can be paid with more vouchers, half at the start of the month and half at the end.
   Each line of a voucher carries its part; the receipt of the whole request goes with the voucher of the last part */
function finVParts(db, id, skip) { var o = []; (db.vouchers || []).forEach(function (v) { if (v.cancelled || v.id === skip) return; (v.lines || []).forEach(function (l) { if (l.id === id) o.push({ v: v, amount: l.amount }); }); }); return o.sort(function (a, b) { return (a.v.date || '') < (b.v.date || '') ? -1 : (a.v.date || '') > (b.v.date || '') ? 1 : (Number(a.v.no) || 0) - (Number(b.v.no) || 0); }); }
function finFull(q) { return q.status === 'Paid' ? finPaid(q) : q.amount; }
function finVRest(db, q, skip) { return Math.round((finFull(q) - finVParts(db, q.id, skip).reduce(function (n, x) { return n + x.amount; }, 0)) * 100) / 100; }
function finVLast(db, q) { var p = finVParts(db, q.id); return p.length && finVRest(db, q) <= 0.005 ? p[p.length - 1].v : null; }
/* what was given out of a request with one voucher: the payments written with that voucher; a payment written without one goes with the first */
function finGivenOn(db, q, v) {
  var p = finVParts(db, q.id), first = p.length ? p[0].v.id : q.voucherId;
  return Math.round((q.pays || []).filter(function (x) { return x.amount > 0 && (x.v ? x.v === v.id : v.id === first); }).reduce(function (n, x) { return n + x.amount; }, 0) * 100) / 100;
}
/* the request carries the number of its last voucher, and all of them when there is more than one */
function finVSet(db, q) {
  var p = finVParts(db, q.id);
  if (!p.length) { delete q.voucher; delete q.voucherId; delete q.voucherDraft; delete q.vids; return; }
  var v = p[p.length - 1].v; q.voucher = v.no; q.voucherId = v.id; if (v.status === 'draft') q.voucherDraft = true; else delete q.voucherDraft;
  if (p.length > 1) q.vids = p.map(function (x) { return x.v.id; }); else delete q.vids;
}
function finVouch(u) { return u.role === 'vouchers' || !!u.admin || (u.role === 'accountant' && finPays(u)); }
/* beta 1.25 (Gloria and Stefano, 11/12): nothing is approved without the money. The money of the account of a request: the last balance
   read on its statement (for the social part also the money received after it), less what was paid after it and what is approved and not paid */
/* beta 1.27 (Mauro, 14/12): the payments of every month that do not come from a requisition. Chiwele writes an estimate for each account,
   then the real amount when it is paid: until then the estimate is set aside from the money free for approvals.
   Salaries are a request of Elena or Mulenga each month: their estimate is set aside until that request is approved */
function finArr(x) { return Array.isArray(x) ? x : []; }
function finFixDue(kind, ym) { return kind !== 'profit' || ['04', '08', '12'].indexOf(String(ym).slice(5, 7)) >= 0; }
function finFixPaid(s, id, ym) { return finArr(s.fixedPaid).filter(function (x) { return x.item === id && x.month === ym; })[0] || null; }
function finSalReqs(db, acct, ym) { return (db.requests || []).filter(function (q) { return q.salary === ym && finAcct(q.section) === acct && (q.status === 'Approved' || q.status === 'Paid'); }); }
function finFixLeft(db, f, ym) {
  var s = db.settings || {};
  if (!finFixDue(f.kind, ym) || finFixPaid(s, f.id, ym)) return 0;
  if (f.kind !== 'salaries') return f.est || 0;
  var q = finSalReqs(db, f.acct, ym); if (q.some(function (x) { return x.status === 'Paid'; })) return 0;
  return Math.max(0, Math.round(((f.est || 0) - q.reduce(function (n, x) { return n + x.amount; }, 0)) * 100) / 100);
}
function finAside(db, acct, ym) { return Math.round(finArr((db.settings || {}).fixed).filter(function (f) { return f.acct === acct; }).reduce(function (n, f) { return n + finFixLeft(db, f, ym); }, 0) * 100) / 100; }
function finAvail(db, code, ym) {
  var acct = finAcct(code), s = db.settings || {}, list = acct === 'SOC' ? (s.cash || []) : ((s.bank || {})[acct] || []), last = list.length ? list[list.length - 1] : null;
  var keys = acct === 'SOC' ? Object.keys(s.weeks || {}).sort() : [];
  if (!last && !keys.length) return null;
  var sum = last ? last.amount : 0;
  keys.forEach(function (k) { var dd = (s.weeksDate || {})[k] || k; if (!last || dd > last.day) sum += s.weeks[k]; });
  /* beta 1.26: the money put in the bank after the balance */
  (s.deposits || []).forEach(function (x) { if (x.acct === acct && (last ? (x.at && last.at ? x.at >= last.at : x.date >= last.day) : finWeekKey(x.date) >= keys[0])) sum += x.amount; });
  (db.requests || []).forEach(function (q) {
    if (finAcct(q.section) !== acct) return;
    var ps = q.pays ? q.pays : (q.status === 'Paid' ? [{ at: q.paidAt, date: finToday(q.paidAt), amount: q.amount }] : []);
    ps.forEach(function (p) { if (last) { if (p.at ? p.at > last.at : p.date > last.day) sum -= p.amount; } else if (finWeekKey(p.date) >= keys[0]) sum -= p.amount; });
    if (q.status === 'Approved' && !q.closed) sum -= Math.max(0, q.amount - finPaid(q));
  });
  /* beta 1.27: the fixed payments paid after the balance, and those still to pay this month */
  finArr(s.fixedPaid).forEach(function (x) { if (x.acct === acct && x.amount > 0 && (last ? (x.at && last.at ? x.at >= last.at : x.date >= last.day) : finWeekKey(x.date) >= keys[0])) sum -= x.amount; });
  if (ym) sum -= finAside(db, acct, ym);
  return Math.round(sum * 100) / 100;
}
/* the paid requests of a section whose receipt is not in yet, paid before the month of today (Gloria, 9/12) */
function finMissing(reqs, sec, today) {
  var m = String(today).slice(0, 7);
  return (reqs || []).filter(function (q) { return q.section === sec && q.status === 'Paid' && !q.receipt && finPaid(q) > 0 && String(q.paidAt || '').slice(0, 7) < m; });
}
/* who ticks the receipt as given: Elisabeth, who collects them (Mauro, 9/12) */
function finRcpt(u) { return u.role === 'vouchers' || !!u.admin; }
function finSeesRequest(u, r) { return finSeesAll(u) || finHasSection(u, r.section) || r.by === u.id || r.behalfId === u.id || finReviews(u, r.section); }
/* steps whose detail is the reviewers' or the Director's note between them: who asked does not get it */
var FIN_PRIVATE_STEPS = ['Reviewed', 'Reviewed by the education office', 'Taken back by the reviewer', 'Sent back to the reviewer', 'Review draft'];
function finPrivate(u, r) { return !(finSeesAll(u) || finReviews(u, r.section) || (r.stage && finRevParts(u).indexOf(r.stage) >= 0)); }
/* the copy of a request for who asked: no justification, comments or drafts of the review */
function finForUser(u, r) {
  if (!finPrivate(u, r)) return r;
  var c = {}, k;
  for (k in r) if (Object.prototype.hasOwnProperty.call(r, k) && ['revJust', 'revNote', 'rvDraft', 'rev1'].indexOf(k) < 0) c[k] = r[k];
  if (r.noteBy === 'director' && r.status === 'Review') c.note = '';
  if (r.trail) c.trail = r.trail.map(function (x) { return FIN_PRIVATE_STEPS.indexOf(x.what) >= 0 ? { at: x.at, by: x.by, what: x.what, detail: '' } : x; });
  return c;
}
/* where a request is now, since when, and if it waits too long (more than 7 days with a reviewer or back with who asked) */
var FIN_LATE_DAYS = 7;
function finWhere(users, r, today) {
  function last(names, dflt) { var t = r.trail || [], i; for (i = t.length - 1; i >= 0; i--) if (names.indexOf(t[i].what) >= 0) return String(t[i].at).slice(0, 10); return String(dflt || r.received || r.created || today).slice(0, 10); }
  function revs() {
    var out = [], i, x;
    for (i = 0; i < users.length; i++) { x = users[i]; if (x.active === false || x.deleted || x.id === r.by) continue; if (r.stage ? finRevParts(x).indexOf(r.stage) >= 0 : finFinal(x, r.section)) out.push(x.name); }
    return out;
  }
  var w = { place: '', who: [], since: '', until: '', note: '' };
  if (r.status === 'Review') {
    w.place = r.revLater && r.revLater > today ? 'later' : 'review'; w.who = revs(); w.until = w.place === 'later' ? r.revLater : ''; w.note = w.place === 'later' ? (r.revLaterNote || '') : '';
    w.since = last(['New request, to review', 'New request', 'Sent again after revision', 'Sent back to the reviewer', 'Taken back by the reviewer', 'Decision undone']);
  } else if (r.status === 'To revise') { w.place = 'back'; w.since = last(['Sent back by the reviewer', 'To revise'], r.decidedAt); }
  else if (r.status === 'Waiting' || r.status === 'Next week') { w.place = r.status === 'Next week' ? 'next' : 'director'; w.since = last(['Reviewed', 'New request', 'Next week', 'Decision undone'], r.revAt || r.received); }
  else { w.place = 'done'; w.since = String(r.decidedAt || r.received || r.created || today).slice(0, 10); }
  w.days = Math.max(0, finDayNum(today) - finDayNum(w.since));
  w.late = (w.place === 'review' || w.place === 'later' || w.place === 'back') && w.days > FIN_LATE_DAYS;
  return w;
}
/* a Section head with no department set on the person asks for any department and says which one on the request */
function finCanAskFor(u, code) { return finHasSection(u, code) || u.role === 'accountant' || (u.role === 'head' && !(u.sections || []).length); }
/* the dates of the agenda are kept by the Accountant, the Director and the administrator; a section head sees them and asks */
function finCanDeadline(u, code) { return u.role === 'director' || u.role === 'accountant' || !!u.admin; }
/* The comments a version answered. Each line: what to write on the comment, who wrote it ('' = anyone), its first words ('' = any),
   written after this time, written before this time ('' = no limit). The times are those of the database (UTC).
   At every sync the database closes the open comments that match. A comment the administrator opens again stays open. */
var FIN_ANSWERED = [
  ['test comment', 'Claude (test)', 'Test comment from the demo', '', ''],
  ['answered in alpha 0.5', '', '', '2026-11-16T08:30:00.000Z', '2026-11-16T13:00:00.000Z'],
  ['answered in alpha 0.9', '', '', '2026-11-16T13:00:00.000Z', '2026-11-17T09:00:00.000Z'],
  ['answered in alpha 0.12', '', '', '2026-11-17T09:00:00.000Z', '2026-11-17T13:00:00.000Z'],
  ['answered in alpha 0.14', '', '', '2026-11-17T13:00:00.000Z', '2026-11-17T13:20:00.000Z'],
  ['answered in alpha 0.23', 'Ana', 'I want only 4 roles', '2026-11-23T00:00:00.000Z', '2026-11-24T00:00:00.000Z'],
  ['answered in alpha 0.23', 'Ana', 'Instead of accountant', '2026-11-23T00:00:00.000Z', '2026-11-24T00:00:00.000Z'],
  ['answered in alpha 0.24', 'Ana', 'I don', '2026-11-23T11:30:00.000Z', '2026-11-23T13:30:00.000Z'],
  ['answered in alpha 0.24', 'Ana', 'there is an issue, of when i create a user', '2026-11-23T11:30:00.000Z', '2026-11-23T13:30:00.000Z'],
  ['answered in alpha 0.24', 'Ana', 'administrator should be able to see all', '2026-11-23T11:30:00.000Z', '2026-11-23T13:30:00.000Z'],
  ['answered in beta 1.3', 'Ana', 'take out the :', '2026-11-24T06:00:00.000Z', '2026-11-24T08:00:00.000Z'],
  ['answered in beta 1.3', 'Mr. Chiwele', 'When clicking on back', '2026-11-24T06:00:00.000Z', '2026-11-24T08:00:00.000Z'],
  ['answered in beta 1.3', 'Mr. Chiwele', 'Expected in euros', '2026-11-24T06:00:00.000Z', '2026-11-24T08:00:00.000Z'],
  ['answered in beta 1.3', 'Mr. Chiwele', 'This zone has too many text', '2026-11-24T06:00:00.000Z', '2026-11-24T08:00:00.000Z'],
  ['answered in beta 1.6', 'Madame Chisha', 'When I click on the different priorities', '2026-11-24T07:00:00.000Z', '2026-11-24T13:00:00.000Z'],
  ['answered in beta 1.6', 'Christoph', 'There should a choice', '2026-11-24T07:00:00.000Z', '2026-11-24T13:00:00.000Z'],
  ['answered in beta 1.6', 'Christoph', 'I think the prirority', '2026-11-24T07:00:00.000Z', '2026-11-24T13:00:00.000Z'],
  ['answered in beta 1.6', 'Christoph', 'The department should be here', '2026-11-24T07:00:00.000Z', '2026-11-24T13:00:00.000Z'],
  ['answered in beta 1.6', 'Ana', 'Here the roles should be', '2026-11-24T07:00:00.000Z', '2026-11-24T13:00:00.000Z'],
  ['answered in beta 1.6', 'Ana', 'Pay and other should be added after', '2026-11-24T07:00:00.000Z', '2026-11-24T13:00:00.000Z'],
  ['answered in beta 1.6', 'Madame Chisha', 'Say: Uplaod', '2026-11-24T07:00:00.000Z', '2026-11-24T13:00:00.000Z'],
  ['answered in beta 1.10', 'Mauro Bifulco', 'In the reviwers there are three roles', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Mauro Bifulco', 'In the administration of users', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Mauro Bifulco', 'take out the option', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Mauro Bifulco', 'For each user can plus', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Mulenga', 'the sending to the director', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Mulenga', 'Add the option of', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Mulenga', 'this is asked directly by mulenga', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Mulenga', 'Add a category: nature', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Stefano Maradini', 'Sould be expected in euros', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Christoph', 'It’s quite slow', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Christoph', 'There is a bug. I have to click', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Christoph', 'In all the screens make an option', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Christoph', 'The box to enter the date', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Christoph', 'Take out the budget breakdown', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.10', 'Ana', 'Can you put the', '2026-11-24T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
  ['answered in beta 1.12', 'Clement', 'This page is also very confusing', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Clement', 'I feel justification and comments', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Stefano Maradini', 'Stefano/Director can put an emergency', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Stefano Maradini', 'There should be an indication of the week', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Stefano Maradini', 'Add a column with the day', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Stefano Maradini', 'add a columns for the number', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Stefano Maradini', 'In generall this page has too much', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Mauro Bifulco', 'Can we add a sepereation', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Mauro Bifulco', 'When editing the profile', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Mauro Bifulco', 'Instead of Head of section', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Mauro Bifulco', 'What does left represent', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Vadia', 'even If i didn', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.12', 'Vadia', 'put again the sing out', '2026-11-25T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ['answered in beta 1.13', 'Vadia', 'visualisation of the history is not nice', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Vadia', 'put icon sign out top right', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Christopher Mulenga', 'che significa group request', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Christopher Mulenga', 'the history is nice but', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Christopher Mulenga', 'posisble duplicate with what', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Christopher Mulenga', 'better if written approved', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Christopher Mulenga', 'Take out the postpone button', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Christopher Mulenga', 'When they choose the activity', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Christopher Mulenga', 'Put the option of not being part', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Stefano Maradini', 'Can you put the left column', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Mauro Bifulco', 'istead of opening the whole request', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Mauro Bifulco', 'This has to be clearer', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Mauro Bifulco', 'put a filter on the request category', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.13', 'Mauro Bifulco', 'The director should be able to revise', '2026-11-30T00:00:00.000Z', '2026-12-03T00:00:00.000Z'],
  ['answered in beta 1.14', 'Mauro Bifulco', 'When deciding the role of the reviwer', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Vadia', 'Delete this part of reviwed', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Clement', 'It would be interesting to help make', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Clement', 'I think there should be another category', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Clement', 'Make the visual coherent and aligned', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Clement', 'There should also be a history of the reviewed', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Clement', 'The reviwer of the social part should also have', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Christopher Mulenga', 'Take out this option of linking requests', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Christopher Mulenga', 'The reviewer doesn', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Stefano Maradini', 'Nice but can be even more clear visually', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Stefano Maradini', 'Back to reviwer, and ask to revise is the same', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Stefano Maradini', 'This page should be only of Weekly decisions', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Stefano Maradini', 'For the whole app whenever there is a page', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'],
  ['answered in beta 1.14', 'Clement', 'it', '2026-12-01T09:05:00.000Z', '2026-12-01T09:12:00.000Z'],
  ['answered in beta 1.17', 'Stefano Maradini', 'I think it would be nice to have an overview', '2026-12-02T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
  ['answered in beta 1.17', 'Stefano Maradini', 'take out reviwed', '2026-12-02T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
  ['answered in beta 1.17', 'Stefano Maradini', 'we know , we are in the director page', '2026-12-02T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
  ['answered in beta 1.17', 'Stefano Maradini', 'What does this mean', '2026-12-02T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
  ['answered in beta 1.17', 'Stefano Maradini', 'i would like to seperate the social from the commercial', '2026-12-02T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
  ['answered in beta 1.17', 'Stefano Maradini', 'It', '2026-12-02T10:00:00.000Z', '2026-12-02T12:00:00.000Z'],
  ['answered in beta 1.18', 'Stefano Maradini', 'In general this platform', '2026-12-04T00:00:00.000Z', '2026-12-08T00:00:00.000Z'],
  ['answered in beta 1.18', 'Stefano Maradini', 'we also have to see', '2026-12-04T00:00:00.000Z', '2026-12-08T00:00:00.000Z'],
  ['answered in beta 1.18', 'Stefano Maradini', 'if we undo an approved', '2026-12-04T00:00:00.000Z', '2026-12-08T00:00:00.000Z'],
  ['answered in beta 1.18', 'Stefano Maradini', 'Make it standardised', '2026-12-04T00:00:00.000Z', '2026-12-08T00:00:00.000Z'],
  ['answered in beta 1.18', 'Chiwele', 'I don', '2026-12-04T05:00:00.000Z', '2026-12-04T08:00:00.000Z'],
  ['answered in beta 1.19', 'Stefano Maradini', 'Put the buttons in a logical', '2026-12-04T11:00:00.000Z', '2026-12-04T12:00:00.000Z'],
  ['answered in beta 1.19', 'Stefano Maradini', 'In fact put send back', '2026-12-04T11:00:00.000Z', '2026-12-04T12:00:00.000Z'],
  ['answered in beta 1.19', 'Stefano Maradini', 'Adjust UI', '2026-12-04T11:00:00.000Z', '2026-12-04T12:00:00.000Z'],
  ['answered in beta 1.19', 'Stefano Maradini', 'The visualisation of this page', '2026-12-04T11:00:00.000Z', '2026-12-04T12:00:00.000Z'],
  ['answered in beta 1.19', 'Mauro', 'The hyperlink here goes back up', '2026-12-04T11:00:00.000Z', '2026-12-04T12:00:00.000Z'],
  ['answered in beta 1.19', 'Mauro', 'Put the option to also install units', '2026-12-04T11:00:00.000Z', '2026-12-04T12:00:00.000Z'],
  /* beta 1.21: the comments of 8/12 (Elisabeth, Mauro Bifulco); the names are left out, the words and the hours are enough */
  ['answered in beta 1.21', '', 'I think it should be subsequent', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'Can this whole editing of the page', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'Any information here should be able to be revised', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'Should be able to save the draft', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'here its should be two seperate parts', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'Here the paid requisitions should be a list', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'even if a requisistions is outside a budget line', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', "'funding and cash' is a duplication", '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', '‘funding and cash’ is a duplication', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'there are three tranches', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'I think the decisions approved and pay', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z'],
  ['answered in beta 1.21', '', 'I don', '2026-12-08T08:00:00.000Z', '2026-12-08T13:00:00.000Z']
  /* beta 1.29: the comments of 9/12 and 11/12 answered in betas 1.24 and 1.25, and those of 15/12 */,
  ['answered in beta 1.24', '', 'i think there should be another tab called draft', '2026-12-09T05:00:00.000Z', '2026-12-09T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'in the tab where the drafts', '2026-12-09T05:00:00.000Z', '2026-12-09T13:00:00.000Z'],
  ['answered in beta 1.24', '', 'can this be visual', '2026-12-09T05:00:00.000Z', '2026-12-09T13:00:00.000Z'],
  ['answered in beta 1.24', '', 'the reviwer can', '2026-12-09T05:00:00.000Z', '2026-12-09T13:00:00.000Z'],
  ['answered in beta 1.24', '', 'this part of the money of december', '2026-12-09T05:00:00.000Z', '2026-12-09T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'the options to store, to voucher', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'When something is sent back by the director', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'The tab shoul only be', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'This part is good for the to add', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'here i made p1 and p2 approved', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'This should be the place where Gloria', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'Here for each request present in the voucher', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'Each finalised payment voucher', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.25', '', 'When there has been a banck statement', '2026-12-11T09:00:00.000Z', '2026-12-11T13:00:00.000Z'],
  ['answered in beta 1.29', '', 'This section should be put on the bank section', '2026-12-15T07:00:00.000Z', '2026-12-15T10:00:00.000Z'],
  ['answered in beta 1.29', '', 'take out this, its a duplication', '2026-12-15T07:00:00.000Z', '2026-12-15T10:00:00.000Z'],
  ['answered in beta 1.29', '', 'Instead of this which is a duplication', '2026-12-15T07:00:00.000Z', '2026-12-15T10:00:00.000Z'],
  ['answered in beta 1.29', '', 'This page should go as from top to bottom', '2026-12-15T07:00:00.000Z', '2026-12-15T10:00:00.000Z'],
  ['answered in beta 1.29', '', 'It should be Back with you for revision', '2026-12-15T07:00:00.000Z', '2026-12-15T10:00:00.000Z'],
  ['answered in beta 1.29', '', 'In the overview there should be an indication of the receipts', '2026-12-15T07:00:00.000Z', '2026-12-15T10:00:00.000Z'],
  ['answered in beta 1.31', '', 'This overviez is not sexu', '2026-12-15T11:00:00.000Z', '2026-12-15T13:00:00.000Z'],
  ['answered in beta 1.31', '', 'There should be a tab with the receipts', '2026-12-15T11:00:00.000Z', '2026-12-15T13:00:00.000Z'],
  ['answered in beta 1.31', '', 'the viw is very small', '2026-12-15T11:00:00.000Z', '2026-12-15T13:00:00.000Z'],
  ['answered in beta 1.31', '', 'why is the view of the vouchers so small', '2026-12-15T11:00:00.000Z', '2026-12-15T13:00:00.000Z'],
  ['answered in beta 1.31', '', 'I really like this progression bar', '2026-12-15T11:00:00.000Z', '2026-12-15T13:00:00.000Z'],
  ['answered in beta 1.31', '', 'There should be the initials of the person', '2026-12-15T11:00:00.000Z', '2026-12-15T13:00:00.000Z'],
  ['answered in beta 1.31', '', 'make it easy for the person reviweing', '2026-12-15T11:00:00.000Z', '2026-12-15T13:00:00.000Z'],
  ['answered in beta 1.31', '', 'This i very uggly', '2026-12-15T11:00:00.000Z', '2026-12-15T13:00:00.000Z'],
  ['answered in beta 1.31', '', 'dobbiamo aggiungere', '2026-12-09T18:00:00.000Z', '2026-12-09T19:30:00.000Z'],
  ['answered in beta 1.31', '', 'a forse anche', '2026-12-09T18:00:00.000Z', '2026-12-09T19:30:00.000Z'],
  ['answered in beta 1.32', '', 'take a way the tab', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'In the overview part of the approval profile', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'Change the brown colour', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'take away the tab from the bank to stefano', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'When i click on the name', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'recipts should be for elisa', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'the receipts, should be available', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'When you print a requisition', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'The receipts tab should be a repostoiry', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'The receipt option should only be available', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z'],
  ['answered in beta 1.32', '', 'you have the process wrong', '2026-12-16T07:00:00.000Z', '2026-12-16T09:00:00.000Z']
];
function finAnswer(db, nowIso) {
  var out = [], cs = db.comments || [], i, j;
  function low(x) { return String(x || '').replace(/\s+/g, ' ').replace(/^ | $/g, '').toLowerCase(); }
  for (i = 0; i < cs.length; i++) {
    var c = cs[i]; if (c.done || c.ans) continue;
    for (j = 0; j < FIN_ANSWERED.length; j++) {
      var a = FIN_ANSWERED[j];
      if (!a[1] && !a[2] && !a[3] && !a[4]) continue;
      if (a[1] && low(c.byName) !== low(a[1])) continue;
      if (a[2] && low(c.text).indexOf(low(a[2])) !== 0) continue;
      if (a[3] && !(String(c.time) >= a[3])) continue;
      if (a[4] && !(String(c.time) < a[4])) continue;
      c.done = true; c.doneBy = 'CYP FIN: ' + a[0]; c.doneAt = nowIso; c.ans = a[0]; out.push(c); break;
    }
  }
  return out;
}
/* a comment on the app itself: which screen, which word, what the person says */
function finCommentRec(d, nowIso, by, byName, demo) {
  return { id: String(d.id), time: nowIso, by: by, byName: byName, demo: !!demo, page: finText(d.page, 40), target: finText(d.target, 160), text: finText(d.text, 600),
    version: finText(d.version, 20), phone: !!d.phone, done: false, doneBy: '', doneAt: '' };
}
/* the lines of a monthly request: budget line, name, amount */
/* the quantities and unit costs the reviewer recommends, one for each item of the request; the request keeps its own */
function finRecItems(list, items) {
  if (!list || !items || list.length !== items.length) return null;
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var q = Math.round(Number(list[i].qty) * 1000) / 1000, p = Math.round(Number(list[i].price) * 100) / 100;
    if (!(q >= 0) || !(p >= 0) || q > 1000000 || p > 100000000 || isNaN(q) || isNaN(p)) return null;
    out.push({ qty: q, price: p, amount: Math.round(q * p * 100) / 100 });
  }
  return out;
}
function finItems(list, rich, open) {
  if (!list || !list.length || list.length > (rich ? 12 : 80)) return null;
  var out = [], sum = 0;
  for (var i = 0; i < list.length; i++) {
    var x = list[i], a = Number(x.amount), it;
    if (!x.line && !(open && rich)) return null;
    it = { line: String(x.line || ''), lineName: x.line ? finText(x.lineName, 120) : '', amount: 0 };
    if (rich) {
      /* an item of a request, as a row of the paper form: what, how many, the cost of one. The amount is quantity x unit cost */
      var w = finText(x.what, 120), q = x.qty === '' || x.qty == null ? 1 : Math.round(Number(x.qty) * 100) / 100, p = Math.round(Number(x.price) * 100) / 100;
      if (!w || !(q > 0 && q <= 1000000) || !(p > 0 && p <= 100000000)) return null;
      a = q * p; it.what = w; it.qty = q; it.price = p;
      if (finText(x.unit, 12)) it.unit = finText(x.unit, 12);
      if (x.stock !== '' && x.stock != null) { var st = Number(x.stock); if (!(st >= 0 && st <= 1000000)) return null; it.stock = Math.round(st * 100) / 100; }
    }
    if (!(a > 0) || a > 100000000) return null;
    a = Math.round(a * 100) / 100; sum += a; it.amount = a;
    out.push(it);
  }
  return { items: out, sum: Math.round(sum * 100) / 100 };
}
/* a request with items: the one budget line they share, or how many lines they touch */
function finItemLine(b, d) {
  var seen = {}, n = 0;
  for (var i = 0; i < b.items.length; i++) if (!seen[b.items[i].line]) { seen[b.items[i].line] = 1; n++; }
  d.line = n === 1 ? b.items[0].line : 'several'; d.lineName = n === 1 ? b.items[0].lineName : n + ' budget lines';
}
function finPeople(x) { if (x === '' || x == null) return 0; var p = Math.round(Number(x)); return p >= 1 && p <= 100000 ? p : -1; }
/* a food request: for how many people, how much, at which price, and what is still in the store */
function finFood(x) {
  if (!x) return null;
  var p = Math.round(Number(x.people)), q = Number(x.qty), pr = Number(x.price), st = x.stock === '' || x.stock == null ? -1 : Number(x.stock);
  if (!(p >= 1 && p <= 100000) || !(q > 0 && q <= 1000000) || !(pr > 0 && pr <= 100000000) || !(st >= 0 && st <= 1000000)) return false;
  return { people: p, qty: Math.round(q * 100) / 100, unit: finText(x.unit, 12) || 'kg', price: Math.round(pr * 100) / 100, stock: Math.round(st * 100) / 100 };
}
/* the parts of a request: on which day each part of the money is needed */
function finParts(list, amount) {
  if (!list || !list.length || list.length < 2 || list.length > 12) return null;
  var out = [], sum = 0;
  for (var i = 0; i < list.length; i++) {
    var a = Math.round(Number(list[i].amount) * 100) / 100;
    if (!finIsDate(list[i].date) || !(a > 0)) return null;
    sum += a; out.push({ date: String(list[i].date), amount: a });
  }
  if (Math.abs(sum - amount) > 0.05) return null;
  out.sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; });
  return out;
}
/* how much of a request is paid so far */
function finPaid(r) {
  if (!r.pays) return r.status === 'Paid' ? r.amount : 0;
  var s = 0; for (var i = 0; i < r.pays.length; i++) s += r.pays[i].amount;
  return Math.round(s * 100) / 100;
}
function finMonthlySecs(s) { return s.monthly || ['SCH', 'FAM']; }
function finPlanned(x) { return ['yes', 'no', 'unsure'].indexOf(String(x)) >= 0 ? String(x) : ''; }
function finText(x, max) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, max || 200); }

/* ---- one change. Returns {ok:true} or {ok:false, error:'...'}; "info" collects what the store must write ---- */
function finApply(db, u, op, nowIso, store, info) {
  var d = op.d || {}, t = op.t, today = finToday(nowIso), s = db.settings, r, x;
  function bump(rec) { db.rev++; rec.rev = db.rev; }
  function fail(e) { return { ok: false, error: e }; }
  function touched(rec, what, detail, quiet) {
    bump(rec);
    if (!quiet) { if (!rec.trail) rec.trail = []; rec.trail.push({ at: nowIso, by: u.name, what: what, detail: finText(detail, 200) }); if (rec.trail.length > 80) rec.trail.splice(0, rec.trail.length - 80); }
    if (info) { if (info.requests.indexOf(rec) < 0) info.requests.push(rec); info.audit.push({ time: nowIso, user: u.name, action: what, no: rec.no || '', detail: detail || '' }); }
  }
  function audit(what, detail) { if (info) info.audit.push({ time: nowIso, user: u.name, action: what, no: '', detail: detail || '' }); }
  function saveFile(photo, name) {
    if (!photo || !photo.b64) return '';
    if (String(photo.b64).length > 1500000) return '';
    return store && store.saveFile ? store.saveFile(name, photo.mime || 'image/jpeg', photo.b64) : 'pending';
  }

  if (t === 'req_new') {
    /* why the money is needed and whether it was planned: asked on the form of 24/11 (beta 1.5); both optional here */
    if (!finCanAskFor(u, d.section) && !(d.now && u.role === 'director' && /^[A-Z]{3}$/.test(String(d.section)))) return fail('section');
    if (!d.id || finFind(db.requests, d.id)) return fail('id');
    var what = finText(d.what, 160), amount = Number(d.amount), bundle = null, month = '', ppl = 0, toRev = false;
    if (d.items && !d.month) {
      /* several items in one request, each on its budget line; without the lines the request goes to the reviewer */
      bundle = finItems(d.items, true, finReviewOn(s)); if (!bundle) return fail('items');
      toRev = finOpenLines(bundle.items);
      if (toRev && finFinal(u, d.section) && !finRoute(db.users, u, d.section)) return fail('line');
      amount = bundle.sum; if (toRev) { d.line = ''; d.lineName = ''; } else finItemLine(bundle, d);
      ppl = finPeople(d.people); if (ppl < 0) return fail('food');
    } else if (d.items) {
      /* one request for the whole month of a section */
      month = String(d.month || '');
      if (!/^\d{4}-\d{2}$/.test(month) || finMonthlySecs(s).indexOf(String(d.section)) < 0) return fail('section');
      for (var mi = 0; mi < db.requests.length; mi++) if (db.requests[mi].month === month && db.requests[mi].section === String(d.section) && db.requests[mi].status !== 'Cancelled' && db.requests[mi].status !== 'Not approved') return fail('again');
      bundle = finItems(d.items); if (!bundle) return fail('amount');
      amount = bundle.sum; d.line = 'monthly'; d.lineName = bundle.items.length + (bundle.items.length === 1 ? ' budget line' : ' budget lines');
    }
    var food = bundle ? null : finFood(d.food);
    if (food === false) return fail('food');
    if (food) amount = Math.round(food.qty * food.price * 100) / 100;
    if (!what) return fail('what');
    if (!(amount > 0) || amount > 100000000) return fail('amount');
    if (!d.line && !toRev) return fail('line');
    /* a request that goes to the review may come without a priority: the reviewer sets it (beta 1.6) */
    if (['P1', 'P2', 'P3'].indexOf(d.prio) < 0 && !(toRev && !d.prio)) return fail('prio');
    if (!finIsDate(d.needed)) return fail('date');
    var created = finIsDate(d.created) && d.created <= today && finDayNum(today) - finDayNum(d.created) <= 30 ? d.created : today;
    var notice = finWorkDays(created, d.needed), emergency = notice < s.noticeDays;
    /* a planned expense sent by the management is known from the plan: it is not an Emergency */
    var planKey = finText(d.plan, 60);
    if (planKey && (u.role === 'accountant' || u.role === 'director')) emergency = false;
    /* the Director's emergency request: approved as it is sent, no review (Stefano, 30/11) */
    var now = !!d.now && u.role === 'director';
    if (now) { if (toRev || !finText(d.why)) return fail('reason'); emergency = true; d.reason = 'Emergency by the Director'; }
    if (emergency && (!finText(d.reason) || !finText(d.why))) return fail('reason');
    /* no new request while receipts of earlier months are missing (Gloria, 9/12); the Director's emergency goes through */
    if (!now && !planKey && finMissing(db.requests, String(d.section), today).length) return fail('receipts');
    if (now) { var av0 = finAvail(db, String(d.section), today.slice(0, 7)); if (av0 !== null && Math.round(amount * 100) / 100 > av0 + 0.005) return fail('money'); }
    db.seq++;
    r = { id: String(d.id), no: 'R' + ('000' + db.seq).slice(-4), section: String(d.section), what: what, amount: Math.round(amount * 100) / 100,
      line: String(d.line || ''), lineName: finText(d.lineName, 120), prio: d.prio || '', needed: d.needed, pay: d.pay === 'cash' ? 'cash' : 'bank',
      salary: d.salary ? today.slice(0, 7) : '', created: created, received: nowIso, notice: notice, emergency: emergency, reason: emergency ? finText(d.reason, 60) : '', why: emergency ? finText(d.why, 200) : '', purpose: finText(d.purpose, 300), planned: finPlanned(d.planned), ends: finIsDate(d.ends) ? d.ends : '', banana: '',
      by: u.id, byName: u.name, byRole: u.role, status: toRev ? 'Review' : 'Waiting', selfRev: !toRev && finReviewOn(s) && finFinal(u, d.section) && !planKey, decidedBy: '', decidedAt: '', note: '', week: '', paidBy: '', paidAt: '',
      receipt: false, receiptBy: '', receiptAt: '', stmt: false, stmtBy: '', stmtAt: '', quoteFile: saveFile(d.photo, 'quotation-' + d.id), receiptFile: '', deadline: d.deadline ? String(d.deadline) : '', plan: planKey, month: month, people: ppl, items: bundle ? bundle.items : null, food: food || null, parts: bundle ? null : finParts(d.parts, Math.round(amount * 100) / 100) };
    if (toRev) { var st0 = finRoute(db.users, u, r.section); if (st0) r.stage = st0; }
    if (now) { r.status = 'Approved'; r.selfRev = false; r.decidedBy = u.name; r.decidedAt = nowIso; r.week = finWeekKey(today); }
    /* a reviewer asks on behalf of a section head (Mulenga, 25/11): the head sees it as his; the review follows who typed it */
    if (d.behalf && u.role === 'accountant') { var bh = finFind(db.users, String(d.behalf)); if (bh && bh.role === 'head' && bh.active !== false) { r.behalf = bh.name; r.behalfId = bh.id; } }
    db.requests.push(r);
    touched(r, now ? 'Emergency approved by the Director' : toRev ? 'New request, to review' : 'New request', what + ' K' + r.amount + (emergency ? ' EMERGENCY' : ''));
    if (r.deadline) {
      x = finFind(db.deadlines, r.deadline);
      if (x && !x.deleted) { if (x.repeat === 'monthly') x.date = finAddMonth(x.date); else x.asked = r.id; bump(x); }
    }
    return { ok: true };
  }

  if (t === 'dl_save') {
    if (!finCanDeadline(u, d.section)) return fail('section');
    var w2 = finText(d.what, 160), am2 = Number(d.amount);
    if (!d.id || !w2 || !(am2 > 0) || !finIsDate(d.date)) return fail('fields');
    x = finFind(db.deadlines, d.id);
    if (x && !finCanDeadline(u, x.section)) return fail('section');
    if (!x) { x = { id: String(d.id), asked: '' }; db.deadlines.push(x); }
    x.section = String(d.section); x.what = w2; x.amount = am2; x.line = String(d.line || ''); x.lineName = finText(d.lineName, 120);
    x.date = d.date; x.repeat = d.repeat === 'monthly' ? 'monthly' : ''; x.pay = d.pay === 'cash' ? 'cash' : 'bank'; x.deleted = false;
    if (x.asked && d.reopen) x.asked = '';
    bump(x); audit('Deadline saved', w2 + ' ' + d.date);
    return { ok: true };
  }
  if (t === 'dl_del') {
    x = finFind(db.deadlines, d.id);
    if (!x) return fail('id');
    if (!finCanDeadline(u, x.section)) return fail('section');
    x.deleted = true; bump(x); audit('Deadline removed', x.what);
    return { ok: true };
  }

  if (t === 'set') {
    if (u.role !== 'director' && !u.admin) return fail('role');
    if (d.noticeDays != null) { var nd = Math.round(Number(d.noticeDays)); if (!(nd >= 0 && nd <= 30)) return fail('fields'); s.noticeDays = nd; }
    if (d.approvalDay != null) { var ad = Math.round(Number(d.approvalDay)); if (!(ad >= 1 && ad <= 5)) return fail('fields'); s.approvalDay = ad; }
    if (d.countFrom != null) { if (!finIsDate(d.countFrom)) return fail('fields'); s.countFrom = d.countFrom; }
    if (d.review != null) s.review = d.review === true || d.review === 'yes';
    if (d.depts != null) s.depts = d.depts === true || d.depts === 'yes';
    bump(s); audit('Rules changed', JSON.stringify({ noticeDays: s.noticeDays, approvalDay: s.approvalDay, countFrom: s.countFrom, review: finReviewOn(s) }));
    return { ok: true };
  }
  /* the spending plan comes from the budget; here the management changes the rule of one line, or says which sections send a monthly request */
  if (t === 'plan_set') {
    if (u.role !== 'accountant' && u.role !== 'director' && !u.admin) return fail('role');
    if (!s.plan) s.plan = {};
    if (d.monthly) {
      if (!d.monthly.length && d.monthly.length !== 0 || d.monthly.length > 40) return fail('fields');
      s.monthly = d.monthly.map(String); bump(s); audit('Monthly request', s.monthly.join(', ') || 'no section');
      return { ok: true };
    }
    var ln = finText(d.line, 20); if (!ln) return fail('fields');
    /* the Accountant prepares the plan, the Director confirms it: a change by the Accountant waits in planDraft */
    var prop = u.role === 'accountant' && !u.admin;
    if (!s.planDraft) s.planDraft = {};
    if (d.rule === null) {
      if (prop) { s.planDraft[ln] = { reset: true, by: u.name, at: nowIso }; bump(s); audit('Spending plan', ln + ': proposed, back to the budget rule'); return { ok: true }; }
      delete s.plan[ln]; delete s.planDraft[ln]; bump(s); audit('Spending plan', ln + ' back to the budget rule'); return { ok: true };
    }
    var q = d.rule || {}, ms = [], k;
    for (k = 0; k < (q.months || []).length; k++) { var mo = Math.round(Number(q.months[k])); if (!(mo >= 1 && mo <= 12)) return fail('fields'); if (ms.indexOf(mo) < 0) ms.push(mo); }
    var tm = Math.round(Number(q.times)), am = Number(q.amount);
    if (['w1', 'w2', 'w3', 'w4', 'spread'].indexOf(q.when) < 0 || !(tm >= 1 && tm <= 8) || !(am >= 0) || am > 100000000 || ['P1', 'P2', 'P3'].indexOf(q.prio) < 0) return fail('fields');
    var nr = { months: ms.sort(function (a, b) { return a - b; }), when: q.when, times: tm, amount: Math.round(am * 100) / 100, prio: q.prio };
    /* fixed: paid by the management, the section does not ask for it */
    if (q.fixed != null) nr.fixed = !!q.fixed;
    /* food: the request says people, quantity, price and what is left in the store */
    if (q.food != null) nr.food = !!q.food;
    if (prop) { nr.by = u.name; nr.at = nowIso; s.planDraft[ln] = nr; bump(s); audit('Spending plan', ln + ': proposed, ' + ms.length + ' months, ' + q.when + ', ' + tm + ' x K' + nr.amount); return { ok: true }; }
    s.plan[ln] = nr; delete s.planDraft[ln];
    bump(s); audit('Spending plan', ln + ': ' + ms.length + ' months, ' + q.when + ', ' + tm + ' x K' + s.plan[ln].amount);
    return { ok: true };
  }
  /* the Director confirms or refuses a change proposed by the Accountant; the Accountant can take a proposal back */
  if (t === 'plan_decide') {
    var yes = !!d.ok;
    if (yes ? (u.role !== 'director' && !u.admin) : (u.role !== 'director' && u.role !== 'accountant' && !u.admin)) return fail('role');
    var pl = finText(d.line, 20), dr = s.planDraft && s.planDraft[pl];
    if (!dr) return { ok: true };
    if (!s.plan) s.plan = {};
    if (yes) {
      if (dr.reset) delete s.plan[pl];
      else { s.plan[pl] = { months: dr.months, when: dr.when, times: dr.times, amount: dr.amount, prio: dr.prio }; if (dr.fixed != null) s.plan[pl].fixed = !!dr.fixed; if (dr.food != null) s.plan[pl].food = !!dr.food; }
    }
    delete s.planDraft[pl]; bump(s); audit('Spending plan', pl + ': change ' + (yes ? 'confirmed' : 'not confirmed'));
    return { ok: true };
  }
  if (t === 'week_money') {
    if (u.role !== 'accountant' && u.role !== 'director' && !u.admin) return fail('role');
    /* beta 1.24 (Christopher Mulenga, 9/12): the money of the month (expected, tranches, social budget) is written by the Director only;
       the accountants keep the balances read on the bank statements */
    if (d.kind !== 'cash' && d.kind !== 'bank' && u.role !== 'director' && !u.admin) return fail('role');
    /* beta 1.26 (Elisabeth, 14/12): Gloria tells the balances, Mulenga and Chiwele write them */
    if ((d.kind === 'cash' || d.kind === 'bank') && !finStmt(db, u)) return fail('role');
    /* two numbers for each week: the money expected, and the money received with its date */
    /* the money comes in the first, the second and the last week of the month: an indicative amount for each */
    if (d.kind === 'indicative') {
      if (['w1', 'w2', 'last'].indexOf(d.slot) < 0) return fail('fields');
      if (!s.tranche) s.tranche = {};
      if (d.amount === null || d.amount === '') delete s.tranche[d.slot];
      else { var ia = Number(d.amount); if (!(ia >= 0) || ia > 1000000000) return fail('fields'); s.tranche[d.slot] = ia; }
      bump(s); audit('Indicative money', d.slot + ' ' + (s.tranche[d.slot] != null ? 'K' + s.tranche[d.slot] : 'removed'));
      return { ok: true };
    }
    /* the social budget of the month, made every month by the office (Mauro, 8/12): one figure, with who wrote it and its revisions */
    if (d.kind === 'socbud') {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(d.month))) return fail('fields');
      if (!s.monthSoc) s.monthSoc = {};
      if (d.amount === null || d.amount === '') delete s.monthSoc[d.month];
      else {
        var sa = Math.round(Number(d.amount) * 100) / 100; if (!(sa >= 0) || sa > 1000000000) return fail('fields');
        var prev = s.monthSoc[d.month], lg = prev && prev.log ? prev.log.slice(-29) : [];
        lg.push({ amount: sa, at: nowIso, by: u.name });
        s.monthSoc[d.month] = { amount: sa, by: u.name, at: nowIso, log: lg };
      }
      bump(s); audit('Social budget of the month', d.month + ' ' + (s.monthSoc[d.month] ? 'K' + s.monthSoc[d.month].amount : 'removed'));
      return { ok: true };
    }
    /* one number for each month: the money expected in the month */
    if (d.kind === 'month') {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(d.month))) return fail('fields');
      if (!s.monthExp) s.monthExp = {};
      if (!s.monthEur) s.monthEur = {};
      /* the money comes in euros: the euros and the exchange rate are kept, the Kwacha are euros x rate */
      var me = d.eur === null || d.eur === '' || d.eur == null ? null : Number(d.eur), mr = d.rate === null || d.rate === '' || d.rate == null ? null : Number(d.rate);
      if (me !== null && !(me >= 0 && me <= 100000000)) return fail('fields');
      if (mr !== null && !(mr > 0 && mr <= 10000)) return fail('fields');
      if (d.amount === null || d.amount === '') { delete s.monthExp[d.month]; delete s.monthEur[d.month]; }
      else {
        var ma = me !== null && mr !== null ? Math.round(me * mr * 100) / 100 : Number(d.amount);
        if (!(ma >= 0) || ma > 1000000000) return fail('fields');
        s.monthExp[d.month] = ma;
        if (me !== null && mr !== null) s.monthEur[d.month] = { eur: me, rate: mr }; else delete s.monthEur[d.month];
      }
      /* every change of the money expected in a month is kept: the first figure and its revisions */
      if (!s.monthLog) s.monthLog = {};
      var ml = s.monthLog[d.month] || (s.monthLog[d.month] = []);
      ml.push({ amount: s.monthExp[d.month] != null ? s.monthExp[d.month] : null, at: nowIso, by: u.name }); if (ml.length > 30) ml.splice(0, ml.length - 30);
      bump(s); audit('Money for the month', d.month + ' ' + (s.monthExp[d.month] != null ? 'expected K' + s.monthExp[d.month] + (s.monthEur[d.month] ? ' (EUR ' + s.monthEur[d.month].eur + ' x ' + s.monthEur[d.month].rate + ')' : '') : 'removed'));
      return { ok: true };
    }
    /* the cash counted in the bank and in the box: from that moment the cash is counted from this figure.
       Since the accounts (Chiwele, 1/12) it is the balance of an account: 'cash' alone is the social account */
    if (d.kind === 'cash' || d.kind === 'bank') {
      var aid = d.kind === 'cash' ? 'SOC' : String(d.acct || '');
      if (!finIsAcct(aid)) return fail('fields');
      var al = finAcctList(s, aid), an = '';
      for (var ai = 0; ai < FIN_ACCTS.length; ai++) if (FIN_ACCTS[ai][0] === aid) an = FIN_ACCTS[ai][1];
      if (d.amount === null || d.amount === '') { if (!al.length) return fail('fields'); al.pop(); bump(s); audit('Balance of an account', an + ': last one removed'); return { ok: true }; }
      var ca = Math.round(Number(d.amount) * 100) / 100;
      if (!(ca >= -1000000000 && ca <= 1000000000) || isNaN(ca)) return fail('fields');
      var cday = finIsDate(d.day) && d.day <= today ? d.day : today;
      al.push({ amount: ca, at: nowIso, day: cday, by: u.name }); if (al.length > 60) al.splice(0, al.length - 60);
      bump(s); audit('Balance of an account', an + ': K' + ca + ' on ' + cday);
      return { ok: true };
    }
    if (!finIsDate(d.week)) return fail('fields');
    var wk = finWeekKey(d.week), kind = d.kind === 'expected' ? 'expected' : 'received';
    if (!s.weeksExp) s.weeksExp = {};
    if (!s.weeksDate) s.weeksDate = {};
    if (d.amount === null || d.amount === '') {
      if (kind === 'expected') delete s.weeksExp[wk]; else { delete s.weeks[wk]; delete s.weeksDate[wk]; }
      bump(s); audit('Money for the week', wk + ' ' + kind + ' removed');
      return { ok: true };
    }
    var wm = Number(d.amount);
    if (!(wm >= 0)) return fail('fields');
    if (kind === 'expected') { s.weeksExp[wk] = wm; audit('Money for the week', wk + ' expected K' + wm); }
    else {
      var got = finIsDate(d.date) && d.date <= finAddDays(today, 1) ? d.date : today;
      s.weeks[wk] = wm; s.weeksDate[wk] = got; audit('Money for the week', wk + ' received K' + wm + ' on ' + got);
    }
    bump(s);
    return { ok: true };
  }

  if (t === 'user_save') {
    if (!u.admin) return fail('role');
    var nm = finText(d.name, 60);
    if (!d.id || !nm || FIN_ROLES.indexOf(d.role) < 0) return fail('fields');
    x = finFind(db.users, d.id);
    if (!x) { if (!d.salt || !d.cred) return fail('pin'); x = { id: String(d.id), fails: 0, lockUntil: '' }; db.users.push(x); }
    if (d.deleted && x.id === u.id) return fail('self');
    var wasAdmin = !!x.admin && x.active !== false, willAdmin = !!d.admin && d.active !== false && !d.deleted;
    if (wasAdmin && !willAdmin) {
      var others = 0; for (var i = 0; i < db.users.length; i++) if (db.users[i] !== x && db.users[i].admin && db.users[i].active !== false) others++;
      if (!others) return fail('last_admin');
    }
    x.name = nm; x.title = finText(d.title, 40); x.role = d.role; x.sections = (d.sections || []).map(String); x.reviews = (d.reviews || []).map(String).filter(function (p) { return p === 'S' || p === 'C' || p === 'E'; }); x.admin = !!d.admin; x.bankGo = !!d.bankGo; x.stmt = !!d.stmt; x.transfers = !!d.transfers; x.revBy = x.role === 'head' && ['S', 'C', 'E'].indexOf(d.revBy) >= 0 ? d.revBy : ''; x.active = d.active !== false && !d.deleted; if (d.deleted) x.deleted = true; else delete x.deleted;
    if (d.salt && d.cred) { x.salt = String(d.salt); x.cred = String(d.cred); x.fails = 0; x.lockUntil = ''; }
    /* the departments sent straight to a reviewer: one reviewer for each department, so a department ticked here leaves the others */
    var rd = []; (d.revDepts || []).slice(0, 80).forEach(function (c) { c = String(c); if (/^[A-Z]{3}$/.test(c) && rd.indexOf(c) < 0) rd.push(c); });
    x.revDepts = x.reviews.length && x.active ? rd : [];
    if (x.revDepts.length) for (var oi = 0; oi < db.users.length; oi++) {
      var ou = db.users[oi]; if (ou === x || !(ou.revDepts || []).length) continue;
      var kept = ou.revDepts.filter(function (c) { return x.revDepts.indexOf(c) < 0; });
      if (kept.length !== ou.revDepts.length) { audit('Departments moved', ou.revDepts.filter(function (c) { return kept.indexOf(c) < 0; }).join(', ') + ': from ' + ou.name + ' to ' + nm); ou.revDepts = kept; bump(ou); }
    }
    bump(x); audit(d.deleted ? 'Person deleted' : 'Person saved', nm + ' (' + x.role + ')' + (x.revDepts.length ? ', reviews ' + x.revDepts.join(', ') : ''));
    return { ok: true };
  }
  if (t === 'pin') {
    if (!d.salt || !d.cred) return fail('fields');
    u.salt = String(d.salt); u.cred = String(d.cred); bump(u); audit('PIN changed', '');
    return { ok: true };
  }

  if (t === 'comment_new') {
    if (!db.comments) db.comments = [];
    if (!d.id || finFind(db.comments, d.id)) return fail('id');
    if (!finText(d.text)) return fail('comment');
    if (db.comments.length >= 3000) return fail('full');
    x = finCommentRec(d, nowIso, u.id, u.name, false);
    db.comments.push(x); bump(x);
    if (info) { info.comments.push(x); }
    audit('Comment on the app', x.page + ': ' + x.text.slice(0, 80));
    return { ok: true };
  }
  if (t === 'comment_done') {
    if (!u.admin) return fail('role');
    x = finFind(db.comments || [], d.id);
    if (!x) return fail('id');
    x.done = d.done !== false; x.doneBy = x.done ? u.name : ''; x.doneAt = x.done ? nowIso : '';
    if (!x.done && !x.ans) x.ans = 'opened again';
    bump(x); if (info) info.comments.push(x);
    return { ok: true };
  }

  /* the budget of a year, uploaded from Excel by the Director (Mauro, 15/12) */
  if (t === 'budget_save') {
    if (u.role !== 'director' && !u.admin) return fail('role');
    var by = Number(d.year);
    if (!(by >= finYear(s) && by <= finYear(s) + 1)) return fail('year');
    var bb = { sections: d.sections }, be = finBudgetOk(bb); if (be) return fail('budget');
    if (!s.budgets) s.budgets = {};
    s.budgets[by] = { year: by, sections: d.sections, by: u.name, at: nowIso, file: finText(d.file, 80) };
    for (var bk in s.budgets) if (s.budgets.hasOwnProperty(bk) && Number(bk) < finYear(s)) delete s.budgets[bk];
    bump(s); audit('Budget written', by + ': ' + d.sections.length + ' sections');
    return { ok: true };
  }
  /* closing the year: its figures are kept, the approved requests not paid go to the new year, the new budget opens */
  if (t === 'year_close') {
    if (u.role !== 'director' && !u.admin) return fail('role');
    var cy = finYear(s);
    if (Number(d.year) !== cy) return fail('year');
    if (!s.budgets || !s.budgets[cy + 1]) return fail('nobudget');
    if (!d.report || typeof d.report !== 'object' || JSON.stringify(d.report).length > 300000) return fail('fields');
    var car = Array.isArray(d.carried) ? d.carried.filter(function (id) { return !!finFind(db.requests, id); }).slice(0, 3000) : [];
    if (!s.closed) s.closed = {};
    s.closed[cy] = { year: cy, by: u.name, at: nowIso, report: d.report, carried: car.length };
    s.carried = car; s.year = cy + 1; s.countFrom = (cy + 1) + '-01-01';
    delete s.budgets[cy];
    bump(s); audit('Year closed', cy + ': ' + car.length + ' approved requests not paid go to ' + (cy + 1));
    return { ok: true };
  }
  if (t === 'req_wipe') {
    if (!u.admin) return fail('role');
    if (d.confirm !== 'DELETE') return fail('fields');
    var gone = db.requests; db.requests = []; db.seq = 0;
    /* beta 1.30, start clean (Mauro, 15/12): the vouchers and the money written while testing go too; people, PINs, rules, plan, budgets and comments stay */
    if (d.all) {
      gone = { requests: gone, vouchers: db.vouchers || [], settings: {} };
      db.vouchers = [];
      ['weeks', 'weeksDate', 'weeksExp', 'monthExp', 'monthEur', 'monthLog', 'tranche', 'cash', 'bank', 'monthSoc', 'deposits', 'fixedPaid', 'carried'].forEach(function (k) { if (s[k] != null) { gone.settings[k] = s[k]; delete s[k]; } });
      s.countFrom = finYear(s) + '-01-01';
    }
    for (var wi = 0; wi < db.deadlines.length; wi++) if (db.deadlines[wi].asked) { db.deadlines[wi].asked = ''; bump(db.deadlines[wi]); }
    bump(s); s.wipeRev = db.rev;
    if (info) info.wipe = gone;
    var gn = d.all ? gone.requests.length : gone.length;
    audit(d.all ? 'Started clean' : 'All requests deleted', gn + (gn === 1 ? ' request' : ' requests') + (d.all ? ', ' + gone.vouchers.length + ' vouchers and the money written' : ''));
    return { ok: true };
  }

  /* everything below changes one request */
  /* the reviewer groups requests that are one need: each request keeps its record and amounts */
  if (t === 'req_group') {
    var gl = (d.ids || []).map(function (id) { return finFind(db.requests, id); });
    if (!gl.length || gl.some(function (x) { return !x; })) return fail('fields');
    if (gl.some(function (x) { return !(x.stage ? finRevParts(u).indexOf(x.stage) >= 0 : finReviews(u, x.section)) || ['Review', 'Waiting', 'Next week'].indexOf(x.status) < 0; })) return fail('role');
    var gn = d.name == null ? '' : finText(d.name, 60);
    if (d.name != null && (!gn || gl.length < 2)) return fail('fields');
    var gid = gn ? 'g' + gl[0].id : '';
    gl.forEach(function (x) { if (gn) x.grp = { id: gid, name: gn }; else delete x.grp; touched(x, gn ? 'Grouped as one need' : 'Taken out of the group', gn); });
    return { ok: true };
  }
  /* the payment voucher of the dossier (beta 1.20): after the payment, several paid requests on one voucher, as on paper */
  /* beta 1.27: the fixed payments of each account (Chiwele): an estimate, then the real amount when paid */
  if (t === 'fixed_save' || t === 'fixed_paid') {
    if (!finPays(u) && u.role !== 'director' && !u.admin) return fail('role');
    if (!db.settings) db.settings = {};
    var fs = db.settings, fl = fs.fixed || (fs.fixed = []), fp = fs.fixedPaid || (fs.fixedPaid = []);
    if (t === 'fixed_save') {
      var fx = finFind(fl, d.id);
      if (d.clear) { if (!fx) return fail('id'); fl.splice(fl.indexOf(fx), 1); bump(fs); audit('Fixed payment taken off', fx.acct + ' ' + fx.kind); return { ok: true }; }
      if (!d.id || !finIsAcct(String(d.acct || '')) || !FIN_FIXED.some(function (k) { return k[0] === d.kind; })) return fail('fields');
      if ((d.kind === 'vat' || d.kind === 'profit') && String(d.acct) === 'SOC') return fail('fields');
      var fe = Math.round(Number(d.est) * 100) / 100; if (!(fe >= 0 && fe <= 1000000000)) return fail('amount');
      if (!fx && fl.some(function (f) { return f.acct === String(d.acct) && f.kind === d.kind; })) return fail('id');
      if (!fx) { fx = { id: String(d.id), acct: String(d.acct), kind: d.kind }; fl.push(fx); }
      if (d.day != null && d.day !== '') { var fdy = Number(d.day); if (!(fdy >= 1 && fdy <= 31 && fdy === Math.floor(fdy))) return fail('fields'); fx.day = fdy; }
      fx.est = fe; fx.by = u.name; fx.at = nowIso; bump(fs); audit('Fixed payment estimate', fx.acct + ' ' + fx.kind + ' K' + fe);
      return { ok: true };
    }
    var fi = finFind(fl, d.item); if (!fi) return fail('id');
    var fm = /^\d{4}-\d{2}$/.test(String(d.month || '')) ? String(d.month) : today.slice(0, 7), fo = finFixPaid(fs, fi.id, fm);
    if (d.clear) { if (!fo) return fail('id'); fp.splice(fp.indexOf(fo), 1); bump(fs); audit('Fixed payment not paid', fi.acct + ' ' + fi.kind + ' ' + fm); return { ok: true }; }
    if (fo) return fail('id');
    var fa = Math.round(Number(d.amount) * 100) / 100; if (!(fa >= 0 && fa <= 1000000000)) return fail('amount');
    if (d.date && (!finIsDate(d.date) || d.date > today)) return fail('date');
    fp.push({ item: fi.id, acct: fi.acct, kind: fi.kind, month: fm, amount: fa, date: d.date || today, by: u.name, at: nowIso });
    if (fp.length > 600) fp.splice(0, fp.length - 600);
    bump(fs); audit('Fixed payment paid', fi.acct + ' ' + fi.kind + ' ' + fm + ' K' + fa);
    return { ok: true };
  }
  /* beta 1.26 (Elisabeth, 14/12): who goes to the bank also puts money in; it adds to the balance of the account */
  if (t === 'deposit') {
    if (!finBankGo(db, u)) return fail('role');
    if (!db.settings) db.settings = {};
    var ds = db.settings, dps = ds.deposits || (ds.deposits = []);
    if (d.clear) { var dx = finFind(dps, d.id); if (!dx) return fail('id'); if (dx.byId !== u.id && !u.admin) return fail('role'); dps.splice(dps.indexOf(dx), 1); bump(ds); audit('Money put in the bank taken back', dx.acct + ' K' + dx.amount); return { ok: true }; }
    if (!d.id || finFind(dps, d.id)) return fail('id');
    if (!finIsAcct(String(d.acct || ''))) return fail('fields');
    var dpa = Math.round(Number(d.amount) * 100) / 100; if (!(dpa > 0 && dpa <= 1000000000)) return fail('amount');
    if (d.date && (!finIsDate(d.date) || d.date > today)) return fail('date');
    var dpf = saveFile(d.photo, 'deposit-' + d.id);
    dps.push({ id: String(d.id), acct: String(d.acct), amount: dpa, date: d.date || today, note: finText(d.note, 200), photo: dpf || '', by: u.name, byId: u.id, at: nowIso });
    if (dps.length > 300) dps.splice(0, dps.length - 300);
    bump(ds); audit('Money put in the bank', String(d.acct) + ' K' + dpa + ' on ' + (d.date || today));
    return { ok: true };
  }
  if (t === 'voucher_new') {
    if (!finVouch(u)) return fail('role');
    if (!db.vouchers) db.vouchers = [];
    if (!d.id || finFind(db.vouchers, d.id)) return fail('id');
    var vno = finText(d.no, 12), vl = d.lines || [], vlines = [], vtot = 0;
    if (!vno) return fail('no');
    for (var vi = 0; vi < db.vouchers.length; vi++) if (db.vouchers[vi].no === vno && !db.vouchers[vi].cancelled) return fail('again');
    if (!vl.length || vl.length > 20) return fail('fields');
    if (d.date && !finIsDate(d.date)) return fail('fields');
    for (vi = 0; vi < vl.length; vi++) {
      var vr = vl[vi] ? finFind(db.requests, vl[vi].id) : null;
      if (!vr || vr.status !== 'Paid' || vr.voucher || vlines.some(function (x) { return x.id === vr.id; })) return fail('status');
      var va = finPaid(vr); if (!(va > 0)) return fail('amount');
      vlines.push({ id: vr.id, no: vr.no || '', acct: finText(vl[vi].acct, 24) || 'CYP', what: finText(vl[vi].what, 80) || finText(vr.what, 80), amount: va, receipt: !!vr.receipt || !!vl[vi].receipt });
      vtot += va;
    }
    var kind = d.kind === 'assoc' || d.kind === 'cond' ? d.kind : '';
    /* the actual total, written by hand when the cash is rounded (Mauro, 8/12): optional, next to the total of the lines */
    var vact = d.actual === '' || d.actual == null ? null : Math.round(Number(d.actual) * 100) / 100;
    if (vact !== null && !(vact > 0 && vact <= 100000000)) return fail('amount');
    var vo = { id: String(d.id), no: vno, date: d.date || today, project: finText(d.project, 40), cheque: finText(d.cheque, 30), transfer: finText(d.transfer, 40), payee: finText(d.payee, 60), recBy: finText(d.recBy, 60), kind: kind,
      lines: vlines, total: Math.round(vtot * 100) / 100, actual: vact, by: u.id, byName: u.name, at: nowIso, cancelled: null };
    db.vouchers.push(vo); bump(vo);
    vlines.forEach(function (x) { var q = finFind(db.requests, x.id); q.voucher = vno; q.voucherId = vo.id; if (x.receipt && !q.receipt) { q.receipt = true; q.receiptBy = u.name; q.receiptAt = nowIso; q.receiptTick = true; } touched(q, 'Payment voucher', 'nr ' + vno + (x.receipt ? ', receipt checked' : '')); });
    audit('Payment voucher', 'nr ' + vno + ', K' + vo.total);
    return { ok: true };
  }
  /* the two marks of the paper (Elisabeth, 8/12): the red R by a line, receipt checked; the red R on top, recorded in her Excel file */
  if (t === 'voucher_tick') {
    if (!finVouch(u)) return fail('role');
    var tv = finFind(db.vouchers || [], d.id), on2 = !!d.on;
    if (!tv || tv.cancelled) return fail('id');
    if (d.what === 'actual') {
      var na = d.value === '' || d.value == null ? null : Math.round(Number(d.value) * 100) / 100;
      if (na !== null && !(na > 0 && na <= 100000000)) return fail('amount');
      tv.actual = na; bump(tv); audit('Voucher actual total', 'nr ' + tv.no + ': ' + (na === null ? 'none' : 'K' + na)); return { ok: true };
    }
    if (d.what === 'recorded') { tv.recorded = on2; tv.recordedBy = on2 ? u.name : ''; tv.recordedAt = on2 ? nowIso : ''; bump(tv); audit(on2 ? 'Voucher recorded in the Excel file' : 'Voucher not recorded', 'nr ' + tv.no); return { ok: true }; }
    if (d.what !== 'receipt') return fail('fields');
    if (!finRcpt(u)) return fail('role');
    var tl = null; for (var ti = 0; ti < tv.lines.length; ti++) if (tv.lines[ti].id === d.req) tl = tv.lines[ti];
    var tq = tl ? finFind(db.requests, tl.id) : null; if (!tl || !tq) return fail('id');
    if (tq.status !== 'Paid') return fail('status');
    tl.receipt = on2; bump(tv);
    tq.receipt = on2; tq.receiptBy = on2 ? u.name : ''; tq.receiptAt = on2 ? nowIso : ''; if (on2) tq.receiptTick = true; else delete tq.receiptTick;
    touched(tq, on2 ? 'Receipt checked' : 'Receipt not checked', 'voucher nr ' + tv.no);
    return { ok: true };
  }
  if (t === 'voucher_save') {
    if (!finVouch(u)) return fail('role');
    if (!db.vouchers) db.vouchers = [];
    if (!d.id) return fail('id');
    var sv = finFind(db.vouchers, d.id), sno = finText(d.no, 12), sl = d.lines || [], slines = [], stot = 0;
    if (sv && sv.cancelled) return fail('status');
    /* the same name for every voucher: the number alone, digits (Elisabeth, 8/12) */
    if (!/^\d{1,8}$/.test(sno)) return fail('no');
    sno = String(Number(sno));
    for (var si = 0; si < db.vouchers.length; si++) { var ov = db.vouchers[si]; if (ov.id !== d.id && !ov.cancelled && String(Number(ov.no)) === sno) return fail('again'); }
    var fin = !!d.final || !!(sv && sv.status !== 'draft');
    if (sl.length > 30 || (fin && !sl.length)) return fail('fields');
    /* one bank account for each voucher (Mauro, 9/12) */
    var sbank = d.bank == null ? (sv && sv.bank) || '' : String(d.bank);
    if (sbank && !FIN_ACCTS.some(function (a) { return a[0] === sbank; })) return fail('fields');
    if (fin && !sbank) return fail('bank');
    if (d.date && !finIsDate(d.date)) return fail('fields');
    var sact = d.actual === '' || d.actual == null ? null : Math.round(Number(d.actual) * 100) / 100;
    if (sact !== null && !(sact > 0 && sact <= 100000000)) return fail('amount');
    for (si = 0; si < sl.length; si++) {
      var sr = sl[si] ? finFind(db.requests, sl[si].id) : null;
      /* beta 1.22 (Mauro, 9/12): the voucher is made after the approval, before the money is taken from the bank */
      if (!sr || (sr.status !== 'Paid' && sr.status !== 'Approved') || slines.some(function (x) { return x.id === sr.id; })) return fail('status');
      /* beta 1.26: the part of the request on this voucher; what is left goes on another voucher */
      var srest = finVRest(db, sr, d.id); if (!(srest > 0.005)) return fail('status');
      var sa2 = sl[si].amount === '' || sl[si].amount == null ? srest : Math.round(Number(sl[si].amount) * 100) / 100;
      if (!(sa2 > 0) || sa2 > srest + 0.005) return fail('part');
      /* the receipt is Elisabeth's tick (Mauro, 9/12): others keep what is there */
      var srec = sr.status === 'Paid' && (finRcpt(u) ? !!sl[si].receipt : !!sr.receipt);
      slines.push({ id: sr.id, no: sr.no || '', acct: finText(sl[si].acct, 24) || 'CYP', what: finText(sl[si].what, 80) || finText(sr.what, 80), amount: sa2, receipt: srec });
      stot += sa2;
    }
    var before = sv ? sv.lines.map(function (x) { return x.id; }) : [];
    if (!sv) { sv = { id: String(d.id), by: u.id, byName: u.name, at: nowIso, cancelled: null, lines: [] }; db.vouchers.push(sv); }
    var wasFinal = sv.status !== 'draft' && before.length > 0 && !!sv.no;
    sv.no = sno; sv.date = d.date || sv.date || today; sv.project = finText(d.project, 40); sv.cheque = finText(d.cheque, 30); sv.transfer = finText(d.transfer, 40); sv.payee = finText(d.payee, 60); sv.recBy = finText(d.recBy, 60);
    sv.kind = d.kind === 'assoc' || d.kind === 'cond' ? d.kind : ''; sv.bank = sbank; sv.actual = sact; sv.recorded = !!d.recorded; sv.lines = slines; sv.total = Math.round(stot * 100) / 100;
    sv.status = fin ? 'final' : 'draft'; sv.editBy = u.name; sv.editAt = nowIso; bump(sv);
    /* the requests: the ones taken off are free again; the ones on it carry its number and, with R, their receipt */
    db.requests.forEach(function (q) {
      var on = slines.filter(function (x) { return x.id === q.id; })[0];
      if (before.indexOf(q.id) >= 0 && !on) { finVSet(db, q); touched(q, 'Taken off a payment voucher', 'nr ' + sno); return; }
      if (!on) return;
      var isNew = before.indexOf(q.id) < 0, ch = isNew || !!q.voucherDraft !== !fin;
      finVSet(db, q);
      /* a part before the last: the receipt stays with the request, on the voucher of the last part */
      var lastV = finVLast(db, q);
      if (finVParts(db, q.id).length > 1 && (!lastV || lastV.id !== sv.id)) { on.receipt = !!q.receipt; return void ((isNew || ch) && touched(q, fin ? 'Payment voucher' : 'Payment voucher, draft', 'nr ' + sno + ', K' + on.amount + ' of K' + finFull(q))); }
      if (!!q.receipt !== on.receipt) { q.receipt = on.receipt; q.receiptBy = on.receipt ? u.name : ''; q.receiptAt = on.receipt ? nowIso : ''; if (on.receipt) q.receiptTick = true; else delete q.receiptTick; touched(q, on.receipt ? 'Receipt checked' : 'Receipt not checked', 'voucher nr ' + sno); }
      if (isNew || ch) touched(q, fin ? 'Payment voucher' : 'Payment voucher, draft', 'nr ' + sno + (on.amount < finFull(q) - 0.005 ? ', K' + on.amount + ' of K' + finFull(q) : ''));
    });
    audit(fin ? (wasFinal ? 'Payment voucher changed' : 'Payment voucher') : 'Payment voucher, draft', 'nr ' + sno + ', K' + sv.total);
    return { ok: true };
  }
  /* beta 1.22 (Mauro, 9/12): Stefano or Gloria take the money of a voucher from the bank and keep the bank's paper;
     Elisabeth puts the dossier together; Mulenga or Chiwele check it before it is stored */
  if (t === 'voucher_withdraw') {
    if (!finBankGo(db, u)) return fail('role');
    var wv = finFind(db.vouchers || [], d.id);
    if (!wv || wv.cancelled) return fail('id');
    if (wv.status === 'draft') return fail('status');
    if (d.clear) { if (wv.dossier) return fail('status'); delete wv.withdraw; bump(wv); audit('Withdrawal taken back', 'voucher nr ' + wv.no); return { ok: true }; }
    var wa = d.amount === '' || d.amount == null ? (wv.actual != null ? wv.actual : wv.total) : Math.round(Number(d.amount) * 100) / 100;
    if (!(wa > 0 && wa <= 100000000)) return fail('amount');
    if (d.date && (!finIsDate(d.date) || d.date > finAddDays(today, 1))) return fail('date');
    var wf = saveFile(d.photo, 'withdrawal-' + wv.id);
    wv.withdraw = { date: d.date || today, amount: wa, by: u.name, at: nowIso, note: finText(d.note, 200), photo: wf || (wv.withdraw && wv.withdraw.photo) || '' };
    bump(wv);
    db.requests.forEach(function (q) { if (q.voucherId === wv.id) touched(q, 'Money taken from the bank', 'voucher nr ' + wv.no); });
    audit('Money taken from the bank', 'voucher nr ' + wv.no + ', K' + wa);
    return { ok: true };
  }
  if (t === 'voucher_dossier') {
    var dv = finFind(db.vouchers || [], d.id), dw = d.what, don = !!d.on;
    if (!dv || dv.cancelled) return fail('id');
    if (dw === 'dossier') {
      if (!finRcpt(u)) return fail('role');
      if (don) {
        if (dv.status === 'draft') return fail('status');
        /* beta 1.26: the money of the transfers does not go through a withdrawal; the receipt goes with the voucher of the last part */
        if (!dv.withdraw && dv.lines.some(function (l) { var lq = finFind(db.requests, l.id); return !lq || !finByTransfer(db, lq); })) return fail('status');
        for (var di = 0; di < dv.lines.length; di++) {
          var dq = finFind(db.requests, dv.lines[di].id); if (!dq) return fail('receipts');
          if (dq.status !== 'Paid' && finGivenOn(db, dq, dv) < dv.lines[di].amount - 0.005) return fail('receipts');
          var dl = finVLast(db, dq); if (dl && dl.id === dv.id && !dq.receipt) return fail('receipts');
        }
        dv.dossier = { by: u.name, at: nowIso };
      } else { if (dv.stored) return fail('status'); delete dv.dossier; }
    } else if (dw === 'stored') {
      if (!finPays(u)) return fail('role');
      if (don) { if (!dv.dossier) return fail('status'); dv.stored = { by: u.name, at: nowIso }; } else delete dv.stored;
    } else return fail('fields');
    bump(dv);
    audit(dw === 'dossier' ? (don ? 'Dossier complete' : 'Dossier not complete') : (don ? 'Dossier checked and stored' : 'Dossier not stored'), 'voucher nr ' + dv.no);
    return { ok: true };
  }
  if (t === 'voucher_cancel') {
    if (!finVouch(u)) return fail('role');
    var cv = finFind(db.vouchers || [], d.id), cn = finText(d.note, 200);
    if (!cv || cv.cancelled) return fail('id');
    if (!cn) return fail('fields');
    if (cv.withdraw) return fail('withdrawn');
    cv.cancelled = { by: u.name, at: nowIso, note: cn }; bump(cv);
    cv.lines.forEach(function (l) { var q = finFind(db.requests, l.id); if (q) { finVSet(db, q); touched(q, 'Payment voucher cancelled', 'nr ' + cv.no + ': ' + cn); } });
    audit('Payment voucher cancelled', 'nr ' + cv.no + ': ' + cn);
    return { ok: true };
  }
  r = finFind(db.requests, d.id);
  if (!r) return fail('id');
  if (t === 'req_cancel') {
    if (r.by !== u.id && !finHasSection(u, r.section)) return fail('role');
    /* beta 1.24 (Christopher Mulenga, 9/12): a reviewer cannot cancel a request; the decision is the Director's */
    if (u.role === 'accountant') return fail('role');
    if (r.status !== 'Waiting' && r.status !== 'Next week' && r.status !== 'To revise' && r.status !== 'Review') return fail('status');
    r.status = 'Cancelled'; touched(r, 'Cancelled', '');
    if (r.deadline) { x = finFind(db.deadlines, r.deadline); if (x && x.asked === r.id) { x.asked = ''; bump(x); } }
    return { ok: true };
  }
  /* the reviewer checks a request, gives each item its budget line (or says it is not in the budget) and sends it to the Director; or sends it back */
  if (t === 'req_review') {
    if (r.by === u.id || (!finReviews(u, r.section) && !(r.stage && finRevParts(u).indexOf(r.stage) >= 0))) return fail('role');
    /* a request already with the Director comes back to the review, before the Director decides: only the reviewer who sent it there */
    if (d.reopen) {
      if (r.stage ? finRevParts(u).indexOf(r.stage) < 0 : !finFinal(u, r.section)) return fail('role');
      if ((r.status !== 'Waiting' && r.status !== 'Next week') || !r.items || !r.revAt) return fail('status');
      r.rvDraft = { lines: r.items.map(function (it) { return it.line || ''; }), prio: r.prio || '', nature: r.nature || '', recommend: r.revRec || '', just: r.revJust || '', note: r.revNote || '', items: r.rvItems || null };
      r.status = 'Review'; r.note = ''; r.noteBy = ''; r.decidedBy = ''; r.decidedAt = ''; r.week = ''; delete r.revLater;
      touched(r, 'Taken back by the reviewer', finText(d.note, 200));
      return { ok: true };
    }
    if (r.status !== 'Review' || !r.items) return fail('status');
    if (!finCanRev(u, r)) return fail('role');
    if (d.draft) {
      var dr0 = d.draft;
      r.rvDraft = { lines: (dr0.lines || []).slice(0, r.items.length).map(function (x) { return finText(x, 20); }), prio: ['P1', 'P2', 'P3'].indexOf(dr0.prio) >= 0 ? dr0.prio : '', nature: FIN_NATURES.indexOf(dr0.nature) >= 0 ? dr0.nature : '', recommend: dr0.recommend === 'no' || dr0.recommend === 'yes' ? dr0.recommend : '', just: finText(dr0.just, 300), note: finText(dr0.note, 200), banana: finText(dr0.banana, 40), items: finRecItems(dr0.items, r.items) || null, by: u.name, at: nowIso };
      touched(r, 'Review draft', '', true);
      return { ok: true };
    }
    if (d.later) {
      if (!finIsDate(d.later) || d.later <= today) return fail('date');
      r.revLater = d.later; r.revLaterNote = finText(d.note, 200); r.revLaterBy = u.name;
      touched(r, 'Postponed by the reviewer', 'to ' + d.later + (r.revLaterNote ? ': ' + r.revLaterNote : ''));
      return { ok: true };
    }
    if (d.now) { if (!r.revLater) return fail('status'); delete r.revLater; touched(r, 'Back to the review', ''); return { ok: true }; }
    if (d.back) {
      if (!finText(d.note)) return fail('note');
      r.status = 'To revise'; r.note = finText(d.note, 200); r.noteBy = 'review'; r.decidedBy = u.name; r.decidedAt = nowIso; delete r.revLater;
      touched(r, 'Sent back by the reviewer', r.note);
      return { ok: true };
    }
    var ls = d.lines || [], rec = d.rec === '' || d.rec == null ? null : Math.round(Number(d.rec) * 100) / 100;
    var rvi = d.items ? finRecItems(d.items, r.items) : null;
    if (d.items && !rvi) return fail('rec');
    if (rvi) { rec = Math.round(rvi.reduce(function (n, x) { return n + x.amount; }, 0) * 100) / 100; if (Math.abs(rec - r.amount) < 0.005) { rvi = null; rec = null; } }
    if (rec !== null && !(rec > 0 && rec <= r.amount)) return fail('rec');
    var nat = FIN_NATURES.indexOf(d.nature) >= 0 ? d.nature : '', recm = d.recommend === 'no' ? 'no' : 'yes', just = finText(d.just, 300);
    /* a justification for: exceptional or emergency, not recommended, amount lowered, outside the budget or over a budget line */
    var extra = false; for (var lx = 0; lx < ls.length; lx++) if (ls[lx] && ls[lx].line === 'none') extra = true;
    if (!just && (nat === 'Exceptional' || nat === 'Emergency' || recm === 'no' || (rec !== null && rec < r.amount - 0.004) || extra || d.over)) return fail('just');
    if (['P1', 'P2', 'P3'].indexOf(d.prio) < 0 && !r.prio) return fail('prio');
    if (ls.length !== r.items.length) return fail('line');
    for (var li = 0; li < ls.length; li++) if (!ls[li] || !ls[li].line) return fail('line');
    /* an expense outside the budget gets its activity in the review (Mauro, 9/12) */
    for (li = 0; li < ls.length; li++) if (String(ls[li].line) === 'none' && finPart(r.section) === 'S' && !finText(ls[li].act, 40) && !r.items[li].act) return fail('act');
    for (li = 0; li < ls.length; li++) {
      r.items[li].line = String(ls[li].line); r.items[li].lineName = finText(ls[li].lineName, 120);
      if (r.items[li].line !== 'none') { delete r.items[li].act; delete r.items[li].actName; }
      else if (finText(ls[li].act, 40)) { r.items[li].act = finText(ls[li].act, 40); r.items[li].actName = finText(ls[li].actName, 120); }
    }
    var rl = {}; finItemLine({ items: r.items }, rl); r.line = rl.line; r.lineName = rl.lineName;
    if (['P1', 'P2', 'P3'].indexOf(d.prio) >= 0) r.prio = d.prio;
    if (rec !== null && rec < r.amount - 0.004) r.rec = rec; else delete r.rec;
    if (rvi && r.rec != null) r.rvItems = rvi; else delete r.rvItems;
    if (nat) r.nature = nat; r.revRec = recm; r.revJust = just; r.banana = finText(d.banana, 40); delete r.rvDraft; delete r.revLater;
    if (r.stage === 'E') {
      /* the education review is done: the request stays in the review, for the social reviewer, who starts from it */
      var n1 = finText(d.note, 200);
      r.rev1 = { by: u.name, at: nowIso, rec: r.rec != null ? r.rec : null, recommend: recm, nature: nat, just: just, note: n1 };
      r.rvDraft = { lines: r.items.map(function (it) { return it.line || ''; }), prio: r.prio || '', nature: nat, recommend: recm, just: just, note: n1, items: r.rvItems || null, by: u.name, at: nowIso, first: true };
      r.stage = 'S'; delete r.rec; delete r.rvItems; delete r.revRec; delete r.revJust; delete r.nature;
      touched(r, 'Reviewed by the education office', r.lineName + (r.rvDraft.items ? ', recommended K' + rec : '') + (recm === 'no' ? ', not recommended' : '') + (nat ? ', ' + nat : '') + (just ? '. Why: ' + just : '') + (n1 ? '. ' + n1 : ''));
      return { ok: true };
    }
    r.revBy = u.name; r.revAt = nowIso; r.revNote = finText(d.note, 200);
    r.status = 'Waiting'; r.note = ''; r.noteBy = ''; r.decidedBy = ''; r.decidedAt = '';
    touched(r, 'Reviewed', r.lineName + (r.rec != null ? ', recommended K' + r.rec : '') + (recm === 'no' ? ', not recommended' : '') + (nat ? ', ' + nat : '') + (just ? '. Why: ' + just : '') + (r.revNote ? '. ' + r.revNote : ''));
    return { ok: true };
  }
  /* the Director changes the priority of a request still to decide (Mauro, 30/11); so does the reviewer who sent it to him,
     to fit the requests to the money of the week (Clement, 1/12) */
  /* an expense outside the budget stays outside, but it is linked to the activity of the budget it serves (Stefano, 2/12) */
  if (t === 'extra_act') {
    if (u.role !== 'director' && !u.admin && !finReviews(u, r.section)) return fail('role');
    /* a request with no expenses listed and its one line outside the budget: the activity goes on the request (beta 1.21) */
    var xi = Number(d.idx) === -1 && !r.items && r.line === 'none' ? r : r.items && r.items[Number(d.idx)];
    if (!xi || xi.line !== 'none') return fail('line');
    var xa = finText(d.act, 40);
    if (xa) { xi.act = xa; xi.actName = finText(d.actName, 120); } else { delete xi.act; delete xi.actName; }
    touched(r, xa ? 'Linked to an activity' : 'Activity removed', xa ? (xi.actName || xa) + ': ' + xi.what : xi.what);
    return { ok: true };
  }
  if (t === 'undone_seen') {
    if (r.by !== u.id && !finHasSection(u, r.section)) return fail('role');
    if (!r.undone) return fail('status');
    r.undone.seen = nowIso; bump(r);
    return { ok: true };
  }
  if (t === 'req_prio') {
    var pdir = u.role === 'director';
    var prev = !pdir && r.by !== u.id && !!r.revAt && (r.status === 'Waiting' || r.status === 'Next week') && (r.stage ? finRevParts(u).indexOf(r.stage) >= 0 : finFinal(u, r.section));
    if (!pdir && !prev) return fail('role');
    if (['P1', 'P2', 'P3'].indexOf(d.prio) < 0) return fail('prio');
    if (['Review', 'Waiting', 'Next week'].indexOf(r.status) < 0) return fail('status');
    if (r.prio === d.prio) return { ok: true };
    var pold = r.prio || 'none';
    r.prio = d.prio;
    touched(r, pdir ? 'Priority changed by the Director' : 'Priority changed by the reviewer', pold + ' to ' + d.prio);
    return { ok: true };
  }
  if (t === 'decide') {
    if (u.role !== 'director') return fail('role');
    /* a request still with a reviewer: the Director can decide it himself, and the review is skipped */
    var skip = r.status === 'Review' && r.noteBy !== 'director';
    if (r.status === 'Review' && (!skip || ['Approved', 'To revise', 'Not approved'].indexOf(d.status) < 0)) return fail('status');
    if (['Approved', 'Next week', 'Not approved', 'Waiting', 'To revise', 'Review'].indexOf(d.status) < 0) return fail('fields');
    if (r.status === 'Paid' || r.status === 'Cancelled') return fail('status');
    if (r.pays && r.pays.length) return fail('status');      /* a part is already paid: the decision stays */
    if ((d.status === 'To revise' || d.status === 'Review') && !finText(d.note)) return fail('note');
    /* back to the reviewer: only a request that a reviewer saw, still to decide */
    if (d.status === 'Review' && (!r.items || !r.revAt || (r.status !== 'Waiting' && r.status !== 'Next week'))) return fail('status');
    /* beta 1.21 (Mauro, 8/12): an expense outside the budget lines is linked to an activity before the approval */
    if (d.status === 'Approved' && finPart(r.section) === 'S' && (r.items || [r]).some(function (it) { return it.line === 'none' && !it.act; })) return fail('act');
    var orig = r.asked != null ? r.asked : r.amount, appr = null;
    if (d.status === 'Approved' && d.amount != null && d.amount !== '') {
      appr = Math.round(Number(d.amount) * 100) / 100;
      if (!(appr > 0 && appr <= orig)) return fail('amount');
    }
    if (d.status === 'Approved' && r.status !== 'Approved') {
      var av1 = finAvail(db, r.section, today.slice(0, 7));
      /* the salaries of the month use the money set aside for them */
      if (av1 !== null && r.salary) { var sf = finArr((db.settings || {}).fixed).filter(function (f) { return f.kind === 'salaries' && f.acct === finAcct(r.section); }); av1 += sf.reduce(function (n, f) { return n + Math.min(finFixLeft(db, f, r.salary), appr !== null ? appr : r.amount); }, 0); }
      if (av1 !== null && (appr !== null ? appr : r.amount) > av1 + 0.005) return fail('money');
    }
    /* an approval taken back is told to who asked, with the reason, until he has seen it (Stefano, 4/12) */
    /* a tap by mistake, taken back within 15 minutes from the banner, is not told to who asked */
    var oops = !!d.mistake && r.decidedAt && (new Date(nowIso) - new Date(r.decidedAt)) <= 15 * 60000;
    /* an approved request on a payment voucher: taken off it, unless the money is already out of the bank (beta 1.22) */
    var uv = r.status === 'Approved' && d.status !== 'Approved' && r.voucherId ? finFind(db.vouchers || [], r.voucherId) : null;
    if (uv && uv.withdraw && !uv.cancelled) return fail('withdrawn');
    if (uv) { uv.lines = uv.lines.filter(function (x) { return x.id !== r.id; }); uv.total = Math.round(uv.lines.reduce(function (n, x) { return n + x.amount; }, 0) * 100) / 100; bump(uv); touched(r, 'Taken off a payment voucher', 'nr ' + uv.no); }
    if (r.voucherId && r.status === 'Approved' && d.status !== 'Approved') { delete r.voucher; delete r.voucherId; delete r.voucherDraft; }
    if (d.status === 'Waiting' && r.status === 'Approved' && !oops) r.undone = { by: u.name, at: nowIso, note: finText(d.note, 200), amount: r.amount, seen: '' };
    finRestore(r);
    if (appr !== null) finLower(r, appr);
    var undoSkip = d.status === 'Waiting' && !!r.skipRev, nst = undoSkip ? 'Review' : d.status;      /* Undo of a decision without the review: back to the reviewer */
    if (skip) { r.skipRev = { stage: r.stage || '', at: nowIso }; delete r.stage; delete r.revLater; delete r.revLaterNote; }
    if (undoSkip) { if (r.skipRev.stage) r.stage = r.skipRev.stage; delete r.skipRev; }
    r.status = nst; r.note = finText(d.note, 200); r.noteBy = nst === 'Review' && !undoSkip ? 'director' : '';
    if (nst !== 'Approved') r.payOn = '';
    r.decidedBy = d.status === 'Waiting' ? '' : u.name; r.decidedAt = d.status === 'Waiting' ? '' : nowIso;
    r.week = nst === 'Approved' ? finWeekKey(today) : '';
    touched(r, d.status === 'Waiting' ? 'Decision undone' : nst === 'Review' ? 'Sent back to the reviewer' : skip ? nst + ' without the review' : nst, (r.asked != null ? 'K' + r.amount + ' of K' + r.asked + (r.note ? '. ' : '') : '') + r.note);
    return { ok: true };
  }
  /* the section changes a request the Director sent back, and it goes to the Director again */
  if (t === 'req_edit') {
    if (r.by !== u.id && !finCanAskFor(u, r.section)) return fail('role');
    if (r.status !== 'To revise') return fail('status');
    var what2 = finText(d.what, 160), amount2 = Number(d.amount), bundle2 = null, ppl2 = 0, toRev2 = false;
    if (r.month) { bundle2 = finItems(d.items); if (!bundle2) return fail('amount'); amount2 = bundle2.sum; d.line = 'monthly'; d.lineName = bundle2.items.length + (bundle2.items.length === 1 ? ' budget line' : ' budget lines'); }
    else if (d.items) { bundle2 = finItems(d.items, true, finReviewOn(s)); if (!bundle2) return fail('items'); amount2 = bundle2.sum; toRev2 = finOpenLines(bundle2.items); if (toRev2) { d.line = ''; d.lineName = ''; } else finItemLine(bundle2, d); ppl2 = finPeople(d.people); if (ppl2 < 0) return fail('food'); }
    var food2 = bundle2 ? null : finFood(d.food);
    if (food2 === false) return fail('food');
    if (food2) amount2 = Math.round(food2.qty * food2.price * 100) / 100;
    if (!what2) return fail('what');
    if (!(amount2 > 0) || amount2 > 100000000) return fail('amount');
    if (!d.line && !toRev2) return fail('line');
    if (['P1', 'P2', 'P3'].indexOf(d.prio) < 0 && !(toRev2 && !d.prio)) return fail('prio');
    if (!finIsDate(d.needed)) return fail('date');
    var notice2 = finWorkDays(r.created, d.needed), em2 = notice2 < s.noticeDays;
    var reason2 = finText(d.reason, 60) || r.reason, why2 = finText(d.why, 200) || r.why;
    if (em2 && (!reason2 || !why2)) return fail('reason');
    if (!r.versions) r.versions = [];
    r.versions.push({ at: r.revisedAt || r.created, what: r.what, amount: r.amount, items: r.items ? JSON.parse(JSON.stringify(r.items)) : null, purpose: r.purpose || '', needed: r.needed, quoteFile: r.quoteFile || '' }); if (r.versions.length > 10) r.versions.splice(0, r.versions.length - 10);
    r.items = bundle2 ? bundle2.items : null; r.people = ppl2;
    r.food = food2 || null; r.parts = bundle2 ? null : finParts(d.parts, Math.round(amount2 * 100) / 100);
    r.what = what2; r.amount = Math.round(amount2 * 100) / 100; r.line = String(d.line || ''); r.lineName = finText(d.lineName, 120); r.prio = d.prio || ''; r.needed = d.needed;
    r.pay = d.pay === 'cash' ? 'cash' : 'bank'; r.notice = notice2; r.emergency = em2; r.reason = em2 ? reason2 : ''; r.why = em2 ? why2 : '';
    if (d.purpose != null) r.purpose = finText(d.purpose, 300);
    if (d.ends != null) r.ends = finIsDate(d.ends) ? d.ends : '';       /* the ending date of the paper form (Mauro, 2/12) */
    if (d.planned != null) r.planned = finPlanned(d.planned);
    var q2 = saveFile(d.photo, 'quotation-' + r.id + '-' + ((r.revised || 0) + 1)); if (q2) r.quoteFile = q2;
    r.status = toRev2 ? 'Review' : 'Waiting'; r.revised = (r.revised || 0) + 1; r.revisedAt = nowIso; r.askedNote = r.note; r.askedBy = r.noteBy === 'review' ? r.decidedBy : ''; r.decidedBy = ''; r.decidedAt = ''; r.week = '';
    if (toRev2) { r.revBy = ''; r.revAt = ''; r.revNote = ''; delete r.rec; delete r.rvItems; delete r.revRec; delete r.revJust; delete r.rev1; delete r.rvDraft; var st2 = finRoute(db.users, u, r.section); if (st2) r.stage = st2; else delete r.stage; }
    touched(r, 'Sent again after revision', what2 + ' K' + r.amount);
    return { ok: true };
  }
  /* the Accountant says on which day an approved request will be paid */
  if (t === 'pay_date') {
    if (u.role !== 'accountant') return fail('role');
    if (r.status !== 'Approved') return fail('status');
    if (d.date && !finIsDate(d.date)) return fail('date');
    r.payOn = d.date ? String(d.date) : '';
    touched(r, 'Pay date', r.payOn || 'removed');
    return { ok: true };
  }
  /* a request is paid in one go or in parts, according to the need */
  if (t === 'pay') {
    /* beta 1.26 (Elisabeth, 14/12): the bank transfers are Gloria's, the cash the reviewers' */
    var pkind = d.pay === 'cash' || d.pay === 'bank' ? d.pay : r.pay;
    if (pkind === 'bank' && finAnyTick(db, 'transfers') ? !finTransfers(db, u) : (u.role !== 'accountant' || !finPays(u))) return fail('role');
    if (r.status !== 'Approved') return fail('status');
    var rest = Math.round((r.amount - finPaid(r)) * 100) / 100, close = !!d.close;
    /* given out with a voucher: no more than its part */
    var pv = d.v ? finFind(db.vouchers || [], d.v) : null;
    if (d.v && (!pv || pv.cancelled || !(pv.lines || []).some(function (l) { return l.id === r.id; }))) return fail('id');
    /* beta 1.32 (Elisabeth, 16/12): on a voucher, cash is given out once the voucher is final and its money is out of the bank */
    if (pv && pkind === 'cash' && (pv.status === 'draft' || !pv.withdraw)) return fail('status');
    var pvLeft = pv ? Math.round(((pv.lines.filter(function (l) { return l.id === r.id; })[0] || {}).amount - finGivenOn(db, r, pv)) * 100) / 100 : rest;
    var pa = d.amount == null || d.amount === '' ? (close ? 0 : Math.min(rest, pvLeft)) : Math.round(Number(d.amount) * 100) / 100;
    if (!(pa >= 0) || (!(pa > 0) && !close)) return fail('amount');
    if (pa > rest + 0.005 || pa > pvLeft + 0.005) return fail('over');
    if (!r.pays) r.pays = [];
    /* the reviewer marks who received the money (Mauro, 9/12) */
    var pto = finText(d.to, 60), pph = pa > 0 ? saveFile(d.photo, 'transfer-' + r.id + '-' + (r.pays.length + 1)) : '';
    if (pa > 0) { var prec = { at: nowIso, date: finIsDate(d.date) && d.date <= finAddDays(today, 1) ? d.date : today, amount: pa, by: u.name, pay: pkind, to: pto }; if (pv) prec.v = pv.id; if (pph) prec.photo = pph; r.pays.push(prec); }
    var all = finPaid(r) >= r.amount - 0.005;
    if (all || close) { r.status = 'Paid'; r.paidBy = u.name; r.paidAt = nowIso; r.closed = !all; if (!r.week) r.week = finWeekKey(today); }
    touched(r, all ? 'Paid' : close ? 'Closed, not all paid' : 'Part paid', 'K' + pa + ' of K' + r.amount + ' ' + r.pay + (pto ? ', given to ' + pto : ''));
    return { ok: true };
  }
  /* takes back the last payment, or opens again a request that was closed */
  if (t === 'unpay') {
    if ((u.role !== 'accountant' || !finPays(u)) && !finTransfers(db, u)) return fail('role');
    if (r.voucher) return fail('voucher');
    var np = r.pays ? r.pays.length : 0;
    if (r.status !== 'Paid' && !(r.status === 'Approved' && np)) return fail('status');
    if (!r.pays) r.pays = []; else if (!r.closed && np) r.pays.pop();
    r.status = 'Approved'; r.closed = false; r.paidBy = ''; r.paidAt = ''; r.receipt = false; r.receiptBy = ''; r.receiptAt = ''; r.stmt = false; r.stmtBy = ''; r.stmtAt = ''; delete r.receiptTick; r.spent = null;
    touched(r, 'Payment undone', '');
    return { ok: true };
  }
  /* after the payment the head of the section writes what was spent and can add a quotation or a supporting document.
     Not the receipt: since beta 1.16 the receipt is a tick of the Accountant (Mauro, 2/12) */
  if (t === 'receipt') {
    if (u.role !== 'accountant' && r.by !== u.id && !finHasSection(u, r.section)) return fail('role');
    if (r.status !== 'Paid') return fail('status');
    /* how much of the money was really spent: what is not spent comes back */
    var sp = d.spent === '' || d.spent == null ? null : Number(d.spent);
    if (sp !== null && (!(sp >= 0) || sp > 100000000)) return fail('amount');
    if (sp !== null) r.spent = Math.round(sp * 100) / 100;
    x = saveFile(d.photo, 'document-' + r.id); if (x) r.docFile = x;
    r.docBy = u.name; r.docAt = nowIso;
    touched(r, x ? 'Supporting document added' : 'Amount spent', r.spent != null ? 'spent K' + r.spent : '');
    return { ok: true };
  }
  /* the Accountant ticks what is there to file with the printed request: the bank statement, the receipt */
  if (t === 'filed') {
    if (d.what !== 'stmt' && d.what !== 'receipt') return fail('fields');
    if (d.what === 'receipt' ? !finRcpt(u) : u.role !== 'accountant') return fail('role');
    if (r.status !== 'Paid') return fail('status');
    var fk = d.what, on = !!d.on;
    r[fk] = on; r[fk + 'By'] = on ? u.name : ''; r[fk + 'At'] = on ? nowIso : '';
    /* a receipt marked before beta 1.16 was the step of the head of the section; receiptTick tells the tick of the Accountant from it */
    if (fk === 'receipt') { if (on) r.receiptTick = true; else delete r.receiptTick; }
    if (fk === 'receipt') finVParts(db, r.id).forEach(function (x) { x.v.lines.forEach(function (l) { if (l.id === r.id) l.receipt = on; }); bump(x.v); });
    touched(r, (fk === 'stmt' ? 'Bank statement' : 'Receipt') + (on ? ' available' : ' not available'), '');
    return { ok: true };
  }
  /* the photo of the receipt, a scan or the digital order of the supplier, sent by who asked; Elisabeth checks it and ticks the receipt (Christopher, 15/12) */
  if (t === 'rcpt_photo') {
    if (u.role !== 'accountant' && r.by !== u.id && r.behalfId !== u.id && !finHasSection(u, r.section)) return fail('role');
    if (!(finPaid(r) > 0) || r.receipt) return fail('status');
    x = saveFile(d.photo, 'receipt-' + r.id); if (!x) return fail('photo');
    r.rcptFile = x; r.rcptBy = u.name; r.rcptAt = nowIso; touched(r, 'Receipt sent', d.note ? finText(d.note, 120) : '');
    return { ok: true };
  }
  if (t === 'quote_add') {
    if (u.role !== 'accountant' && r.by !== u.id && !finHasSection(u, r.section)) return fail('role');
    x = saveFile(d.photo, 'quotation-' + r.id); if (!x) return fail('photo');
    r.quoteFile = x; touched(r, 'Quotation added', '');
    return { ok: true };
  }
  return fail('action');
}

/* ---- one call from a phone ---- */
function finHandle(req, store) {
  if (!req || !store.key() || req.key !== store.key()) return { ok: false, error: 'key' };
  /* beta 1.33: the database was copied to the script of the project's Google account; every phone learns the new address here and goes on there by itself */
  var mv = store.moved ? store.moved() : ''; if (mv) return { ok: false, error: 'moved', url: mv };
  var db = store.load() || finNewDb(), now = store.now(), a = req.action, i;
  function pub() { var out = []; for (var k = 0; k < db.users.length; k++) out.push(finPublicUser(db.users[k])); return out; }

  if (a === 'hello') return { ok: true, empty: db.users.length === 0, users: pub(), settings: finPubSettings(db.settings, false), rev: db.rev, now: now };
  if (a === 'first_admin') {
    if (db.users.length) return { ok: false, error: 'not_empty' };
    var nm = finText(req.name, 60);
    if (!req.id || !nm || !req.salt || !req.cred || FIN_ROLES.indexOf(req.role) < 0) return { ok: false, error: 'fields' };
    db.rev++;
    db.users.push({ id: String(req.id), name: nm, role: req.role, sections: [], admin: true, active: true, salt: String(req.salt), cred: String(req.cred), fails: 0, lockUntil: '', rev: db.rev });
    store.save(db, { requests: [], audit: [{ time: now, user: nm, action: 'First administrator', no: '', detail: '' }] });
    return { ok: true, users: pub() };
  }

  if (!db.comments) db.comments = [];
  if (!db.vouchers) db.vouchers = [];
  /* a comment from the demo: the link is enough, the person writes a name */
  if (a === 'comment') {
    var who = finText(req.name, 60);
    if (!req.id || !who || !finText(req.text)) return { ok: false, error: 'fields' };
    if (finFind(db.comments, req.id)) return { ok: true, again: true };
    if (db.comments.length >= 3000) return { ok: false, error: 'full' };
    var cm = finCommentRec(req, now, '', who, !req.signin);      /* from the demo, or from the first screen before signing in */
    db.rev++; cm.rev = db.rev; db.comments.push(cm);
    store.save(db, { requests: [], comments: [cm], audit: [{ time: now, user: who + (req.signin ? ' (not signed in)' : ' (demo)'), action: 'Comment on the app', no: '', detail: cm.page + ': ' + cm.text.slice(0, 80) }] });
    return { ok: true };
  }

  /* after the stream the person writes the PIN: the app asks which of the people of that stream have it */
  if (a === 'who') {
    var wh = db.who || (db.who = { fails: 0, lock: '' }), cands = req.cands || [], hits = [];
    if (wh.lock && now < wh.lock) return { ok: false, error: 'locked', until: wh.lock };
    if (!cands.length || cands.length > 80) return { ok: false, error: 'fields' };
    for (i = 0; i < cands.length; i++) { var cu = cands[i] ? finFind(db.users, cands[i].id) : null; if (cu && cu.active !== false && cands[i].cred && cu.cred === cands[i].cred && !(cu.lockUntil && now < cu.lockUntil)) hits.push(cu.id); }
    if (!hits.length) {
      wh.fails = (wh.fails || 0) + 1;
      if (wh.fails >= 5) { wh.fails = 0; wh.lock = new Date(Date.parse(now) + 60000).toISOString(); }
      store.save(db, { requests: [], audit: [] });
      return { ok: false, error: 'pin' };
    }
    if (wh.fails || wh.lock) { wh.fails = 0; wh.lock = ''; store.save(db, { requests: [], audit: [] }); }
    return { ok: true, ids: hits };
  }

  var u = finFind(db.users, req.user);
  if (!u || u.active === false) return { ok: false, error: 'user' };
  if (u.lockUntil && now < u.lockUntil) return { ok: false, error: 'locked', until: u.lockUntil };
  if (!req.cred || u.cred !== req.cred) {
    u.fails = (u.fails || 0) + 1;
    if (u.fails >= 5) { u.fails = 0; u.lockUntil = new Date(Date.parse(now) + 60000).toISOString(); }
    store.save(db, { requests: [], audit: [] });
    return { ok: false, error: 'pin' };
  }
  var dirty = false;
  if (u.fails || u.lockUntil) { u.fails = 0; u.lockUntil = ''; dirty = true; }

  if (a === 'login') { if (dirty) store.save(db, { requests: [], audit: [] }); return { ok: true, me: finPublicUser(u), now: now }; }
  if (a === 'file_get') {
    var owner = null;
    for (i = 0; i < db.requests.length; i++) if (db.requests[i].quoteFile === req.id || db.requests[i].receiptFile === req.id || db.requests[i].docFile === req.id || db.requests[i].rcptFile === req.id) owner = db.requests[i];
    if (!owner || !finSeesRequest(u, owner)) return { ok: false, error: 'id' };
    var f = store.getFile(req.id);
    return f ? { ok: true, mime: f.mime, b64: f.b64 } : { ok: false, error: 'id' };
  }
  if (a !== 'sync') return { ok: false, error: 'action' };

  var results = [], info = { requests: [], audit: [], comments: [] }, ops = req.ops || [];
  /* once: the day of the decisions moves from Thursday, the first default, to Monday, as asked on 16 November 2026 */
  if (!db.settings.dayV2) {
    var wasThu = db.settings.approvalDay === 4;
    if (wasThu) db.settings.approvalDay = 1;
    db.settings.dayV2 = true; db.rev++; db.settings.rev = db.rev; dirty = true;
    if (wasThu) info.audit.push({ time: now, user: 'CYP FIN', action: 'Rules changed', no: '', detail: 'Day of the decisions: Monday' });
  }
  var ans = finAnswer(db, now);
  for (i = 0; i < ans.length; i++) {
    db.rev++; ans[i].rev = db.rev; info.comments.push(ans[i]); dirty = true;
    info.audit.push({ time: now, user: 'CYP FIN', action: 'Comment closed', no: '', detail: ans[i].ans + ': ' + ans[i].text.slice(0, 80) });
  }
  for (i = 0; i < ops.length; i++) {
    var op = ops[i];
    if (!op || !op.id) { results.push({ id: '', ok: false, error: 'op' }); continue; }
    if (db.opIds.indexOf(op.id) >= 0) { results.push({ id: op.id, ok: true, again: true }); continue; }
    var res;
    try { res = finApply(db, u, op, now, store, info); } catch (err) { res = { ok: false, error: 'server', detail: String(err) }; }
    res.id = op.id; results.push(res);
    db.opIds.push(op.id); if (db.opIds.length > 3000) db.opIds.splice(0, db.opIds.length - 3000);
    dirty = true;
    if (u.active === false) break;
  }
  if (dirty) store.save(db, info);

  var since = Number(req.since) || 0, full = since === 0 || (u.rev || 0) > since || (db.settings.wipeRev || 0) > since, out = { ok: true, results: results, rev: db.rev, full: full, now: now, me: finPublicUser(u) };
  if (full) since = 0;
  out.users = []; out.requests = []; out.deadlines = []; out.comments = []; out.vouchers = [];
  for (i = 0; i < db.users.length; i++) if ((db.users[i].rev || 0) > since) out.users.push(finPublicUser(db.users[i]));
  for (i = 0; i < db.requests.length; i++) if (db.requests[i].rev > since && finSeesRequest(u, db.requests[i])) out.requests.push(finForUser(u, db.requests[i]));
  for (i = 0; i < db.deadlines.length; i++) if (db.deadlines[i].rev > since && (finSeesAll(u) || finHasSection(u, db.deadlines[i].section))) out.deadlines.push(db.deadlines[i]);
  if (finSeesAll(u)) for (i = 0; i < db.vouchers.length; i++) if ((db.vouchers[i].rev || 0) > since) out.vouchers.push(db.vouchers[i]);
  /* the administrator reads all the comments; the others get back their own */
  for (i = 0; i < db.comments.length; i++) if (db.comments[i].rev > since && (u.admin || db.comments[i].by === u.id)) out.comments.push(db.comments[i]);
  if ((db.settings.rev || 0) > since || full) out.settings = finPubSettings(db.settings, finSeesAll(u) || finRevParts(u).indexOf('S') >= 0 || finRevParts(u).indexOf('E') >= 0);
  return out;
}


/* ===== Google side: a Google Sheet shows the requests and the log; Drive holds the database file and the photos =====
   How to install: open the Google Sheet "CYP FIN database" > Extensions > Apps Script > paste this whole file > Save.
   Run "setup" once. Then Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone.
   Write the web app URL in WEB_APP_URL (near the end of this file) and run "link": the link for the staff appears in the sheet "link". */
var SHEET_ID = ''; /* leave empty when the script is opened from inside the Sheet */
var DB_FILE = 'cyp-fin-database.json';
var REQ_HEAD = ['No', 'Sent', 'Section', 'What', 'Amount (K)', 'Budget line', 'Line name', 'Priority', 'Needed', 'Notice (working days)', 'Emergency', 'Reason', 'Pay by', 'Status', 'Asked by', 'Decided by', 'Decided at', 'Note', 'Paid by', 'Paid at', 'Receipt', 'Quotation photo', 'Receipt photo', 'Id', 'Will be paid on', 'Sent again', 'People', 'Quantity', 'Price per unit (K)', 'Left in the store', 'Spent (K)', 'Paid so far (K)', 'Why needed', 'Planned', 'Asked (K)', 'Recommended (K)', 'Bank statement', 'Supporting document', 'Payment voucher', 'Given to'];
var LOG_HEAD = ['Time', 'Who', 'Action', 'Request', 'Detail'];
var COM_HEAD = ['Time', 'Who', 'From the demo', 'Screen', 'Word or place', 'Comment', 'Version', 'Phone', 'Done', 'Done by', 'Id'];
var BOOK_ = null;
function props_() { return PropertiesService.getScriptProperties(); }
function book_() { if (!BOOK_) BOOK_ = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); return BOOK_; }
function sheet_(name, head) {
  var sh = book_().getSheetByName(name);
  if (!sh) { sh = book_().insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function folder_() { var it = DriveApp.getFileById(book_().getId()).getParents(); return it.hasNext() ? it.next() : DriveApp.getRootFolder(); }
function photos_() {
  var P = props_(), id = P.getProperty('photosId');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = folder_().createFolder('CYP FIN photos'); P.setProperty('photosId', f.getId()); return f;
}
function fileLink_(id) { return id && id !== 'pending' ? 'https://drive.google.com/file/d/' + id + '/view' : ''; }
function when_(iso) { return iso ? Utilities.formatDate(new Date(iso), 'Africa/Lusaka', 'yyyy-MM-dd HH:mm') : ''; }
function mirror_(list) {
  if (!list.length) return;
  var sh = sheet_('requests', REQ_HEAD), idCol = REQ_HEAD.indexOf('Id') + 1;
  /* a sheet made by an older version has fewer titles: the old ones keep their place, the new ones go at the end */
  if (sh.getLastColumn() < REQ_HEAD.length) sh.getRange(1, 1, 1, REQ_HEAD.length).setValues([REQ_HEAD]).setFontWeight('bold');
  for (var i = 0; i < list.length; i++) {
    var r = list[i], row = 0, last = sh.getLastRow();
    if (last > 1) { var hit = sh.getRange(2, idCol, last - 1, 1).createTextFinder(r.id).matchEntireCell(true).findNext(); if (hit) row = hit.getRow(); }
    if (!row) row = last + 1;
    sh.getRange(row, 1, 1, REQ_HEAD.length).setValues([[r.no, r.created, r.section, r.what, r.amount, r.line, r.lineName, r.prio, r.needed, r.notice, r.emergency ? 'EMERGENCY' : '', r.emergency ? r.reason + ': ' + r.why : '', r.pay === 'cash' ? 'Cash' : 'Bank or mobile money', r.status, r.byName, r.decidedBy, when_(r.decidedAt), r.note, r.paidBy, when_(r.paidAt), r.receipt ? 'Yes' : (r.status === 'Paid' ? 'MISSING' : ''), fileLink_(r.quoteFile), fileLink_(r.receiptFile), r.id, r.payOn || '', r.revised ? r.revised + (r.revised === 1 ? ' time' : ' times') : '', r.food ? r.food.people : '', r.food ? r.food.qty + ' ' + r.food.unit : '', r.food ? r.food.price : '', r.food ? r.food.stock + ' ' + r.food.unit : '', r.spent != null ? r.spent : '', finPaid(r), r.purpose || '', r.planned === 'yes' ? 'Yes' : r.planned === 'no' ? 'No' : r.planned === 'unsure' ? 'Unsure' : '', r.asked != null ? r.asked : r.amount, r.rec != null ? r.rec : '', r.stmt ? 'Yes' : (r.status === 'Paid' ? 'MISSING' : ''), fileLink_(r.docFile), r.voucher ? r.voucher + (r.voucherDraft ? ' (draft)' : '') : '', (r.pays || []).map(function (p) { return p.to || ''; }).filter(function (x) { return x; }).join(', ')]]);
  }
}
function comments_(list) {
  if (!list.length) return;
  var sh = sheet_('comments', COM_HEAD), idCol = COM_HEAD.length;
  for (var i = 0; i < list.length; i++) {
    var c = list[i], row = 0, last = sh.getLastRow();
    if (last > 1) { var hit = sh.getRange(2, idCol, last - 1, 1).createTextFinder(c.id).matchEntireCell(true).findNext(); if (hit) row = hit.getRow(); }
    if (!row) row = last + 1;
    /* a text that starts with = + - @ would be read as a formula: keep it as text */
    var safe = function (t) { t = String(t || ''); return /^[=+\-@]/.test(t) ? "'" + t : t; };
    sh.getRange(row, 1, 1, COM_HEAD.length).setValues([[when_(c.time), safe(c.byName), c.demo ? 'Demo' : '', safe(c.page), safe(c.target), safe(c.text), safe(c.version), c.phone ? 'Phone' : 'Computer', c.done ? 'Done' : '', safe(c.doneBy), c.id]]);
  }
}
function audit_(list) {
  if (!list.length) return;
  var sh = sheet_('log', LOG_HEAD), rows = [];
  for (var i = 0; i < list.length; i++) rows.push([when_(list[i].time), list[i].user, list[i].action, list[i].no, list[i].detail]);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, LOG_HEAD.length).setValues(rows);
}
/* Speed (Clement, 1/12): a change waited 5 to 7 seconds, a look 2. Now looking takes no lock, so it never makes a change wait,
   and the sheets are written after the reply: the change keeps in the database what the sheets still need (sheetTodo),
   and the phone that made the change asks for the sheets a few seconds later (action "sheet"). */
var NEED_LOCK_ = 'need-lock', T_ = {}, LOADED_ = null;
function todoAdd_(db, info, now) {
  var t = db.sheetTodo || { at: now, req: [], audit: [], com: [] }, i;
  for (i = 0; i < (info.requests || []).length; i++) if (t.req.indexOf(info.requests[i].id) < 0) t.req.push(info.requests[i].id);
  for (i = 0; i < (info.audit || []).length; i++) t.audit.push(info.audit[i]);
  for (i = 0; i < (info.comments || []).length; i++) if (t.com.indexOf(info.comments[i].id) < 0) t.com.push(info.comments[i].id);
  if (t.req.length || t.audit.length || t.com.length) db.sheetTodo = t;
}
/* the sheets of the changes saved before: the requests as they are now, the log, the comments */
function flush_(store) {
  var db = store.load(); if (!db || !db.sheetTodo) return 0;
  var t = db.sheetTodo, reqs = [], coms = [], i, x;
  for (i = 0; i < t.req.length; i++) { x = finFind(db.requests, t.req[i]); if (x) reqs.push(x); }
  for (i = 0; i < t.com.length; i++) { x = finFind(db.comments || [], t.com[i]); if (x) coms.push(x); }
  mirror_(reqs); audit_(t.audit); comments_(coms);
  delete db.sheetTodo; store.save(db, null);
  return reqs.length + t.audit.length + coms.length;
}
function store_(look) {
  var P = props_();
  return {
    key: function () { return P.getProperty('key') || ''; },
    moved: function () { return P.getProperty('movedTo') || ''; },
    now: function () { return new Date().toISOString(); },
    load: function () { var t = Date.now(), id = P.getProperty('dbId'), db = id ? JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8')) : null; T_.load = Date.now() - t; LOADED_ = db; return db; },
    save: function (db, info) {
      if (look) throw NEED_LOCK_;      /* a look that has to save something: done again with the lock */
      var t = Date.now(), dir = null, f = function () { return dir || (dir = folder_()); };
      if (info && !info.wipe) { todoAdd_(db, info, new Date().toISOString()); if (db.sheetTodo) T_.todo = true; }
      var text = JSON.stringify(db), id = P.getProperty('dbId');
      if (id) DriveApp.getFileById(id).setContent(text); else P.setProperty('dbId', f().createFile(DB_FILE, text, 'application/json').getId());
      var day = new Date().toISOString().slice(0, 10);
      if (P.getProperty('backupDay') !== day) { f().createFile('cyp-fin-backup-' + day + '.json', text, 'application/json'); P.setProperty('backupDay', day); }
      if (info && info.wipe) {
        /* the administrator deleted all the requests: a copy stays on Drive and the sheet is emptied */
        f().createFile('cyp-fin-requests-deleted-' + Utilities.formatDate(new Date(), 'Africa/Lusaka', 'yyyy-MM-dd-HHmm') + '.json', JSON.stringify(info.wipe), 'application/json');
        var rs = sheet_('requests', REQ_HEAD); if (rs.getLastRow() > 1) rs.getRange(2, 1, rs.getLastRow() - 1, rs.getMaxColumns()).clearContent();
        mirror_(info.requests || []); audit_(info.audit || []); comments_(info.comments || []);
      }
      T_.save = Date.now() - t; T_.kb = Math.round(text.length / 1024);
    },
    saveFile: function (name, mime, b64) { return photos_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, name + (mime === 'application/pdf' ? '.pdf' : '.jpg'))).getId(); },
    getFile: function (id) { var b = DriveApp.getFileById(id).getBlob(); return { mime: b.getContentType(), b64: Utilities.base64Encode(b.getBytes()) }; }
  };
}
function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doPost(e) {
  var lock = null, t0 = Date.now(), a = '', n = 0, res = null;
  T_ = {}; LOADED_ = null;
  try {
    var req = JSON.parse(e.postData.contents); a = String(req.action || ''); n = (req.ops || []).length;
    /* beta 1.33: a new script still waiting for the copy of the database answers busy; the phone keeps what it has to send */
    if (props_().getProperty('busy')) return reply_({ ok: false, error: 'busy' });
    /* the sheets of the changes saved before: asked by the phone that made them, a few seconds after the reply */
    if (a === 'sheet') {
      if (!req.key || req.key !== props_().getProperty('key')) return reply_({ ok: false, error: 'key' });
      if (props_().getProperty('movedTo')) return reply_({ ok: false, error: 'moved', url: props_().getProperty('movedTo') });
      lock = LockService.getScriptLock(); lock.waitLock(25000);
      return reply_({ ok: true, rows: flush_(store_()) });
    }
    /* to look needs no lock; one phone at a time only for a change, so two changes never overwrite each other */
    if (a === 'hello' || a === 'file_get' || a === 'login' || a === 'who' || (a === 'sync' && !n)) {
      try { res = finHandle(req, store_(true)); } catch (x) { if (x !== NEED_LOCK_) throw x; res = null; }
    }
    if (!res) { lock = LockService.getScriptLock(); lock.waitLock(25000); res = finHandle(req, store_()); }
    /* sheets still to write: at once for who made the change; for the others only if nobody asked for them in a minute */
    var td = LOADED_ && LOADED_.sheetTodo;
    if (res && res.ok && (T_.todo || (td && Date.now() - Date.parse(td.at) > 60000))) res.todo = true;
    return reply_(res);
  } catch (err) { return reply_({ ok: false, error: 'server', detail: String(err) }); }
  finally {
    if (lock) { try { lock.releaseLock(); } catch (x) {} }
    try { console.log(JSON.stringify({ action: a, ops: n, lock: !!lock, load: T_.load, save: T_.save, kb: T_.kb, ms: Date.now() - t0 })); } catch (x) {}
  }
}
function doGet(e) { return ContentService.createTextOutput('CYP FIN shared database'); }
/* Night backup. A trigger of this script runs it every night (Triggers > backupNight > Time-driven > Day timer).
   It copies the database into the folder "CYP FIN night backups", next to the spreadsheet: one file for each night, none is deleted.
   The photos are not copied: they are files of their own in "CYP FIN photos". */
function backupNight() {
  var P = props_(), id = P.getProperty('dbId');
  if (!id) return 'No database yet.';
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var dir = null, did = P.getProperty('nightId');
    if (did) { try { dir = DriveApp.getFolderById(did); if (dir.isTrashed()) dir = null; } catch (e) { dir = null; } }
    if (!dir) { dir = folder_().createFolder('CYP FIN night backups'); P.setProperty('nightId', dir.getId()); }
    var name = 'cyp-fin-night-' + Utilities.formatDate(new Date(), 'Africa/Lusaka', 'yyyy-MM-dd') + '.json';
    if (dir.getFilesByName(name).hasNext()) return 'Already there: ' + name;
    try { flush_(store_()); } catch (fe) {}             /* the sheets still to write, if a phone did not ask for them */
    var text = DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8');
    JSON.parse(text);                                   /* a copy that cannot be read is not a backup: stop with an error */
    dir.createFile(name, text, 'application/json');
    audit_([{ time: new Date().toISOString(), user: 'CYP FIN', action: 'Night backup', no: '', detail: name + ', ' + Math.round(text.length / 1024) + ' KB' }]);
    return 'Saved: ' + name;
  } finally { try { lock.releaseLock(); } catch (x) {} }
}
/* Run once from the editor: prepares the sheets, the photo folder and the key. */
function setup() {
  sheet_('requests', REQ_HEAD); sheet_('log', LOG_HEAD); sheet_('comments', COM_HEAD); photos_();
  if (!props_().getProperty('key')) props_().setProperty('key', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  Logger.log('Ready. Now: Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone. Then write the web app URL in WEB_APP_URL and run the function "link".');
}
/* Run after the deployment: writes the link for the staff in the sheet "link".
   First write here the web app URL (Deploy > Manage deployments, it ends with /exec) and the address of the app. */
var WEB_APP_URL = '';
var APP_URL = 'https://cicetekeloyouthproject.github.io/cyp-fin/';
function link() {
  if (!WEB_APP_URL) { Logger.log('Write the web app URL (it ends with /exec) in WEB_APP_URL, then run "link" again.'); return; }
  var code = Utilities.base64EncodeWebSafe(WEB_APP_URL + '|' + props_().getProperty('key')).replace(/=+$/, '');
  var sh = sheet_('link', ['CYP FIN: link for the staff. Keep it inside the team. Each person still needs a personal PIN.']);
  sh.getRange(2, 1).setValue(APP_URL + '?db=' + code);
  sh.setColumnWidth(1, 900);
  Logger.log('Done. The link for the staff is in the sheet "link", cell A2.');
}

/* ---------- Moving the database to the project's Google account (beta 1.33) ----------
   In the NEW script (account of the project):
   1. Share the old folder "CYP FIN" (database file and folder "CYP FIN photos") with the new account, as viewer. Copy the old
      spreadsheet into the new account (File > Make a copy) and write its ID in SHEET_ID at the top. Write below the IDs of the old
      cyp-fin-database.json and of the old folder "CYP FIN photos".
   2. Run copyPhotos, again until the log says all the photos are copied (Google stops a run after 6 minutes). Until copyDatabase has run,
      this script answers every phone "busy": a phone keeps what it has to send and tries again.
   3. Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone. Write the /exec in WEB_APP_URL.
   4. In the OLD script write that /exec in moveTo and run it: from now on the old database does not change any more.
   5. Here run copyDatabase: the last photos, then the database with the new IDs written in it, the key read from the sheet "link"
      of the copied spreadsheet (nobody writes the key by hand), the links in the sheet "requests". Then counts here and in the old script:
      the numbers must be the same. Then "link" and "nightOn".
   moveBack, in the old script, sends the phones back there. */
var OLD_DB_ID = 'PASTE-THE-ID-OF-THE-OLD-cyp-fin-database.json';
var OLD_PHOTOS_ID = 'PASTE-THE-ID-OF-THE-OLD-FOLDER-CYP-FIN-photos';
var MOVE_MAP = 'cyp-fin-move-map.json';
function keyFromLink_() {
  var sh = book_().getSheetByName('link'), v = sh ? String(sh.getRange(2, 1).getValue() || '') : '', m = v.match(/[?&]db=([A-Za-z0-9_\-]+)/);
  if (!m) return '';
  var raw = m[1].replace(/-/g, '+').replace(/_/g, '/'); while (raw.length % 4) raw += '=';
  var s = Utilities.newBlob(Utilities.base64Decode(raw)).getDataAsString(), i = s.lastIndexOf('|');
  return i > 0 ? s.slice(i + 1) : '';
}
function swapIds_(x, map, seen) {
  if (typeof x === 'string') { if (map[x]) { seen[x] = 1; return map[x]; } return x; }
  if (Array.isArray(x)) { for (var i = 0; i < x.length; i++) x[i] = swapIds_(x[i], map, seen); return x; }
  if (x && typeof x === 'object') { for (var k in x) if (Object.prototype.hasOwnProperty.call(x, k)) x[k] = swapIds_(x[k], map, seen); }
  return x;
}
function moveReady_() {
  if (!SHEET_ID) throw new Error('Write the ID of the copied spreadsheet in SHEET_ID first.');
  if (/^PASTE/.test(OLD_DB_ID) || /^PASTE/.test(OLD_PHOTOS_ID)) throw new Error('Write OLD_DB_ID and OLD_PHOTOS_ID first.');
  if (props_().getProperty('copyDone')) throw new Error('The database was already copied on ' + props_().getProperty('copyDone') + '. Nothing done.');
}
/* every photo of the old folder not copied yet; the map old ID -> new ID stays in a file next to the database. Returns how many are left */
function photosPass_(t0) {
  var dir = folder_(), mf = dir.getFilesByName(MOVE_MAP), mapFile = mf.hasNext() ? mf.next() : dir.createFile(MOVE_MAP, '{}', 'application/json');
  var map = JSON.parse(mapFile.getBlob().getDataAsString('UTF-8')), it = DriveApp.getFolderById(OLD_PHOTOS_ID).getFiles(), into = photos_(), all = 0, left = 0;
  while (it.hasNext()) {
    var f = it.next(), id = f.getId(); all++;
    if (map[id]) continue;
    if (Date.now() - t0 > 270000) { left++; continue; }
    map[id] = f.makeCopy(f.getName(), into).getId();
  }
  mapFile.setContent(JSON.stringify(map));
  return { map: map, all: all, left: left };
}
function copyPhotos() {
  moveReady_(); props_().setProperty('busy', '1');
  var r = photosPass_(Date.now());
  Logger.log(r.left ? 'Photos copied: ' + (r.all - r.left) + ' of ' + r.all + '. Run copyPhotos again.' : 'All the ' + r.all + ' photos are copied. Next: deploy this script, moveTo in the old one, then copyDatabase here.');
}
function copyDatabase() {
  moveReady_(); var P = props_(), t0 = Date.now();
  var key = keyFromLink_(); if (!key) throw new Error('The sheet "link" of the copied spreadsheet has no link: copy the old spreadsheet again.');
  var r = photosPass_(t0); if (r.left) { Logger.log('Photos still to copy: ' + r.left + '. Run copyDatabase again.'); return; }
  var dir = folder_(), text = DriveApp.getFileById(OLD_DB_ID).getBlob().getDataAsString('UTF-8'), db = JSON.parse(text), seen = {};
  swapIds_(db, r.map, seen);
  var out = JSON.stringify(db), id2 = P.getProperty('dbId');
  if (id2) DriveApp.getFileById(id2).setContent(out); else P.setProperty('dbId', dir.createFile(DB_FILE, out, 'application/json').getId());
  dir.createFile('cyp-fin-as-copied-' + Utilities.formatDate(new Date(), 'Africa/Lusaka', 'yyyy-MM-dd-HHmm') + '.json', text, 'application/json');
  /* the links to the photos in the copied sheet "requests" */
  var sh = book_().getSheetByName('requests'), n = 0;
  if (sh && sh.getLastRow() > 1) {
    var rg = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()), v = rg.getValues();
    for (var a = 0; a < v.length; a++) for (var c = 0; c < v[a].length; c++) { var s = String(v[a][c]), m = s.match(/\/file\/d\/([A-Za-z0-9_\-]+)\//); if (m && r.map[m[1]]) { v[a][c] = s.replace(m[1], r.map[m[1]]); n++; } }
    if (n) rg.setValues(v);
  }
  P.setProperty('key', key); P.setProperty('copyDone', new Date().toISOString()); P.deleteProperty('busy');
  Logger.log('Copied. Photos ' + Object.keys(r.map).length + ' (named in the database: ' + Object.keys(seen).length + '), links changed in the sheet: ' + n + '. Database ' + Math.round(out.length / 1024) + ' KB. Now run counts here and in the old script.');
  return counts();
}
/* the same counts on the old script and on the new one, to compare before moveTo */
function counts() {
  var id = props_().getProperty('dbId'), db = id ? JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8')) : {}, out = { rev: db.rev };
  for (var k in db) if (Array.isArray(db[k])) out[k] = db[k].length;
  Logger.log(JSON.stringify(out)); return out;
}
function nightOn() {
  ScriptApp.getProjectTriggers().forEach(function (g) { if (g.getHandlerFunction() === 'backupNight') ScriptApp.deleteTrigger(g); });
  ScriptApp.newTrigger('backupNight').timeBased().everyDays(1).atHour(2).inTimezone('Africa/Lusaka').create();
  Logger.log('Night backup on, every night at about 2 (Ndola time).');
}
function moveTo() {
  var NEW_URL = 'PASTE-THE-NEW-EXEC-URL';
  if (!/^https:\/\/script\.google\.com\/(macros|a\/macros\/[A-Za-z0-9.-]+)\/s\/[A-Za-z0-9_-]+\/exec$/.test(NEW_URL)) throw new Error('Write the /exec address of the new web app in moveTo first.');
  props_().setProperty('movedTo', NEW_URL); Logger.log('Phones are now sent to ' + NEW_URL + '. Keep this script deployed until every phone has opened the app once.');
}
function moveBack() { props_().deleteProperty('movedTo'); Logger.log('Phones stay on this script again.'); }
