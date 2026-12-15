# Recruit Assistant (Finsmart)

- `client/` – chat page for the Zoho Recruit web tab. Loads the Zia Agents ChatKit for the Recruit Assistant agent. Deploy with Catalyst Slate (static, no build; output folder `client`).
- `functions/recruit_counts/` – read-only Catalyst Advanced I/O function that counts Recruit records server-side (Candidates, Job_Openings, Interviews, Applications) grouped by status, source, owner or month. Needs env vars RECRUIT_CLIENT_ID, RECRUIT_CLIENT_SECRET, RECRUIT_REFRESH_TOKEN (scope ZohoRecruit.modules.READ) and TOOL_API_KEY. Not deployed yet.
