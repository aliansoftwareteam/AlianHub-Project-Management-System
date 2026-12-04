# Your settings

Settings is where you change your own profile, sign-in, look and alerts. Owners and admins also run the workspace from here: members, roles, projects, templates and more. This page walks through your personal settings and then gives a short map of the workspace settings.

Open **More**, then **Settings** (in the **Workspace** group). The menu on the left has up to three groups:

| Group | Who sees it |
|---|---|
| **Personal** | Everyone |
| **Workspace** | Everyone, but most pages only show to owners and admins, or to roles given that permission |
| **Instance** | Only the account that set up this AlianHub server |

## Personal settings

### My settings

**My settings** holds your profile and how AlianHub looks and behaves for you.

| Section | What you can change |
|---|---|
| Profile | **Change photo**, first and last name. Your email is shown but is your sign-in, so you cannot change it here. **Job title** is "Set by an admin in Members". |
| Language and time | Your language, **Timezone** and **Time Format** (12 or 24 hours). |
| **Working hours** | The days and hours you work. "Used by Planner, Workload and agent nudges". |
| **Workload capacity** | What Workload counts as a full load when it measures points or tasks, per day or per week. Set for this workspace only. |
| **Theme** | **Light**, **Dark** or **System**. "System follows your device setting." |
| **Contrast** | **Standard**, **High** or **Match system**. High contrast darkens text and borders and draws a thick focus ring. |
| **Accent colour** | The colour of buttons, links and selected items. Kept on this browser only. |
| **How much to show** | **Simple** shows five places on the menu (Home, My work, Projects, Inbox and Ask). **Full** shows every place. Every page stays reachable either way. |
| **Keyboard** | Turn **Single-key shortcuts** (like `c` and `/`) off if they get in the way of speech input or other tools. **Show keyboard shortcuts** lists them all. |
| **AI agents** | How agents write for you (**Tone**), how much they ask you to check (**Review**), and **Notify me** when an agent finishes or needs a decision. |
| **AI memory** | Your nickname, role, preferences and things to remember. Ask AlianHub and the agents you start use them. Only you can see them. |
| **Install app** | Install AlianHub as its own app, with its own window and an icon in your Start menu, Dock or app launcher. See [Install AlianHub as an app](#install-alianhub-as-an-app). |
| **Active sessions** | Every device signed in to your account, with **Sign out** for each. |

Select **Save changes** after editing your profile. Most other switches save at once.

#### Install AlianHub as an app

On Windows, macOS and Linux you can open AlianHub in its own window instead of a browser tab. On an Android phone or an iPhone or iPad it goes on your home screen and opens full screen.

1. Open **My settings**.
2. Select **Install app**, in the page header or in the **Install app** section.
3. Confirm in your browser's install window.

AlianHub then opens in its own window, and you can start it from your Start menu, Dock or app launcher like any other app.

The button only shows when your browser can install AlianHub. Otherwise the **Install app** section tells you what to do instead:

| What you see | What to do |
|---|---|
| "In Safari, click File in the menu bar…" | In Safari on a Mac, open the **File** menu at the top of the screen and choose **Add to Dock**. AlianHub then appears in your Dock. Needs Safari 17 or later (macOS Sonoma). |
| "Firefox can't install web apps…" | On a computer, open AlianHub in Chrome or Edge to install it. |
| "Tap the Share button…" | On an iPhone or iPad (Safari, Chrome or Edge), tap **Share** (the square with an arrow) and choose **Add to Home Screen**. |
| "In Firefox, tap the ⋮ menu…" | In Firefox on Android, tap **⋮** and choose **Install** (or **Add to Home screen**). |
| "If AlianHub is already installed, open it…" | Chrome or Edge has no install offer right now, usually because AlianHub is already installed. Open it from your Start menu, Dock or app launcher, or use the install icon in the address bar. |
| "Installing needs a secure (HTTPS) connection." | Your AlianHub address starts with `http://`. Ask whoever runs your AlianHub server to serve it over HTTPS. |
| "You're using the installed app." | You are already in the app window. Nothing to do. |

::: info Good to know
- Installing does not change your account or your data. The app window is the same AlianHub, signed in the same way.
- To uninstall, open the app window, open its menu (the three dots at the top) and choose **Uninstall**, or remove it the way you remove any app on your computer. AlianHub cannot uninstall itself from the page.
- Firefox on a computer cannot install web apps, and Chrome never offers an install in a private (incognito) window.
- On an Android phone, Chrome, Edge and Samsung Internet show the **Install app** button. On an iPhone or iPad no browser can be asked from the page, so you add AlianHub from the Share menu.
:::

### Notifications

Which events alert you, and how: in the Inbox, by email or by push. See [Notifications](./notifications).

### Sign-in & security

**Sign-in & security** has two parts.

**Change password.** Type your current password, the new one, and the new one again, then save.

Forgot your password? Sign out, select **Forgot password?** on the log-in page, enter your email and select **Send reset link**.

**Two-factor authentication.** A second code from your phone each time you sign in with a password.

1. Select **Set up 2FA** (or **Turn on 2FA**).
2. "Scan with any authenticator app", or "Or enter this key by hand".
3. Enter the 6-digit code to confirm.
4. Save your recovery codes with **Copy codes** or **Download codes**, then select **I've saved them**. Each code works once, and you will not see them again.

To turn it off, select **Turn off 2FA** and enter a current code or a recovery code.

::: tip If you lose your phone
Sign in with your password, then use a recovery code instead of the app code. Out of codes? A workspace owner can turn 2FA off for your account from **Members**, after confirming it is you.
:::

### Company

**Company** lists every workspace (company) you belong to. Select one to switch to it. You can also switch from the workspace menu at the top of the left bar.

To start a new workspace of your own, use **Create a new workspace** on the log-in page.

### Your own connections

A few connections belong to you alone, not to the workspace:

| Where | What |
|---|---|
| **AI**, **Customize**, **Connectors** | Connect your own Google, Slack, Outlook, GitHub, Dropbox and other accounts, for AlianHub's AI and for attaching files from Google Drive or Dropbox. Only you can use them. See [Connectors](./connectors). |
| **AI**, **Customize**, **Connect your AI**, and **AI**, **Accounts** | Connect Claude, ChatGPT or another AI app to AlianHub, and see or end its access. See [Connect your AI app](/ai/connect). |

## Workspace settings (owners and admins)

This is a short map. What you see depends on your role and your plan. Most pages are for owners and admins; a custom role can be given some of them under **Security & permissions**.

| Page | What it is for |
|---|---|
| **General** | Company details, task priorities, allowed file types, milestone statuses, working days, the daily "log your time" reminder, the tracker's estimate limit, auto-closing idle projects, and switching AI on or off for the workspace |
| **Members** | Invite people, change a member's role or job title, resend an invitation, remove a member. See [People and roles](./people-and-roles) |
| **Teams** | Groups of people you can assign or share with at once |
| **Projects** | Every project, with its apps (such as **Time Tracking**) and settings. See [Projects](./projects) |
| **Custom Field Manager** | Fields you can add to tasks in any project. See [Custom fields](./custom-fields) |
| **Language & Region** | The workspace's default language, date format, week start, numbers and currency. Each person can still pick their own |
| **Security & permissions** | Roles and what each may do, including the timesheet screens |
| **Routing policy** | Rules for which AI model handles which kind of work |
| **Sign-in & SSO** and **SCIM** | Company sign-in (SAML or OIDC) and automatic member provisioning. See [Sign-in: OAuth, SSO and SCIM](/admin/sso-oauth) |
| **Agent clients** | AI apps allowed to connect to this workspace |
| **Integrations** | Outgoing webhooks to Slack, Discord or any web address. See [Integrations](./integrations) |
| **Templates** and **Task templates** | Project and task templates. See [Templates](./templates) |
| **Time Off** | Request time off, and (for owners and admins) approve the team's requests. See [Approvals](./approvals#time-off) |
| **Time Tracking** | Download the desktop tracker. See [Desktop time tracker](./time-tracker-app) |
| **Audit Log** | A record of sensitive actions, such as role and SSO changes |
| **Import & export** | Bring work in from ClickUp, Jira, Trello, Asana, Monday.com or CSV, and export the workspace. See [Import from ClickUp](./import-from-clickup) |
| **Billing** or **Plan & usage** | Your plan, when your server uses paid plans. Only the owner sees **Billing** |

### Instance settings

The **Instance** group (**Health**, **Settings**, **Backups**, **Upgrade**, **Logs**, **AI providers** and **Stats**) runs the whole AlianHub server, not one workspace. It shows only to the account that set the server up. See [The Instance console](/admin/instance-console).

## Related

- [Connectors](./connectors)
- [Notifications](./notifications)
- [People and roles](./people-and-roles)
- [Integrations](./integrations)
- [Admin guide](/admin/)
