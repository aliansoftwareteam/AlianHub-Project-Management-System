# Epics

An epic groups every task of one large piece of work, such as "Checkout redesign", and shows how far it has come. Its tasks can sit in any list of the project. A task is in one epic or in none.

Epics belong to a project. Whoever can open the project can see its epics. People who can create tasks in the project can also create, change, archive and delete epics.

## Open the Epics view

Select **Add View** at the end of the project's tabs and choose **Epics**. The **Epics** item in the toolbar's More menu opens the same view.

The view lists every epic with its colour, name, status, priority, owner, dates, a progress bar and its task count. Progress counts the tasks you can see: a task in a list that is hidden from you is not counted.

- **Search epics** finds an epic by name.
- **Filter by status** and **Filter by owner** narrow the list.
- **Sort epics** orders it by **Manual order**, **Name**, **Progress**, **Due date** or **Newest first**. In manual order, drag an epic by its handle, or focus the handle and press the up and down arrow keys.
- **Show archived epics** switches to the archived ones.
- **List** and **Timeline** switch between the rows and a time line. The time line shows a bar from each epic's start date to its due date and a line for today. Epics with no dates are listed beside it under **No dates**. **Weeks** and **Months** change how much time fits on the screen.
- On the time line, drag a bar to move the epic, or drag one end to change only that date. With the keyboard, the left and right arrow keys move the selected bar by a day, and with Shift they change the due date. Archived epics, and people who can only view the project, cannot drag.

Your search, filters and sort are remembered on this device.

## Create and change an epic

Type a name in **Name a new epic and press Enter** at the top of the list.

To change an epic, open the ⋯ menu on its row and select **Edit**. You can change the name, colour, priority, owner, start date and due date. Change the status right in the row: **Open**, **In progress**, **Done** or **Cancelled**. The owner must be someone who can open the project.

Everyone who has the project open sees a new or changed epic within a second, without reloading.

## Put tasks in an epic

- **From the task.** Open the task and select **Add to epic** beside **Epics**. To take it out, open the same menu and select **Remove from epic**.
- **From the epic.** Open the epic and select **Add existing tasks** (see below).
- **Many at once.** In List, Board or Table, select the tasks and choose **Set epic** in the bar that appears. Pick an epic, or **No epic** to take them out. Up to 200 tasks at a time.
- **By dragging.** Group the List or the Board by epic and drag a task to another epic's group.

A task and its epic must be in the same project. A task that is moved or copied into another project leaves its epic. A copy made in the same project stays in it.

The task's **History** says who changed its epic, from which one and to which. Deleting an epic is written there too.

## Open one epic

Select an epic's name to open its page. The address of the page holds the epic, so you can share it or reload it. **Back to epics**, or the browser's Back button, returns to the list.

The top of the page shows the name, status, priority, owner and dates. Select **Edit** to change them. The ⋯ menu holds **Archive** or **Restore**, and **Delete**.

### Tasks

The tasks of the epic are listed newest first, 50 at a time; **Load more** brings the next 50. Each row shows the task's key and name, status, assignees, due date and list. A due date in red is overdue.

- Select a task to open it. When you close it, the page shows what you changed.
- **Add existing tasks** searches the project's tasks by name or key. Tasks already in this epic are left out, and a task in another epic says which one. **Add** moves it into this epic.
- The × at the end of a row removes the task from the epic. The task itself stays.
- **Open in List view** opens the project's List with a filter on this epic.

### Summary

The side of the page shows the progress and two counts:

- **Overdue**: open tasks whose due date is before today. "Today" follows the time zone in your profile.
- **Blocked**: open tasks that another task blocks.

Below them, **Status**, **Assignee** and **Tag** break the tasks down. A task with two assignees or two tags is counted under each, so those rows can add up to more than the total. Tasks with nobody on them are under **Unassigned**, and tasks with no tag under **No tag**.

Select a count or a row to show only those tasks in the list. Select it again, or the × on **Showing**, to show all of them.

### Members, links and description

- **Members** are the people involved in the epic. Select **Edit members** to choose them. Members are for display only: they change neither who can see the epic nor who is notified. An epic holds up to 50 members.
- **Links** point to a spec, a design or anything else on the web. Enter an address that starts with `http://` or `https://`, add a title if you like, and select **Add link**. An epic holds up to 50 links.
- **Description** says what the epic is about. Select **Edit description** to write it.

## Filter, group and show tasks by epic

- **Filter.** In the filter of List, Board or Table, choose **Epic**, then one or more epics, or **No epic**. "Is" keeps the tasks in those epics; "Is Not" keeps the others. The filter is saved with a saved view like any other (see [Views, filters and saved views](views.md)).
- **Column.** In List and Table, turn on the **Epic** column in the Columns menu. It shows each task's epic with its colour. Select it to open that epic.
- **Group.** In List, Board and Table, choose **Epic** under **Group by**. There is a group for every epic and one for **No epic**. An archived epic has a group while it still holds tasks, but takes no new ones.

## When you duplicate a project

The copy gets its own epics, and each copied task stays in its epic. Archived epics are left behind, and their tasks are copied without an epic. The epics' dates come along when you copy **Dates**, and their owner and members when you copy **Assignees of the tasks**.

## Archive, restore and delete

Archive a finished epic to keep the list short. Only a **Done** or **Cancelled** epic can be archived.

- An archived epic cannot be changed, and it is no longer offered when you put a task in an epic. Its tasks stay in it and still show its name.
- **Show archived epics** lists the archived ones. **Restore** in the ⋯ menu brings one back with the status it had.

**Delete** asks first and tells you how many tasks the epic has. Those tasks stay in the project and leave the epic. A deleted epic cannot be restored.

## What epics cannot do

- Put a task in more than one epic.

## Good to know

- An address that points to a deleted epic, or to an epic of a project you cannot open, shows "This epic is not here".
- AI agents can create and change epics, add links and put tasks in an epic. They cannot delete an epic or remove a link.
