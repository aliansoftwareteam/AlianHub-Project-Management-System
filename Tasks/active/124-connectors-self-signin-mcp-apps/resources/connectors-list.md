# AlianHub Connectors: How They Help the User

A **connector** links your own app account to AlianHub. Once connected, the user (and Ask AI / agents, within the tool permissions) can read data from that app and take actions in it without leaving AlianHub.

**How each connector is added (Method):**

- **MCP URL**: the app runs an official MCP server. Add it as a custom connector with its HTTP URL and sign in.

## Total connectors: 43

All 43 connectors are added by **MCP URL**.

**Status (2026-12-09):** 35 shipped as built-in connectors (19 in task 124, 7 in 125, 9 in 126), 6 dropped by the owner (Azure DevOps, Datadog, Figma, Gamma, PagerDuty on 2026-12-07; Zoom on 2026-12-09) and 2 deferred (Microsoft 365, Razorpay). The **Status** column of each table says which.

| By category | Count |
| --- | --- |
| 1.1 Google Workspace | 5 |
| 1.2 Microsoft | 3 |
| 1.3 Communication and meetings | 4 |
| 1.5 Design and whiteboards | 4 |
| 1.6 Development and hosting | 13 |
| 1.7 Product analytics | 3 |
| 1.8 Sales and CRM | 2 |
| 1.10 Marketing and forms | 3 |
| 1.11 Finance and e-commerce | 1 |
| 1.12 Automation platforms | 3 |
| 1.13 AI search and research | 2 |
| **Total** | **43** |

---

## 1. Connectors by category

### 1.1 Google Workspace

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Gmail** | MCP URL | Turn an important client email into a task in one step, with the mail attached. Ask AI to summarise a long thread or draft a reply without leaving AlianHub. | Shipped (125) |
| **Google Docs** | MCP URL | Ask AI to draft, proofread or update a document from a task. Specs and meeting notes stay linked to the work they describe. | Shipped (125) |
| **Google Sheets** | MCP URL | Create many tasks at once from rows in a sheet. Send time logs or project reports to a sheet for clients or managers. | Shipped (125) |
| **Google Slides** | MCP URL | Build a sprint review or client status deck from project data. AI can update the slides when the numbers change. | Shipped (125) |
| **Google Tasks** | MCP URL | Keep personal Google Tasks and AlianHub tasks in one place. Items added on the phone show up in the user's AlianHub list. | Shipped (125) |

### 1.2 Microsoft

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Microsoft 365 (Teams, OneDrive / SharePoint)** | MCP URL | Post task and sprint updates to a Teams channel and turn a Teams message into a task. Attach OneDrive or SharePoint files to tasks without uploading them again. | Deferred: the per-tenant servers are preview and Microsoft advises against new use |
| **Azure DevOps** | MCP URL | Link work items, repos, pull requests and pipelines to AlianHub tasks. The team sees build and review status without switching tools. | Dropped by the owner (2026-12-07) |
| **Microsoft Learn** | MCP URL | AI answers technical questions from Microsoft's official docs while the user works on a dev task. Useful for Azure, .NET and Microsoft 365 work. | Shipped (126) |

### 1.3 Communication and meetings

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Zoom** | MCP URL | Schedule a Zoom call from a task and bring the recording and notes back to it. Action items from the call can become subtasks. | Dropped by the owner (2026-12-09) |
| **Zoho Mail** | MCP URL | Turn a client email into a task with the mail attached, and send task updates by mail. Teams on Zoho get the same flow as Gmail and Outlook. | Shipped (126) |
| **Granola** | MCP URL | Bring AI meeting notes into the task or project they belong to. Decisions and action items become tasks without retyping. | Shipped (124) |
| **Fireflies.ai** | MCP URL | Search meeting transcripts from AlianHub and turn action items into tasks. The team can ask "what did the client agree to last week?" | Shipped (124) |

### 1.5 Design and whiteboards

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Figma** | MCP URL | Link Figma frames to tasks and let developers read design details from the task. Designers hand off work with one link. | Dropped by the owner (2026-12-07); Figma admits only approved clients |
| **Miro** | MCP URL | Link Miro boards to projects and turn sticky notes from a workshop into tasks. Brainstorming becomes planned work quickly. | Shipped (124) |
| **Lucid (Lucidchart)** | MCP URL | Link flowcharts and architecture diagrams to tasks. AI can create a diagram from a project plan. | Shipped (124) |
| **Gamma** | MCP URL | Turn a project summary into a presentation or one-page report for a client. | Dropped by the owner (2026-12-07); Gamma admits only allowlisted clients |

### 1.6 Development and hosting

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **GitLab** | MCP URL | Link merge requests, commits and issues to tasks, and move a task when its MR merges. Teams on GitLab get the same flow as GitHub. | Shipped (124), gitlab.com only |
| **Vercel** | MCP URL | See the deploy status and preview link on the task. Reviewers open the preview straight from AlianHub. | Shipped (125) |
| **Railway** | MCP URL | See which services are deployed and whether the last deploy passed, beside the dev task. Failed deploys can become bug tasks. | Shipped (124) |
| **Cloudflare** | MCP URL | See zones, workers and deploy status beside dev tasks. The team knows what is live without leaving AlianHub. | Shipped (124) |
| **Webflow** | MCP URL | Read site and CMS content for website tasks. Content updates can be planned and checked against the live site. | Shipped (124) |
| **Neon** | MCP URL | Ask AI about a Postgres database's projects, branches and tables while working on a dev task. | Shipped (124) |
| **Postman** | MCP URL | Link API collections and specs to tasks. Testers and developers share the same API details. | Shipped (124) |
| **Context7** | MCP URL | AI answers coding questions with up-to-date library documentation. Fewer wrong answers from old docs. | Shipped (126) |
| **Hugging Face** | MCP URL | Find models, datasets and papers for AI tasks and link them to the work. | Shipped (124) |
| **Datadog** | MCP URL | Show monitors, logs and incidents beside dev tasks. An alert can become a bug task with the details attached. | Dropped by the owner (2026-12-07) |
| **PagerDuty** | MCP URL | See who is on call and turn an incident into a follow-up task. The post-incident work is tracked to the end. | Dropped by the owner (2026-12-07) |
| **Render** | MCP URL | See services, deploys and logs on Render beside the dev task. A failed deploy can become a bug task. | Shipped (125) |
| **Wix** | MCP URL | Read and update Wix site content for website tasks. Client site changes are planned and tracked in AlianHub. | Shipped (124) |

### 1.7 Product analytics

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **PostHog** | MCP URL | Ask AI how a released feature is used and link feature flags to tasks. Product decisions are based on real data. | Shipped (124) |
| **Mixpanel** | MCP URL | Show funnels and retention for the feature a task delivered. Teams see the impact of their work. | Shipped (124) |
| **Amplitude** | MCP URL | Read charts, cohorts and experiments for a project's goals. Goal progress can use live product numbers. | Shipped (124) |

### 1.8 Sales and CRM

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Zoho CRM** | MCP URL | Create a project from a won Zoho deal and see the client's contacts on it. Popular with Indian SMEs. | Shipped (126) |
| **Attio** | MCP URL | Link client records to projects and keep client notes next to the work. | Shipped (124) |

### 1.10 Marketing and forms

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Klaviyo** | MCP URL | See campaign results beside marketing tasks and plan the next campaign from them. | Shipped (124) |
| **Ahrefs** | MCP URL | Bring SEO keywords and site issues into tasks. SEO work is planned from real data. | Shipped (124) |
| **Jotform** | MCP URL | Each form response creates a task, for example a client request or a bug report. | Shipped (124) |

### 1.11 Finance and e-commerce

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Razorpay** | MCP URL | See whether a client's payment has arrived on the project. The team knows when to start the next phase. | Deferred: its server did not resolve and takes HTTP Basic |

### 1.12 Automation platforms

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Zapier MCP** | MCP URL | Reach thousands of apps that have no connector of their own, from one connection. | Shipped (126) |
| **Make** | MCP URL | Run the user's Make scenarios from AlianHub, for example "when a task is done, update the client sheet". | Shipped (126) |
| **n8n** | MCP URL | Run n8n workflows from AlianHub. Fits teams that self-host, like AlianHub itself. | Shipped (126), n8n Cloud only |

### 1.13 AI search and research

| App | Method | How it helps the user | Status |
| --- | --- | --- | --- |
| **Firecrawl** | MCP URL | AI reads a competitor's or client's website and turns the findings into tasks or a doc. Research work starts from real web pages. | Shipped (126) |
| **Exa** | MCP URL | AI searches the web for up-to-date facts, articles and companies while planning work. Answers come with sources the team can check. | Shipped (126) |
