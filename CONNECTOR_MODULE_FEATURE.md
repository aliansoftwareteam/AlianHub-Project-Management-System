# CONNECTOR_MODULE_FEATURE: Connector tasks

| #   | Task                                                     | Who uses it                      |
| --- | -------------------------------------------------------- | -------------------------------- |
| 1   | 4-level tool permission (like Claude) and live tool list | Every member who connects an app |
| 2   | Role-based connector permission set by the admin         | Admins, and every non-admin role |
| 3   | Ask which app                                            | Anyone who uses Ask              |
| 4   | Connector tools page                                     | Anyone who opens Connectors      |

---

## Task 1: 4-level tool permission and live tool list

### Goal

The owner of a connection decides, for every tool, how the AI may use it. The tool list comes directly from the app's server.

### Permission levels

| Level                   | What happens                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| **Always allow**        | The AI uses the tool without asking.                                                          |
| **Allow for this chat** | The AI asks the first time. After the owner says yes, it does not ask again in the same chat. |
| **Needs approval**      | The AI asks every time. The request waits on an approval card.                                |
| **Blocked**             | The AI can never use the tool.                                                                |

> **To confirm:** the names of the 4 levels. "Allow for this chat" is the proposed fourth level.

### Rules

- Default: read tools are **Always allow**, write tools are **Needs approval**.
- Only the owner of the connection changes the level. An agent cannot change it.
- An agent run always waits for approval before a write.
- A level set by the admin (Task 2) is the upper limit. The member can only make it stricter.

### Live tool list

- The tools are read from the app's server when they are needed. No maintainer has to pin a tool first.
- Only apps the person has connected, and that are turned on, appear.
- An unreachable app shows **"unreachable"**, not "no tools".
- A tool the app has changed is marked **changed** until the owner checks it.

### Done when

- [ ] Each tool has a 4-level control, and the choice stays after a reload.
- [ ] A Blocked tool is not offered to the AI, and a call to it is refused.
- [ ] A new tool on the app's server appears without a code change.

---

## Task 2: Role-based connector permission

### Goal

The admin decides what each non-admin role (for example **Member**) may do with connectors and custom connectors. A person can connect only as their role allows.

### Admin setting, per role and per app

| Setting            | What the person with that role can do                                      |
| ------------------ | -------------------------------------------------------------------------- |
| **Always allow**   | Connect and use the app straight away.                                     |
| **Needs approval** | Send a connect request. They can connect only after the admin approves it. |
| **Block**          | Cannot connect. The app shows "Not allowed for your role".                 |

> **To confirm:** "Needs approval" here means the admin approves the **connection**, not each tool call.

### Rules

- Applies to built-in connectors and custom connectors.
- Owners and admins are not limited by it.
- The server checks the setting on connect and on every tool call, not only the screen.
- Changing a setting to **Block** stops existing connections of that role from being used.
- Every change and every approval is written to the audit log.

### Done when

- [ ] The admin can set the value for each role and app.
- [ ] A blocked role cannot connect, also through the API.
- [ ] A connect request reaches the admin, who can approve or decline it.

---

## Task 3: Ask which app

### Goal

When more than one connected app can do what the user asked, Ask asks which app to use before it does anything.

### Example

> **User:** "Write down the launch notes."
>
> **Ask:** "Which app should I use? **Notion** or **GitHub**?"

### Rules

- Nothing is read or changed until the user picks an app.
- The picked app is added to the question as an app chip.
- If the user names the app, or only one app fits, Ask does not ask.

### Done when

- [ ] A request that fits two apps shows the choice.
- [ ] Picking one app continues with that app only.

---

## Task 4: Connector tools page

### Goal

One page per connector that shows all its tools and details.

### What the page shows

- App logo, name, short description, and **Connect** or **Disconnect**.
- Connection status: connected account, date, working or needs reconnect.
- Every tool with name, description, Read or Write, and its permission (Task 1).
- Search, and filters for Read or Write, permission level, and changed tools.
- Source: built-in or custom, with the server address.
- The role setting that applies to the person (Task 2).

### Done when

- [ ] Every connector opens its own page, before and after connecting.
- [ ] Tools can be searched and filtered.
- [ ] A permission can be changed on this page.

---

## Notes on existing work

- `staging` has tools only on or off.
- Branch `feat/task-110-connector-tool-permissions` has a 3-level permission, a workspace on/off switch and a tools screen.
- Branch `feat/task-112-connectors-ask-which-app` has "ask which app".
- Neither branch is merged into `staging`.
