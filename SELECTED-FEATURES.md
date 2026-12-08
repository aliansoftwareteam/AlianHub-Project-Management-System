# Selected Features: Connectors and Ask AI

These nine features will be added on top of the current connectors on `staging`.
Each section says what the feature does, what changes for the user, and why it matters.

| #   | Feature                                       | Who uses it                      |
| --- | --------------------------------------------- | -------------------------------- |
| 1   | 3-level tool permission                       | Every member who connects an app |
| 2   | Turn an app on or off for the whole workspace | Owners and admins                |
| 3   | Live tools                                    | Ask, agents and members          |
| 4   | Stop button in Plan mode                      | Anyone who uses Ask              |
| 5   | Ask which app                                 | Anyone who uses Ask              |
| 6   | Approve or decline a change in the chat       | Anyone who uses Ask              |
| 7   | Result link in the chat, and the chat is kept after the Inbox | Anyone who uses Ask  |
| 8   | Tool filtering (planned)                      | Every member who connects an app |
| 9   | Connector details page (planned)              | Everyone who opens Connectors    |

---

## 1. 3-level tool permission

**What it is**

Every connected app (Notion, GitHub, Supabase and others) has tools, such as "read a page" or "create an issue".
Today a tool can only be **on** or **off**. With this feature, each tool on each connection has one of three settings:

| Setting            | What happens                                                            |
| ------------------ | ----------------------------------------------------------------------- |
| **Always allow**   | The AI can use the tool without asking.                                 |
| **Needs approval** | The AI must ask the owner first. The request waits as an approval card. |
| **Off**            | The AI can never use the tool.                                          |

**How it works**

- A new tool starts at **Needs approval**, so nothing runs without the owner's OK.
- Only the person who owns the connection can change these settings. An agent cannot change them.
- When an agent wants to change something, it always waits for approval, whatever the setting says.
- If the owner moves a tool from Read to Write, it loses "Always allow" and goes back to "Needs approval".
- The old on/off settings are moved over automatically (migration 088), so nobody loses their choices.

**Why it matters**

The user gets more control than a simple on/off switch: "use this tool, but ask me first" is now possible.
The default is safe, because no new tool runs on its own.

---

## 2. Turn an app on or off for the whole workspace

**What it is**

Owners and admins can turn a connected app **off for everyone** in the workspace with one switch, from the **Workspace** tab, under **Apps in this workspace**.

**What happens when an app is turned off**

- Its tools disappear from every list, for Ask, for agents and for members.
- Any call to its tools is refused.
- Nobody can make a new connection to it.
- Turning it on again brings everything back.

**Tracking**

- Every change is written to the audit log: who changed it, and when.
- Every open screen updates at once through Socket.io, so no one needs to reload.

**Why it matters**

If an app has a problem, or the company does not allow it, an admin can stop it for everyone at once, without asking each member to disconnect.

---

## 3. Live tools

**What it is**

Ask and agents now get the list of an app's tools **directly from the app's server, when they need it**.

**Before**

Tools were written in a fixed list. A maintainer had to run a script to "pin" each tool first.
Until then, the tool stayed off, so a newly connected app often could not do anything.

**After**

- When a member connects an app, its tools can be used straight away.
- Ask and agents only see tools from apps the person actually has connected and that are turned on.
- If the app's server cannot be reached, the user sees **"unreachable"** instead of a confusing "tool missing" message.
- If an app changes one of its tools, the tool is marked **changed**, and the owner can check it and click **Looked at**.

**Why it matters**

This makes connectors actually usable: connect an app, and it works.

---

## 4. Stop button in Plan mode

**What it is**

A fix for the **Stop** button when Ask is in **Plan mode**.

**Before**

Pressing Stop did nothing. The plan kept running, and a proposal could still be created after the user had stopped it.

**After**

- Pressing Stop cancels the request at once.
- The server does not create a proposal for a request the user stopped.
- This also works through the local dev proxy, which now passes the stop on to the backend.

**Why it matters**

When the user stops something, it really stops, and no unwanted change is waiting for them later.

---

## 5. Ask which app

**What it is**

When the user asks for a change without naming an app, and **more than one connected app** could do it, Ask **asks the user which app to use** before doing anything.

**Example**

> **User:** "Write down the launch notes."
>
> **Ask:** "Which app should I use? **Notion** or **GitHub**?"
>
> The user picks Notion, and Ask continues with Notion only.

**How it works**

- Ask calls nothing until the user picks an app.
- The picked app is added to the question as an app chip.
- If the user names the app ("in Notion…"), Ask skips the question.
- If an agent's proposal would change two different apps at once, it is shown with both app names and cannot be approved.

**Why it matters**

Ask never guesses and makes a change in the wrong app.

---

## 6. Approve or decline a change in the chat

**What it is**

When Ask prepares a change (for example "create a GitHub issue"), the approval card now appears **inside the chat**, with **Approve** and **Decline** buttons.

**Before**

The user had to leave the chat and open the **Inbox** to approve the change.

**After**

- The card shows in the chat, right under Ask's answer.
- The card says clearly what will be changed, using names instead of raw ids.
- After **Approve**, the card shows the result and the link the app sent back, for example the new issue's URL.
- After **Decline**, nothing is changed.
- If the app refuses the change, the card shows the app's own reason.
- If the user opens the Inbox and comes back, the conversation is still there.

**Why it matters**

The whole flow (ask, review, approve, see the result) happens in one place, without switching screens.

---

## 7. Result link in the chat, and the chat is kept after the Inbox

This section has two parts: a new feature and a bug fix.

### 7a. New feature: the result link shows in the Ask chat

**What it is**

When the user approves a change, Ask shows a **link to the page the app created or changed**, right in the chat.

**Example**

> **User:** "Create a Notion page for the launch notes."
>
> Ask shows the approval card. The user clicks **Approve**.
>
> **Card:** "Done. **Open the page in Notion →**"

**How it works**

- After the change runs, the app sends back the address of what it made, for example a Notion page, a GitHub issue or a Supabase table.
- Ask shows that address as a link on the card.
- The user clicks it and goes straight to the new page.

**Why it matters**

The user does not have to open the app and search for what was just created. One click opens it.

### 7b. Bug fix: the chat is no longer cleared after visiting the Inbox

**The bug**

1. The user is talking with Ask.
2. The user opens the **Inbox**, for example to look at an approval.
3. The user comes back to **Ask**.
4. The Ask page had refreshed: the whole conversation was gone, and the user had to start again.

**After the fix**

- The open conversation is kept while the user visits the Inbox.
- When the user comes back to Ask, all messages, approval cards and result links are still there.
- The user can continue the same conversation.

**Why it matters**

The user can check the Inbox at any time without losing their work in Ask.

---

## 8. Tool filtering (planned)

> **Status:** Planned. Not built yet.

**What it is**

An app can have many tools. GitHub, for example, has dozens. Today the user has to scroll through the whole list to find one tool.
With tool filtering, the user can quickly find and narrow down the tools of a connected app.

**Filters**

| Filter | What it shows |
|---|---|
| **Search** | Tools whose name or description matches the text the user types |
| **Type** | Only **Read** tools, or only **Write** tools |
| **Permission** | Only tools set to **Always allow**, **Needs approval** or **Off** |
| **Changed** | Only tools the app has changed since the owner last looked at them |

**How it works**

- The filters sit above the tool list in the connection panel.
- Filters can be combined, for example "Write" + "Always allow".
- The list shows how many tools match, for example "4 of 38 tools".
- A **Clear filters** button brings back the full list.

**Why it matters**

The owner can find a tool in seconds, and can quickly check risky settings, such as every write tool that is set to Always allow.

---

## 9. Connector details page (planned)

> **Status:** Planned. Not built yet.

**What it is**

On the **Connectors** page, the user can open any connector and see **all of its details on one page**, before or after connecting it.
The layout is similar to a plugin page in an app store.

**Page layout**

```
┌───────────────────────────────────────────────────────────────┐
│ ← Connectors                                                   │
│                                                                │
│ [Logo]  Notion                                    [ Connect ]  │
│         Built-in app · Write and read pages and databases      │
│                                                                │
│  Overview    Tools                                             │
│ ─────────                                                      │
│                                                                │
│ Description of the app            │ Sign-in                    │
│                                   │   OAuth / personal token   │
│ Tools (38)                        │                            │
│   Read  (24)                      │ Safety and access          │
│   Write (14)                      │   Can read your data       │
│                                   │   Can change your data     │
│ Your connection                   │   Changes need approval    │
│   Account: name@company           │                            │
│   Connected on: 12 Nov 2026       │ Source                     │
│                                   │   Server address (link)    │
│                                   │                            │
│                                   │ Category                   │
│                                   │   Docs & notes             │
└───────────────────────────────────────────────────────────────┘
```

**What the page shows**

| Part | Details |
|---|---|
| **Header** | App logo, name, a short description, and a **Connect** button (or **Disconnect** when already connected) |
| **Overview tab** | A full description of what the app does, and how many read and write tools it has |
| **Tools tab** | Every tool with its name, description, type (Read or Write) and permission, with the filters from feature 8 |
| **Your connection** | The connected account, when it was connected, and its status (working, needs reconnect, unreachable) |
| **Sign-in** | How the user signs in: OAuth, a personal token, or both |
| **Safety and access** | Plain words on what the app can do: read data, change data, and whether changes need approval |
| **Source** | Built-in app or custom MCP server, with the server address |
| **Category** | For example Docs & notes, Code, Database, Email & calendar |
| **Workspace** | For owners and admins: whether the app is on or off for the workspace (feature 2) |

**Why it matters**

- The user can understand an app **before** connecting it: what it can read, what it can change, and how it signs in.
- All information about one connector is in one place, instead of a small side panel.
- It builds trust, because the safety details are shown clearly.

---
