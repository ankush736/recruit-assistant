'use strict';
// Recruit Assistant counting tool (read-only).
// GET/POST /server/recruit_counts/count?module=Candidates&group_by=Candidate_Status&from=2026-01-01&to=2026-12-31
// Header x-api-key must equal env TOOL_API_KEY.
// Env: RECRUIT_CLIENT_ID, RECRUIT_CLIENT_SECRET, RECRUIT_REFRESH_TOKEN, TOOL_API_KEY
//      ACCOUNTS_URL (default https://accounts.zoho.in), RECRUIT_URL (default https://recruit.zoho.in)
const ACCOUNTS = process.env.ACCOUNTS_URL || 'https://accounts.zoho.in';
const RECRUIT = process.env.RECRUIT_URL || 'https://recruit.zoho.in';
const MODULES = ['Candidates', 'Job_Openings', 'Interviews', 'Applications'];
const GROUPS = {
  Candidates: ['Candidate_Status', 'Source', 'Candidate_Owner', 'Created_Month', 'none'],
  Job_Openings: ['Job_Opening_Status', 'Assigned_Recruiter', 'Client_Name', 'Created_Month', 'none'],
  Interviews: ['Interview_Status', 'Interview_Owner', 'Created_Month', 'none'],
  Applications: ['Application_Status', 'Job_Opening_Name', 'Created_Month', 'none']
};
let token = null, tokenExp = 0;

async function accessToken() {
  if (token && Date.now() < tokenExp) return token;
  const p = new URLSearchParams({
    refresh_token: process.env.RECRUIT_REFRESH_TOKEN,
    client_id: process.env.RECRUIT_CLIENT_ID,
    client_secret: process.env.RECRUIT_CLIENT_SECRET,
    grant_type: 'refresh_token'
  });
  const r = await fetch(`${ACCOUNTS}/oauth/v2/token?${p}`, { method: 'POST' });
  const j = await r.json();
  if (!j.access_token) throw new Error('Token refresh failed: ' + JSON.stringify(j));
  token = j.access_token; tokenExp = Date.now() + 50 * 60 * 1000;
  return token;
}

function label(v) {
  if (v == null || v === '') return '(blank)';
  if (typeof v === 'object') return v.name || v.id || JSON.stringify(v);
  return String(v);
}

async function fetchPage(module, fields, page) {
  const url = `${RECRUIT}/recruit/v2/${module}?fields=${fields}&per_page=200&page=${page}&sort_by=Created_Time&sort_order=asc`;
  const r = await fetch(url, { headers: { Authorization: 'Zoho-oauthtoken ' + await accessToken() } });
  if (r.status === 204) return { data: [], info: { more_records: false } };
  const j = await r.json();
  if (!r.ok) throw new Error(`Recruit ${r.status}: ${JSON.stringify(j)}`);
  return j;
}

async function count(q) {
  const module = MODULES.includes(q.module) ? q.module : 'Candidates';
  const groupBy = GROUPS[module].includes(q.group_by) ? q.group_by : 'none';
  const from = q.from ? new Date(q.from + 'T00:00:00+05:30') : null;
  const to = q.to ? new Date(q.to + 'T23:59:59+05:30') : null;
  const field = groupBy === 'Created_Month' || groupBy === 'none' ? null : groupBy;
  const fields = ['Created_Time'].concat(field ? [field] : []).join(',');

  const groups = {}; let total = 0, scanned = 0, pages = 0, more = true, page = 1;
  const started = Date.now();
  while (more) {
    // fetch 4 pages at a time to stay inside the function time limit
    const batch = await Promise.all([0, 1, 2, 3].map(i => fetchPage(module, fields, page + i)));
    page += 4;
    for (const j of batch) {
      if (!j.data || !j.data.length) { more = false; continue; }
      pages++;
      for (const rec of j.data) {
        scanned++;
        const ct = rec.Created_Time ? new Date(rec.Created_Time) : null;
        if (from && ct && ct < from) continue;
        if (to && ct && ct > to) continue;
        total++;
        const key = groupBy === 'Created_Month' ? (ct ? rec.Created_Time.slice(0, 7) : '(blank)')
          : field ? label(rec[field]) : 'all';
        groups[key] = (groups[key] || 0) + 1;
      }
      if (!j.info || !j.info.more_records) more = false;
    }
    if (Date.now() - started > 25000 && more) {
      return { module, group_by: groupBy, from: q.from || null, to: q.to || null, total, complete: false,
        note: `Stopped after ${scanned} records (time limit). Total is at least ${total}.`, groups };
    }
  }
  const sorted = Object.fromEntries(Object.entries(groups).sort((a, b) => b[1] - a[1]));
  return { module, group_by: groupBy, from: q.from || null, to: q.to || null, total, complete: true,
    records_checked: scanned, pages, checked_at: new Date().toISOString(), groups: sorted };
}

module.exports = async (req, res) => {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  try {
    if (!process.env.TOOL_API_KEY || req.headers['x-api-key'] !== process.env.TOOL_API_KEY) return send(401, { error: 'unauthorized' });
    const u = new URL(req.url, 'http://x');
    let q = Object.fromEntries(u.searchParams);
    if (req.method === 'POST') {
      const body = await new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => r(d)); });
      if (body) q = Object.assign(q, JSON.parse(body));
    }
    send(200, await count(q));
  } catch (e) {
    send(500, { error: e.message });
  }
};
