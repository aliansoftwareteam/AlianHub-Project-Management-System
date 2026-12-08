# AlianHub Connectors: How They Help the User

A **connector** links your own app account to AlianHub. Once connected, the user (and Ask AI / agents, within the tool permissions) can read data from that app and take actions in it without leaving AlianHub.

**How each connector is added (Method):**

- **MCP URL**: the app runs an official MCP server. Add it as a custom connector with its HTTP URL and sign in.
- **API**: no official MCP server. Build a direct connector on the app's own REST API.

## Total connectors: 60

| By method | Count |
| --- | --- |
| MCP URL | 51 |
| API | 9 |
| **Total** | **60** |

| By category | Count |
| --- | --- |
| 1.1 Google Workspace | 5 |
| 1.2 Microsoft | 3 |
| 1.3 Communication and meetings | 6 |
| 1.4 Project management and productivity | 10 |
| 1.5 Design and whiteboards | 4 |
| 1.6 Development and hosting | 13 |
| 1.7 Product analytics | 4 |
| 1.8 Sales and CRM | 3 |
| 1.9 Customer support | 1 |
| 1.10 Marketing and forms | 3 |
| 1.11 Finance and e-commerce | 3 |
| 1.12 Automation platforms | 3 |
| 1.13 AI search and research | 2 |
| **Total** | **60** |

---

## 1. Connectors by category

### 1.1 Google Workspace

| App | Method | How it helps the user |
| --- | --- | --- |
| **Gmail** | MCP URL | Turn an important client email into a task in one step, with the mail attached. Ask AI to summarise a long thread or draft a reply without leaving AlianHub. |
| **Google Docs** | MCP URL | Ask AI to draft, proofread or update a document from a task. Specs and meeting notes stay linked to the work they describe. |
| **Google Sheets** | MCP URL | Create many tasks at once from rows in a sheet. Send time logs or project reports to a sheet for clients or managers. |
| **Google Slides** | MCP URL | Build a sprint review or client status deck from project data. AI can update the slides when the numbers change. |
| **Google Tasks** | MCP URL | Keep personal Google Tasks and AlianHub tasks in one place. Items added on the phone show up in the user's AlianHub list. |

### 1.2 Microsoft

| App | Method | How it helps the user |
| --- | --- | --- |
| **Microsoft 365 (Teams, OneDrive / SharePoint)** | MCP URL | Post task and sprint updates to a Teams channel and turn a Teams message into a task. Attach OneDrive or SharePoint files to tasks without uploading them again. |
| **Azure DevOps** | MCP URL | Link work items, repos, pull requests and pipelines to AlianHub tasks. The team sees build and review status without switching tools. |
| **Microsoft Learn** | MCP URL | AI answers technical questions from Microsoft's official docs while the user works on a dev task. Useful for Azure, .NET and Microsoft 365 work. |

### 1.3 Communication and meetings

| App | Method | How it helps the user |
| --- | --- | --- |
| **Zoom** | MCP URL | Schedule a Zoom call from a task and bring the recording and notes back to it. Action items from the call can become subtasks. |
| **Zoho Mail** | MCP URL | Turn a client email into a task with the mail attached, and send task updates by mail. Teams on Zoho get the same flow as Gmail and Outlook. |
| **Granola** | MCP URL | Bring AI meeting notes into the task or project they belong to. Decisions and action items become tasks without retyping. |
| **Fireflies.ai** | MCP URL | Search meeting transcripts from AlianHub and turn action items into tasks. The team can ask "what did the client agree to last week?" |
| **Discord** | API | Post release and task updates to a Discord channel. Useful for community and open-source teams. |
| **WhatsApp Business** | API | Send due-date reminders and approvals on WhatsApp, and turn a client message into a task. Reaches people who rarely open email. |

### 1.4 Project management and productivity

| App | Method | How it helps the user |
| --- | --- | --- |
| **Atlassian (Jira, Confluence, Bitbucket)** | MCP URL | Link or sync Jira issues, and attach Confluence pages and Bitbucket pull requests to tasks. Helpful when a client works in Atlassian or the team is moving to AlianHub. |
| **Asana** | MCP URL | Read Asana projects to move them into AlianHub or compare progress. Makes switching tools easier. |
| **Linear** | MCP URL | Link Linear issues to AlianHub tasks so product and engineering stay in step. Status changes are visible in both places. |
| **ClickUp** | MCP URL | Read ClickUp tasks to migrate them or keep related work linked. Helps teams that are leaving ClickUp. |
| **Wrike** | MCP URL | Read Wrike projects and tasks to migrate them, or work alongside a partner who uses Wrike. |
| **Smartsheet** | MCP URL | Import sheets as projects and keep plans that live in Smartsheet linked to AlianHub tasks. |
| **Todoist** | MCP URL | Keep personal Todoist to-dos and AlianHub work in one view. Quick tasks captured on the phone are not lost. |
| **Airtable** | MCP URL | Import an Airtable base as a project, or let AI read tables as context. Data kept in Airtable can drive tasks and reports. |
| **Trello** | API | Import Trello boards, lists and cards as projects and tasks. The most common move for small teams outgrowing Trello. |
| **Basecamp** | API | Import Basecamp projects, to-dos and messages into AlianHub. Makes switching tools easier. |

### 1.5 Design and whiteboards

| App | Method | How it helps the user |
| --- | --- | --- |
| **Figma** | MCP URL | Link Figma frames to tasks and let developers read design details from the task. Designers hand off work with one link. |
| **Miro** | MCP URL | Link Miro boards to projects and turn sticky notes from a workshop into tasks. Brainstorming becomes planned work quickly. |
| **Lucid (Lucidchart)** | MCP URL | Link flowcharts and architecture diagrams to tasks. AI can create a diagram from a project plan. |
| **Gamma** | MCP URL | Turn a project summary into a presentation or one-page report for a client. |

### 1.6 Development and hosting

| App | Method | How it helps the user |
| --- | --- | --- |
| **GitLab** | MCP URL | Link merge requests, commits and issues to tasks, and move a task when its MR merges. Teams on GitLab get the same flow as GitHub. |
| **Vercel** | MCP URL | See the deploy status and preview link on the task. Reviewers open the preview straight from AlianHub. |
| **Railway** | MCP URL | See which services are deployed and whether the last deploy passed, beside the dev task. Failed deploys can become bug tasks. |
| **Cloudflare** | MCP URL | See zones, workers and deploy status beside dev tasks. The team knows what is live without leaving AlianHub. |
| **Webflow** | MCP URL | Read site and CMS content for website tasks. Content updates can be planned and checked against the live site. |
| **Neon** | MCP URL | Ask AI about a Postgres database's projects, branches and tables while working on a dev task. |
| **Postman** | MCP URL | Link API collections and specs to tasks. Testers and developers share the same API details. |
| **Context7** | MCP URL | AI answers coding questions with up-to-date library documentation. Fewer wrong answers from old docs. |
| **Hugging Face** | MCP URL | Find models, datasets and papers for AI tasks and link them to the work. |
| **Datadog** | MCP URL | Show monitors, logs and incidents beside dev tasks. An alert can become a bug task with the details attached. |
| **PagerDuty** | MCP URL | See who is on call and turn an incident into a follow-up task. The post-incident work is tracked to the end. |
| **Render** | MCP URL | See services, deploys and logs on Render beside the dev task. A failed deploy can become a bug task. |
| **Wix** | MCP URL | Read and update Wix site content for website tasks. Client site changes are planned and tracked in AlianHub. |

### 1.7 Product analytics

| App | Method | How it helps the user |
| --- | --- | --- |
| **PostHog** | MCP URL | Ask AI how a released feature is used and link feature flags to tasks. Product decisions are based on real data. |
| **Mixpanel** | MCP URL | Show funnels and retention for the feature a task delivered. Teams see the impact of their work. |
| **Amplitude** | MCP URL | Read charts, cohorts and experiments for a project's goals. Goal progress can use live product numbers. |
| **Google Analytics** | API | Show website traffic and conversions on a goal or dashboard card. Marketing tasks can be measured. |

### 1.8 Sales and CRM

| App | Method | How it helps the user |
| --- | --- | --- |
| **Zoho CRM** | MCP URL | Create a project from a won Zoho deal and see the client's contacts on it. Popular with Indian SMEs. |
| **Attio** | MCP URL | Link client records to projects and keep client notes next to the work. |
| **Pipedrive** | API | A deal moving to a new stage creates onboarding tasks for the delivery team. |

### 1.9 Customer support

| App | Method | How it helps the user |
| --- | --- | --- |
| **Freshdesk** | API | Escalate a ticket into a task and track the fix. Common with Indian support teams. |

### 1.10 Marketing and forms

| App | Method | How it helps the user |
| --- | --- | --- |
| **Klaviyo** | MCP URL | See campaign results beside marketing tasks and plan the next campaign from them. |
| **Ahrefs** | MCP URL | Bring SEO keywords and site issues into tasks. SEO work is planned from real data. |
| **Jotform** | MCP URL | Each form response creates a task, for example a client request or a bug report. |

### 1.11 Finance and e-commerce

| App | Method | How it helps the user |
| --- | --- | --- |
| **Razorpay** | MCP URL | See whether a client's payment has arrived on the project. The team knows when to start the next phase. |
| **QuickBooks** | API | Send AlianHub invoices and billable hours to accounting. No double entry. |
| **Xero** | API | Same as QuickBooks, for teams that use Xero. |

### 1.12 Automation platforms

| App | Method | How it helps the user |
| --- | --- | --- |
| **Zapier MCP** | MCP URL | Reach thousands of apps that have no connector of their own, from one connection. |
| **Make** | MCP URL | Run the user's Make scenarios from AlianHub, for example "when a task is done, update the client sheet". |
| **n8n** | MCP URL | Run n8n workflows from AlianHub. Fits teams that self-host, like AlianHub itself. |

### 1.13 AI search and research

| App | Method | How it helps the user |
| --- | --- | --- |
| **Firecrawl** | MCP URL | AI reads a competitor's or client's website and turns the findings into tasks or a doc. Research work starts from real web pages. |
| **Exa** | MCP URL | AI searches the web for up-to-date facts, articles and companies while planning work. Answers come with sources the team can check. |
