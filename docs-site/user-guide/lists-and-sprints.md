# Folders, lists and sprints

Inside a project, tasks sit in **lists**. Lists can be grouped in **folders**, and any list can run as a **sprint**: a fixed stretch of time with a start, an end and a goal. This page shows how to make, rename, move, archive and delete each one, how to run a sprint from start to finish, and how tasks belong to lists.

## How it fits together

| Thing | Holds | Notes |
|---|---|---|
| Project | Folders and lists | A new project starts with one list called "List" |
| Folder | Lists, and subfolders | Optional. A folder can hold one level of subfolders. |
| List | Tasks | Every task lives in exactly one list, its home |
| Sprint | Tasks | A list with dates and a goal. You start it and complete it. |

You see the folders and lists in the **project tree** on the left of the project. Select a list to show its tasks in the current view. Each row shows how many tasks the list holds.

## Lists

### Make a list

1. Open the project.
2. Select **New**, then **New list**.
3. Type a name of at least 3 characters and save.

To make a list inside a folder, open the folder's menu and choose **New list**. The list is made in that folder.

### The list menu

Point at a list in the tree, or at a list's header in the List view, and open its three dots menu. You see only the items your role allows.

| Item | What it does |
|---|---|
| **Rename** | Type the new name. Press Enter to save, Esc to cancel. At least 3 characters. |
| **Copy link** | Copies a link that opens this list |
| **Move to folder…** | Choose where the list goes: a folder, or **Top level of the project** |
| **Count toward a goal…** | Links the list to one of your goals |
| **Make it a sprint** | Gives the list a start, an end and a goal. See "Sprints" below. |
| **Start sprint**, **Complete sprint**, **Sprint settings**, **Make it a plain list** | Shown once the list is a sprint |
| **Archive** | Hides the list and its tasks |
| **Restore** | Brings back an archived list |
| **Delete** | Moves the list and its tasks to the Trash |

### The list header

In the List view, each list has a header with its name and three totals for the whole list, subtasks included:

| Total | What it counts |
|---|---|
| **Planned** | Hours planned across every task in the list |
| **Logged** | Hours logged across every task in the list |
| **Overdue** | How far the list is on course to run past its plan. Finished tasks count what they actually logged; unfinished ones count their plan, or the time already spent if that is more. |

### Archive, restore and delete a list

- **Archive**: "Its tasks are archived with it." To get it back, open **More** in the project, choose **Show Archive**, and select **Restore** on the list.
- **Delete**: "The list and its tasks move to the trash." Restore it from **More**, then **Trash**, on the **Lists** tab.

### Private lists

A list can be shared with **Everyone** on the project, or be **Private** to the people and teams you pick, even inside a public project. Use **Share With** on the list's header. See [People and roles](./people-and-roles) for who can do this and what it hides.

## Folders

### Make a folder

1. Select **New**, then **New folder**.
2. Type a name of at least 3 characters and save.

To make a subfolder, open a folder's menu and choose **New subfolder**. A subfolder cannot hold another subfolder.

### The folder menu

| Item | What it does |
|---|---|
| **New list** | Makes a list in this folder |
| **New subfolder** | Makes a folder inside this one (one level only) |
| **Rename** | Changes the name |
| **Move folder** | Choose where the folder goes, such as **Top level of the project** |
| **Archive** | Archives the folder with its subfolders, lists and their tasks |
| **Delete** | Moves the folder with its subfolders, lists and their tasks to the Trash |

Before you archive or delete, the window tells you what goes with the folder, such as "2 lists and their tasks will be archived with it." You can restore the folder later: an archived one from the archived items, a deleted one from the Trash.

## Sprints

A sprint is a list run for a fixed time. It has a goal, a start date and an end date. You start it when the work begins, and complete it when the time is up. Unfinished work then moves on.

### Make a list a sprint

1. Open the list's menu and choose **Make it a sprint**.
2. Turn on **Run this list as a sprint**.
3. Type a **Sprint goal**: what the sprint is for.
4. Pick a **Start date**.
5. Choose a **Duration**: **1 week**, **2 weeks**, **3 weeks**, **4 weeks**, or **Custom** to pick your own **End date**.
6. Select **Save**.

A sprint needs both a start date and an end date, and the end must be after the start. **Sprint settings** in the same menu changes them later. While a sprint has not started, **Make it a plain list** clears its sprint dates. Its tasks stay where they are.

### Plan a sprint

The **Backlog** view shows the work still to be planned on the left and the project's open sprints on the right. To open it, select **Add View** at the end of the project tabs and add **Backlog**.

1. Select **New sprint**. The name and dates are filled in for you. Change them if you want, then select **Create sprint**.
2. Drag tasks from the backlog into the sprint. Tick several tasks to drag them together.
3. Watch the totals at the top of the sprint: tasks, points and time. Once the project has completed sprints, the points your team usually finishes are shown beside them. A sprint with dates also shows whether its work [fits the team's time](#check-that-a-sprint-fits).
4. Open the sprint's menu and choose **Start sprint**.

Good to know:

- To plan without dragging, use the arrows button on a task and choose where it goes, or **Top** and **Bottom** to change its order.
- **Undo** puts moved tasks back for a few seconds after a move.
- Type in **Add a task** at the bottom of a section and press Enter to add a task there.
- Select a task's points to change them.
- Search and filters act on the backlog only. Clear them to change its order.
- If your project keeps its work in another list, choose that list beside the word **Backlog**.
- A task dropped into a sprint that has already started counts as "Added after start". A completed sprint takes no more tasks.
- Finished tasks are not shown in the backlog.

### What state a sprint is in

| State | Meaning |
|---|---|
| **Planned** | Made, not yet started |
| **Active** | Started, and the end date has not passed. Shows the days left. |
| **Overdue** | Started, and past its end date. Shows the days over. |
| **Closed** | Completed |

### Start a sprint

Open the list's menu and choose **Start sprint**. The tasks in it at that moment are its commitment. Tasks added later count as "Added after start" in the sprint report.

If someone has more work than time, AlianHub tells you who before the sprint starts. Choose **Review capacity** to look at it, or **Start anyway**. It never stops you from starting.

### Check that a sprint fits

A planned or running sprint with dates shows whether its work fits the team's time, beside its dates at the top of the page, on its line when a folder or project shows several lists, and on its card in the **Backlog** view: "139h of 144h" and "1 person over". Select it to open the capacity panel.

| In the panel | What it tells you |
|---|---|
| **Team** | The hours of work in the sprint, and the hours the team has |
| One row per person, the most overloaded first | Their assigned and available hours, the days they are away, and whether they are over, full or free |
| **Not assigned** | Work nobody has yet. It counts in the team's total |
| **without an estimate** | Tasks the figures say nothing about |

Open a person's row to see their tasks. Select a task to open it.

How it is counted:

- **Available** is the person's working days in the sprint, times their hours a day, less their approved time off.
- **Assigned** is their share of the estimates of the tasks in the sprint, finished ones included. A task with several people is split by the hours each has planned on it, or equally.
- A parent task counts only what is above the sum of its subtasks, so no work is counted twice.

If you run sprints, you can change the team under a sprint that is not completed:

- **Add a person** puts someone on the team who has no work in the sprint yet. **Remove** takes them off again.
- **Hours a day** sets what a person gives to this sprint, from 0 to 24. Use it when someone works on two projects. It changes this sprint only. The next sprint made when you complete this one keeps it.

You see your own row. People who run sprints, and people whose Workload permission is Everyone, see the whole team. Only owners, admins and the person themselves see that an absence is time off; everyone else sees "unavailable".

The sprint report keeps the capacity as it was when the sprint started, for the people who can see the team in the panel.

### Complete a sprint

1. Open the list's menu and choose **Complete sprint**.
2. The window shows the tasks that are **Completed**, **Not completed** and **Added after start**.
3. Under **Where should the unfinished work go?**, choose:
   - the next sprint, by name,
   - **A new sprint**, which runs for the dates shown, or
   - **The backlog**.
4. Confirm. The sprint closes.

If everything is done, the window says "Everything in this sprint is done. Nothing needs moving."

Good to know:

- Subtasks move with their parent task.
- An unfinished subtask whose parent is already done stays in the sprint. Finish it, or reopen the parent, before completing the sprint.
- A closed sprint cannot be started again or turned back into a plain list.

### Sprint reports

Open **More**, then **Reports**, then the **Sprint** tab, and choose a sprint. It shows what was **Committed**, **Completed**, **Unfinished** and **Scope added**, in points or tasks. A sprint that was never started has no commitment to measure against. The **Burn-down** under the project's **More** menu shows the same list over time. See [Reports and dashboards](./reports).

## How tasks belong to lists

- A task lives in one list, its **home**. Its home decides who can see it.
- A top-level task can also be **added to another list**, up to 10 other lists, even in another project. Open the task, find **Lists** in its details, and choose **Add to another list**. The task stays where it lives. Only people who can open its own project see it in the other list.
- To move a task to another list for good, use **Move** in the task's menu, or the **List** button on the bulk bar (see [Tasks](./tasks)).
- A subtask always shows under its parent. It cannot be added to another list on its own.
- A task cannot be added as an extra to a sprint, a backlog, a personal list, or a list in a closed or archived project.

## Related

- [Projects](./projects)
- [Tasks](./tasks)
- [Views, filters and saved views](./views/)
- [Reports and dashboards](./reports)
