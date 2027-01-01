# AlianHub Agents on your computer

AlianHub Agents is a small Windows app that gives you a team of AI helpers: one lead and a few helpers. They work on your own computer with the Claude plan you already pay for, and they do the jobs you give them in AlianHub. They ask you before they change anything in AlianHub, until you say otherwise.

This page takes you from installing the app to your first finished job. It takes about 15 minutes.

## Install the app

1. Open the **AlianHub Agents** installer.
2. It installs for you alone. You don't need to be an administrator.
3. The app opens. Your team is asleep. Press **Wake them up**.

From then on the app starts with Windows and sits by the clock. You can switch that off in **Settings**.

## Connect three things

The app needs three things from you, once. It remembers how far you got, so you can close it and carry on later.

1. **AlianHub.** Type your AlianHub address, for example `acme.example.com`, and press **Sign in**. Your web browser opens. Sign in there as usual. The app then adds this computer to your AlianHub.
2. **Your AI plan.** Press **Sign in to Claude**. Claude's own sign-in page opens, so AlianHub never sees your password. If Claude isn't on this computer yet, the app offers to install it with Anthropic's own installer, and asks you first.
3. **A folder.** Your agents can only open what is inside this folder. Keep the suggested one with **Use this folder**, or press **Change** to pick another.

::: tip Try them out first
Before you give them real work, press **Give them a try-out job**. They answer a sample note from a made-up client, in a folder of its own. No real task, client or file is touched, and nothing goes to AlianHub.
:::

## Make a team

1. Press **New team**.
2. Say what the team should do, in your own words. For example: "Answer my client emails and plan the work they ask for".
3. Press **Build the team**. The app suggests a lead and helpers. Rename or remove any of them.
4. Press **Save the team**. It is kept in AlianHub. If it has new agents, an admin may need to approve them first.

To give the team a job, type it in **What do you need done?** on the team page, or give a task to one of its agents in AlianHub.

## What wakes them up

Open **Wake-ups** to see what starts a job:

- you give an agent a task in AlianHub;
- someone @mentions an agent in a comment;
- you write to them in the app.

A client email, a set time and the end of a meeting show **Later**. They come in a later version.

## Say yes

When an agent wants to change something in AlianHub, it asks you first.

- The question shows in the app's **Inbox**, in AlianHub's Inbox, and as a Windows message.
- Answer with **Yes**, **Change it** or **No**. Answer in one place and the question closes everywhere.
- In **Quiet hours** (20:00 to 09:00 unless you change them) there is no sound and no pop-up. They still work, and the questions wait for you.
- When your computer is locked, the Windows message shows no client text.

You can also press **Ctrl, Shift and Space** in any program to ask your team something. Change the keys in **Settings**. If another program already uses them, the app says so.

## When a job is done

The app shows what they made, where it is, and which agent did what.

- **Open** opens a file they made. Only files in your agents' folder open.
- **Open in AlianHub** opens the task with their answer.
- **See it again** plays the job again from this computer, without using your plan.
- **Teach them for next time** keeps a rule for the project, like "Always offer the client a call". Every later job in that project follows it. Press **Forget** to remove it.

**Today** shows how many jobs each agent finished in the last 7 days.

## Pause or stop

- **Pause everyone** stops all agents where they are. **Carry on** picks up where they left off.
- **Stop this job** ends one job. Files it made or changed stay in your folder.
- Before an agent changes a file, a copy is kept for 30 days. Find it under **Earlier versions** in **Settings** and press **Put back**.

## What leaves your computer

- What an agent reads goes to Anthropic's Claude, so it can think about it. Files it doesn't open stay on your computer.
- AlianHub gets how the job is going, the questions for you, the changes agents make there and the final answer, which goes on the task.
- Live steps, notes and files stay on your computer, unless you share them yourself.
- Your AlianHub sign-in is locked by Windows for your own Windows account.
- Your passwords are never shown to an agent.

## Remove a computer

On the computer itself:

1. Open **Settings** and press **Sign out**.
2. Tick **Delete this PC’s records** to also remove the app's own records of past jobs from this computer. Files in your agents' folder stay.
3. To remove the app itself, use **Apps** in Windows Settings.

From AlianHub, for example for a computer you no longer have:

1. Open the settings of one of your agents and go to **Limits & schedule**.
2. Under **Runs on my computer**, **Your computers** lists each of your computers, when it was last seen and its app version.
3. Press **Remove** next to the computer, and confirm. It is signed out and gets no more jobs. A job it is working on stops. Jobs waiting for it stay for your other computers, except a **Change it** job waiting for that computer, which ends.

If your access is removed in AlianHub, for example when you leave the company, every computer of yours stops working for AlianHub at once and goes back to sign-in.

## Good to know

- The app runs on Windows. ChatGPT comes after Claude.
- Agents have no command line and no web access. They work only inside their folder, in AlianHub, and with the apps you connected in AlianHub and allowed for them under **Connectors**.
- When your Claude plan is used up, they rest and carry on by themselves when it is back.
- An owner or admin can stop this for the whole workspace: open **AI**, **Setup**, **Accounts**, and under **Modes this workspace permits** untick **Personal CLI account**. No new job then starts on anyone's computer until it is ticked again. The app says so, and jobs that wait stay in the list.

## Related

- [Connect your AI](./connect)
- [Approve in the Inbox](./approve-in-the-inbox)
- [Limits, and pausing agents](./limits-and-pause)
- [What the AI can see](./what-it-sees)
