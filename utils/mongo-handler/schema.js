const mongoose = require('mongoose');
const { objectIdIfHex } = require('./objectIdKeys');
const { listPlacement } = require('./listPlacement');

/* A Mixed path's required check lets '' through, where the String path it replaced refused it. */
const notEmpty = { validator: (value) => value !== '', message: 'Path `{PATH}` is required.' };

const schema = {
    tasks: {
        // Set only by scripts/demo; demo:unseed deletes nothing without it.
        demo: { type: Boolean, required: false },
        // Written by the importers alone (Modules/Importers): the import job that created the task, and the id its
        // source gave it. No client body sets either, and a copy of the task carries neither.
        importJobId: { type: mongoose.Schema.Types.ObjectId, required: false },
        importSourceId: { type: String, required: false },
        "legacyId": {
            type: String,
            required: false
        },
        'TaskName': {
            type: String,
            required: true,
        },
        'TaskKey': {
            type: String,
            required: true,
        },
        'AssigneeUserId': {
            type: Array,
            default: [],
            required: false,
        },
        'watchers': {
            type: Array,
            default: [],
            required: false,
        },
        'DueDate': {
            type: Date,
            required: false,
        },
        'dueDateDeadLine': {
            type: Array,
            default: [],
            required: false,
        },
        'TaskType': {
            type: String,
            required: true,
        },
        'TaskTypeKey': {
            type: Number,
            required: true,
        },
        'ParentTaskId': {
            type: String,
            required: false,
        },
        // The chain of parents above the task, root first; empty or missing on a top-level task.
        // Derived from ParentTaskId by Modules/Tasks/helpers/taskTree.js, never taken from a client.
        'ancestors': {
            type: [String],
            required: false,
        },
        // The task whose archive or delete carried this row with it; a restore of that task brings
        // back the rows that name it. Written only by the cascade in Modules/Tasks/helpers/taskTree.js.
        'cascadedBy': {
            type: String,
            required: false,
        },
        // The other lists the task also shows in; its home stays ProjectID and sprintId, and the home alone
        // decides who reads it. Written only by Modules/Tasks/helpers/taskExtraLists.js, never taken from a client.
        'extraLists': {
            type: [{
                _id: false,
                projectId: { type: mongoose.Schema.Types.ObjectId, required: true },
                sprintId: { type: mongoose.Schema.Types.ObjectId, required: true },
                addedBy: { type: String, required: false },
                addedAt: { type: Date, required: false },
            }],
            default: undefined,
            required: false,
        },
        'ProjectID': {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
        },
        'CompanyId': {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
        },
        'status': {
            type: Object,
            required: true,
        },
        'isParentTask': {
            type: Boolean,
            required: true,
        },
        'Task_Leader': {
            type: String,
            required: true,
        },
        'sprintArray': {
            type: Object,
            required: true,
            set: listPlacement,
        },
        'Task_Priority': {
            type: String,
            required: true,
        },
        'deletedStatusKey': {
            type: Number,
            required: true,
        },
        'sprintId': {
            type:  mongoose.Schema.Types.ObjectId,
            required: true,
        },
        'groupByAssigneeIndex': {
            type: Number,
            required: false,
        },
        'groupByPriorityIndex': {
            type: Number,
            required: false,
        },
        'groupByDueDateIndex': {
            type: Number,
            required: false,
        },
        'groupByStatusIndex': {
            type: Number,
            required: false,
        },
        // The task's place in its list on the planning screen (Modules/Sprints/planning.js); one without it comes last.
        planIndex: { type: Number, required: false },
        'queueListArray': {
            type: Array,
            required: false,
        },
        'attachments': {
            type: Array,
            required: false,
        },
        // Task-to-task links: [{ taskId: ObjectId, type: 'blocks'|'blocked_by'|
        // 'duplicates'|'duplicated_by'|'relates_to', createdBy, createdAt }] —
        // written only by Modules/Tasks/helpers/taskMongo/relations.js
        'relations': {
            type: Array,
            default: [],
            required: false,
        },
        // Emoji reactions: [{ emoji, userId, createdAt }], one entry per
        // user+emoji — written only by Modules/Reactions/controller.js
        'reactions': {
            type: Array,
            default: [],
            required: false,
        },
        // Optional epic membership — managed by Modules/Epics
        'epicId': {
            type: mongoose.Schema.Types.ObjectId,
            required: false,
        },
        'checklistArray': {
            type: Array,
            required: false,
        },
        'tagsArray': {
            type: Array,
            required: false,
        },
        'favouriteTasks': {
            type: Array,
            required: false,
        },
        'subTasks': {
            type: Number,
            required: false,
        },
        // The due date task.due_date_passed last fired for (Modules/Automations/engine/dueDateTrigger).
        dueDatePassedFor: { type: Date, required: false },
        // True while task.subtasks_all_done has fired and no subtask has been open since (Modules/Automations/engine/subtaskTrigger).
        subtasksAllDone: { type: Boolean, required: false },
        'rawDescription': {
            type: String,
            required: false,
        },
        'description': {
            type: String,
            required: false,
        },
        'statusType': {
            type: String,
            required: true,
        },
        'startDate': {
            type: Date,
            required: false,
        },
        'statusKey': {
            type: Number,
            required: true,
        },
        'updateToken':{
            type: Object,
            required: false,
        },
        'islocalSnapStop':{
            type: Boolean,
            required: false,
        },
        'folderObjId': {
            type: mongoose.Schema.Types.ObjectId,
            required: false,
        },
        // Provenance of Done — written only by Modules/Tasks/helpers/completion.js:
        // { workBy: [{ actorId, actorType, agentId?, viaAccount, hours }],
        //   checkedBy: { actorId, actorType:'human', at } | null,
        //   closedBy:  { actorId, actorType:'human', at, viaAgent? } | null,
        //   badge: 'HUMAN'|'AGENT'|'MIXED'|'UNCHECKED'|null, reopenCount }
        'completion': {
            type: Object,
            required: false,
        },
        // External links (PR, branch, doc, url) attached through task.link:
        // [{ url, kind, label, addedBy, actorType, agentId?, addedAt }]
        'links': {
            type: Array,
            default: [],
            required: false,
        },
        descriptionBlock: {
            type : Object,
            required: false
        },
        customField: {
            type: Object,
            required: false
        },
        // Per AI custom field: when and by whom it was last filled by AI, and the hash of the task parts it read;
        // `failed: { at, reason, trigger }` when a later answer did not fit and was not stored.
        aiFieldFills: {
            type: Object,
            required: false
        },
        lastMessage: {
            type: Date,
            required:false
        },
        message: {
            type: String,
            required: false
        },
        // Marks this task as a one-to-one main-chat conversation (a task in the
        // hidden `default` chat project) rather than a normal task.
        //
        // This schema is built with `strict: true` (P1-SEC-11, see
        // createSchema.js), so an UNDECLARED field is silently dropped on save.
        // `mainChat` was set by the chat creator but never declared here, so it
        // never persisted — and the one-to-one list filters on exactly this flag
        // (`{ mainChat: true, AssigneeUserId }` in Modules/MainChats/controller.js
        // setChats). The conversation therefore worked in-session but vanished
        // from the list on reload. Channels were unaffected because they are
        // sprints, not tasks. Declaring it makes the flag stick.
        mainChat: {
            type: Boolean,
            required: false
        },
        // Set on the tasks that went to the trash with their project, so a task trashed on its own stays there when the project is restored.
        trashedWithProject: { type: Boolean, required: false },
        // A mainChat conversation with an agent (Modules/Agents/chatAgents); its one assignee is the person.
        agentId: { type: String, required: false },
        agentName: { type: String, required: false },
        totalEstimatedTime:{
            type: Number,
            required: false
        },
        remainingHours:{
            type: Number,
            required: false
        },
        // AHE — set true when a task's estimate is RE-updated (changed after it was
        // first set). Surfaced in the Project Timesheet so a TL sees which tasks had
        // their estimate changed. Permanent for now; a manual clear will be added later.
        estimateChangedFlag: {
            type: Boolean,
            default: false,
            required: false
        },
        points: {
            type: Number,
            default: null,
            required: false
        },
        flagged: { type: Boolean, default: false, required: false },
        flagReason: { type: String, required: false },
        flaggedBy: { type: String, required: false },
        flaggedAt: { type: Date, required: false },
        // { kind: email | form | webhook, ref } — set by the inbound path that created the task; an agent run on it is tainted
        origin: { type: Object, required: false },
    },
    timesheet: {
        LogDescription: {
            type: String,
            required: true,
        },
        LogEndTime: {
            type: Number,
            required: true,
        },
        LogStartTime: {
            type: Number,
            required: true,
        },
        LogTimeDuration: {
            type: Number,
            required: true,
        },
        Loggeduser: {
            type: String,
            required: true,
        },
        ProjectId: {
            type: mongoose.Schema.Types.Mixed,
            required: true,
            set: objectIdIfHex,
        },
        TicketID: {
            type: String,
            required: true,
        },
        logAddType: {
            type: Number,
            required: false,
        },
        trackShots: {
            type: Array,
            default: [],
            required: false,
        },
        startTimeTracker: {
            type: Number,
            required: false,
        },
        billable: {
            type: Boolean,
            default: true,
            required: false,
        },
        actorType: {
            type: String,
            required: false,
        },
        agentId: {
            type: String,
            required: false,
        },
        viaAccount: {
            type: String,
            required: false,
        },
        runId: {
            type: String,
            required: false,
        },
    },
    history: {
        Key: {
            type: String,
            required: true,
        },
        Message: {
            type: String,
            required: true,
        },
        ProjectId: {
            type: mongoose.Schema.Types.Mixed,
            required: true,
            validate: notEmpty,
            set: objectIdIfHex,
        },
        TaskId: {
            type: String,
            required: false,
        },
        Type: {
            type: String,
            required: true,
        },
        UserId: {
            type: String,
            required: true,
        },
        // Only on a change an agent made (Modules/Agents/actingAgent): UserId stays the person, so every
        // reader that filters by person still finds the row. A person's own change has none of the three.
        actorType: { type: String, required: false },
        agentName: { type: String, required: false },
        actedFor: { type: String, required: false },
        // BUG-046 / #100: createdAt/updatedAt are populated by Mongoose
        // (`timestamps: true` on historySchema). Keep the field
        // declarations so older code paths that still reference the
        // shape don't break, but drop `required: true` — Mongoose
        // sets them on `.save()` automatically; requiring them on every
        // update would reject legacy docs that lacked them.
        createdAt: {
            type: Date,
        },
        updatedAt: {
            type: Date,
        },
    },
    userId: {
        userId: {
            type: String,
            required: true
        },
    },
    // Per-user recently-visited entities (one doc per user+entity, upserted
    // on every visit) — written only by Modules/RecentVisits/controller.js
    recentVisits: {
        userId: {
            type: String,
            required: true,
        },
        entityType: {
            type: String,
            required: true,
        },
        entityId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
        },
        visitedAt: {
            type: Date,
            required: true,
        },
    },
    // Personal API tokens (hashed at rest; prefix shown for identification)
    // — managed by Modules/ApiTokens
    apiTokens: {
        name: { type: String, required: true },
        tokenHash: { type: String, required: true },
        prefix: { type: String, required: true },
        scopes: { type: Array, default: [], required: false },
        userId: { type: String, required: true },
        active: { type: Boolean, default: true, required: false },
        expiresAt: { type: Date, required: false },
        lastUsedAt: { type: Date, required: false },
        // 'user' (a script acting as the person) or 'agent' (a CLI/coding agent —
        // the action registry applies). Absent means 'user'.
        kind: { type: String, required: false },
        agentId: { type: String, required: false },
        // { mode: 'workspace'|'personal'|'local', provider, linkedAt, label }
        agentAccount: { type: Object, required: false },
        // Contractor narrowing: when set, tasks.next / tasks.search stay inside these projects.
        projectIds: { type: Array, default: [], required: false },
        // What the token was created to do beyond its scopes (Modules/Mcp/manageFlag.js); never changed afterwards.
        grants: { type: Array, default: [], required: false },
        // When the secret in use was issued by a renewal; the lifetime is counted from here.
        renewedAt: { type: Date, required: false },
        // Set when the owner was told the token is about to end, so they are told once; a renewal clears it.
        expiryNoticeAt: { type: Date, required: false },
        // A run pass (Modules/Agents/runPasses.js): refused once this run is no longer open. The PC it was made for names its actions.
        runId: { type: String, required: false },
        computerId: { type: String, required: false },
        computerName: { type: String, required: false },
        allowedActions: { type: Array, default: undefined, required: false },
    },
    // Per-call audit of token-authenticated API requests
    apiActivityLogs: {
        // An MCP call made with an OAuth access token has no personal token: it names the client and grant instead.
        tokenId: { type: mongoose.Schema.Types.ObjectId, required() { return !this.clientId; } },
        clientId: { type: String, required: false },
        grantId: { type: String, required: false },
        userId: { type: String, required: false },
        method: { type: String, required: true },
        path: { type: String, required: true },
        statusCode: { type: Number, required: false },
        durationMs: { type: Number, required: false },
        ip: { type: String, required: false },
        tool: { type: String, required: false },
        agentId: { type: String, required: false },
        runId: { type: String, required: false },
        computerId: { type: String, required: false },
    },
    // Async export jobs — managed by Modules/ExportJobs
    exportJobs: {
        userId: { type: String, required: true },
        type: { type: String, required: true },
        format: { type: String, required: true },
        filters: { type: Object, required: false },
        status: { type: String, required: true },
        fileName: { type: String, required: false },
        filePath: { type: String, required: false },
        total: { type: Number, required: false },
        processed: { type: Number, required: false },
        error: { type: String, required: false },
    },
    // Async import jobs (jira first) — managed by Modules/Importers
    importJobs: {
        userId: { type: String, required: true },
        source: { type: String, required: true },
        projectId: { type: mongoose.Schema.Types.ObjectId, required: true },
        sprintId: { type: mongoose.Schema.Types.ObjectId, required: false },
        status: { type: String, required: true },
        total: { type: Number, required: false },
        processed: { type: Number, required: false },
        created: { type: Number, required: false },
        errorList: { type: Array, default: [], required: false },
        mapping: { type: Object, required: false },
        fileName: { type: String, required: false },
        updated: { type: Number, required: false },
        undoneAt: { type: Date, required: false },
        undoneBy: { type: String, required: false },
    },
    aiFieldJobs: {
        userId: { type: String, required: true },
        fieldId: { type: String, required: true },
        taskIds: { type: Array, default: [], required: false },
        proposalIds: { type: Array, default: [], required: false },
        status: { type: String, required: true },
        total: { type: Number, default: 0, required: false },
        processed: { type: Number, default: 0, required: false },
        filled: { type: Number, default: 0, required: false },
        skipped: { type: Number, default: 0, required: false },
        failed: { type: Number, default: 0, required: false },
        stopReason: { type: String, default: '', required: false },
        startedAt: { type: Date, required: false },
        finishedAt: { type: Date, required: false },
    },
    // Epics: a grouping layer above tasks with progress roll-up
    epics: {
        name: { type: String, required: true },
        description: { type: String, required: false },
        ProjectID: { type: mongoose.Schema.Types.ObjectId, required: true },
        color: { type: String, required: false },
        status: { type: String, required: false },
        priority: { type: String, required: false },
        ownerUserId: { type: String, required: false },
        startDate: { type: Date, required: false },
        dueDate: { type: Date, required: false },
        createdBy: { type: String, required: false },
        taskCount: { type: Number, default: 0, required: false },
        completedCount: { type: Number, default: 0, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
        memberIds: { type: [String], default: [] },
        links: { type: Array, default: [] },
        sortIndex: { type: Number, required: false },
        archivedAt: { type: Date, required: false },
        archivedBy: { type: String, required: false },
        tasksAllDone: { type: Boolean, required: false },
    },
    // Recurring task definitions — managed by Modules/RecurringTasks, instantiated by the cron / run-due endpoint
    recurringTasks: {
        name: { type: String, required: true },
        ProjectID: { type: mongoose.Schema.Types.ObjectId, required: true },
        sprintId: { type: String, required: false },
        enabled: { type: Boolean, default: true },
        freq: { type: String, required: true },
        interval: { type: Number, default: 1 },
        byweekday: { type: Array, default: [] },
        monthday: { type: Number, required: false },
        runHour: { type: Number, default: 9 },
        skipIfOpen: { type: Boolean, default: false },
        missedPolicy: { type: String, required: false },
        until: { type: Date, required: false },
        maxRuns: { type: Number, required: false },
        sourceTaskId: { type: String, required: false },
        nextRunAt: { type: Date, required: false },
        lastRunAt: { type: Date, required: false },
        lastInstanceTaskId: { type: String, required: false },
        runCount: { type: Number, default: 0 },
        templateSnapshot: { type: Object, required: true },
        projectSnapshot: { type: Object, required: false },
        userSnapshot: { type: Object, required: false },
        sprintArray: { type: Object, required: false },
        createdBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0 },
    },
    // Task templates (Modules/TaskTemplates). Dates are day offsets from the day a template is applied;
    // checklist is [{ key, name, parentKey }] and subtasks [{ title, startOffsetDays, dueOffsetDays, assigneeIds }].
    task_templates: {
        name: { type: String, required: true },
        // 'project' | 'workspace'; a workspace template has no ProjectID.
        scope: { type: String, default: 'project', required: true },
        ProjectID: { type: mongoose.Schema.Types.ObjectId, default: null, required: false },
        defaultForProjects: { type: Array, default: [], required: false },
        sourceTaskId: { type: String, default: '', required: false },
        titlePattern: { type: String, default: '', required: false },
        rawDescription: { type: String, default: '', required: false },
        descriptionBlock: { type: Object, default: {}, required: false },
        TaskType: { type: String, default: '', required: false },
        TaskTypeKey: { type: Number, default: null, required: false },
        Task_Priority: { type: String, default: '', required: false },
        tagsArray: { type: Array, default: [], required: false },
        totalEstimatedTime: { type: Number, default: null, required: false },
        points: { type: Number, default: null, required: false },
        customField: { type: Object, default: {}, required: false },
        startOffsetDays: { type: Number, default: null, required: false },
        dueOffsetDays: { type: Number, default: null, required: false },
        checklist: { type: Array, default: [], required: false },
        subtasks: { type: Array, default: [], required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // View templates (Modules/ViewTemplates). viewType is the view's keyName; settings is what cleanViewSettings returns.
    view_templates: {
        name: { type: String, required: true },
        viewType: { type: String, required: true },
        settings: { type: Object, default: {}, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Project templates saved from a project (Modules/ProjectSnapshots). A `template` row is the template: `snapshot` holds the rows a
    // duplicate would write, under ids of their own, with dates as milliseconds from the project's start. Its tasks sit in `tasks` rows
    // of a few each that name it by templateId, so no one document grows with the project.
    project_snapshots: {
        kind: { type: String, required: true },
        name: { type: String, required: false },
        description: { type: String, default: '', required: false },
        everyone: { type: Boolean, default: false, required: false },
        sourcePrivate: { type: Boolean, default: false, required: false },
        include: { type: Object, default: {}, required: false },
        counts: { type: Object, default: {}, required: false },
        statuses: { type: Array, default: undefined, required: false },
        snapshot: { type: Object, required: false },
        templateId: { type: mongoose.Schema.Types.ObjectId, required: false },
        part: { type: Number, required: false },
        tasks: { type: Array, default: undefined, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // A person's saved views of the Everything page (Modules/Tasks/controller/everythingViews.js). userId is the
    // one person who can read or change the row; settings is what parseViewSettings returns.
    everything_views: {
        userId: { type: String, required: true },
        name: { type: String, required: true },
        settings: { type: Object, default: {}, required: false },
        isDefault: { type: Boolean, default: false, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Goals (Modules/Goals). Who may read a row is decided by visibility, ownerUserId and sharedWith
    // (helpers/goalAccess.js); revision is the guard every write names so two writers cannot overwrite each other.
    goals: {
        name: { type: String, required: true },
        description: { type: String, default: '', required: false },
        ownerUserId: { type: String, required: true },
        periodStart: { type: String, default: '', required: false },
        periodEnd: { type: String, default: '', required: false },
        visibility: { type: String, required: true },
        sharedWith: { type: [String], default: [], required: false },
        color: { type: String, default: '', required: false },
        progressPct: { type: Number, default: 0, required: false },
        reachedAt: { type: Date, default: null, required: false },
        notifiedAt: { type: Date, required: false },
        aiSummary: {
            text: { type: String, required: false },
            basis: { type: String, required: false },
            madeAt: { type: Date, required: false },
        },
        targets: {
            type: [{
                _id: false,
                id: { type: String, required: true },
                name: { type: String, required: true },
                kind: { type: String, required: true },
                weight: { type: Number, default: 1, required: false },
                progressPct: { type: Number, default: 0, required: false },
                reachedAt: { type: Date, default: null, required: false },
                notifiedAt: { type: Date, required: false },
                start: { type: Number, required: false },
                target: { type: Number, required: false },
                current: { type: Number, required: false },
                unit: { type: String, required: false },
                currencyCode: { type: String, required: false },
                done: { type: Boolean, required: false },
                updatedBy: { type: String, required: false },
                updatedAt: { type: Date, required: false },
                sources: {
                    sprintIds: { type: [String], default: undefined, required: false },
                    taskIds: { type: [String], default: undefined, required: false },
                },
                counted: {
                    done: { type: Number, required: false },
                    total: { type: Number, required: false },
                    at: { type: Date, required: false },
                    failedAt: { type: Date, required: false },
                    failedCode: { type: String, required: false },
                    skipped: {
                        sprintIds: { type: [String], default: undefined, required: false },
                        taskIds: { type: [String], default: undefined, required: false },
                    },
                },
                dirty: { type: Boolean, required: false },
            }],
            default: [],
            required: false,
        },
        revision: { type: Number, default: 0, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        // Written by the welcome project's seeder alone, with that project's id: removing the sample takes this goal and no goal a person made.
        sample: { type: Boolean, required: false },
        sampleProjectId: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // A list's whiteboard (Modules/Whiteboards). elements is what applyPatch returns: cards that name a task by id
    // and never carry its title. history holds the states earlier saves replaced, capped by MAX_SNAPSHOTS.
    whiteboards: {
        projectId: { type: mongoose.Schema.Types.ObjectId, required: true },
        sprintId: { type: mongoose.Schema.Types.ObjectId, required: true },
        elements: { type: Array, default: [], required: false },
        revision: { type: Number, default: 0, required: false },
        history: { type: Array, default: [], required: false },
        historyKeptAt: { type: Date, required: false },
        savedAt: { type: Date, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Personal reminders (COLLAB-03) — one-shot, per-user. A node-schedule cron
    // (every minute) fires any reminder whose reminderAt has passed and that
    // hasn't fired yet, delivering an in-app notification to userId. Managed by
    // Modules/Reminders. fired/firedAt make the firing idempotent.
    reminders: {
        userId: { type: String, required: true },
        companyId: { type: String, required: false },
        taskId: { type: mongoose.Schema.Types.ObjectId, required: false },
        projectId: { type: mongoose.Schema.Types.ObjectId, required: false },
        reminderText: { type: String, required: false },
        reminderAt: { type: Date, required: true },
        fired: { type: Boolean, default: false },
        firedAt: { type: Date, required: false },
        createdBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0 },
    },
    // Due-index for general reminders, stored in the GLOBAL database.
    //
    // Reminders themselves live in per-company databases, so finding what is due
    // would otherwise mean opening a connection to EVERY company every minute —
    // which pins one live connection per tenant and never lets them idle out.
    // This index holds one tiny pointer row per pending reminder, so the
    // scheduler reads the global DB once and only connects to the companies that
    // actually have work. Rows are removed when a reminder fires, completes or
    // is deleted. It is a derived cache: it can be rebuilt from the per-company
    // collections and never holds reminder content.
    general_reminder_queue: {
        companyId: { type: String, required: true },
        reminderId: { type: String, required: true },
        notifyAt: { type: Date, required: true },
    },
    // Standalone, general-purpose reminders — the header "Reminder" dialog.
    // Deliberately a separate collection from `reminders` above (which is the
    // task-scoped "Remind me" flow) because these are not tied to a task and
    // carry their own title, description, notify lead-time, attachments and
    // recipient. Managed by Modules/GeneralReminders.
    general_reminders: {
        title: { type: String, required: true },
        description: { type: String, required: false },
        // Who the reminder is for ("For me" = the creator).
        userId: { type: String, required: true },
        createdBy: { type: String, required: false },
        companyId: { type: String, required: false },
        remindAt: { type: Date, required: true },
        // Lead time in minutes before remindAt. 0 = on due date, -1 = don't notify.
        notifyBefore: { type: Number, default: 0 },
        // Denormalised firing moment (remindAt - notifyBefore) so the cron can use
        // a single indexed range query.
        notifyAt: { type: Date, required: false },
        // [{ name, url, extension, size }]
        attachments: { type: Array, default: [] },
        fired: { type: Boolean, default: false },
        firedAt: { type: Date, required: false },
        isDone: { type: Boolean, default: false },
        completedAt: { type: Date, required: false },
        deletedStatusKey: { type: Number, default: 0 },
    },
    // Personal notepad (COLLAB-06) — quick per-user notes, convertible to tasks.
    // Managed by Modules/Notes. convertedTaskId is stamped (frontend) once a note
    // has been turned into a task via the existing task-create flow.
    notes: {
        userId: { type: String, required: true },
        companyId: { type: String, required: false },
        title: { type: String, required: false },
        content: { type: String, required: false },
        convertedTaskId: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0 },
    },
    // Clips (COLLAB-04) — first-class, reusable screen/voice recordings owned by
    // a user and company-scoped. Recorded once, stored once (the media file is
    // uploaded via the EXISTING storage endpoint; only its url is kept here),
    // then referenced anywhere (task attachment, comment, share, or the owner's
    // library). Managed by Modules/Clips.
    clips: {
        clipId: { type: String, required: false },
        userId: { type: String, required: true },
        companyId: { type: String, required: false },
        title: { type: String, required: false },
        url: { type: String, required: true },
        mediaType: { type: String, required: false },
        mimeType: { type: String, required: false },
        size: { type: Number, required: false },
        durationSec: { type: Number, required: false },
        source: { type: String, required: false },
        // Stamped by the client after a clip has been turned into a task through
        // the existing task-create flow, mirroring notes.convertedTaskId.
        convertedTaskId: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0 },
    },
    // Timesheet approval submissions — one per user per period (week/month) — managed by Modules/TimesheetApproval
    timesheetApproval: {
        userId: { type: String, required: true },
        periodType: { type: String, default: 'week', required: false },
        periodStart: { type: Date, required: true },
        periodEnd: { type: Date, required: true },
        status: { type: String, default: 'submitted', required: false },
        totalMinutes: { type: Number, default: 0, required: false },
        entryCount: { type: Number, default: 0, required: false },
        note: { type: String, required: false },
        submittedAt: { type: Date, required: false },
        submittedBy: { type: String, required: false },
        reviewedAt: { type: Date, required: false },
        reviewedBy: { type: String, required: false },
        reviewerName: { type: String, required: false },
        // The standing approval was given by the person whose week it is
        selfApproved: { type: Boolean, default: false, required: false },
        rejectionReason: { type: String, required: false },
        // One entry per approval (who, when, and whether it was their own week) and per reopening (who, when, and the review that undid).
        history: {
            type: [{
                _id: false,
                action: { type: String, required: true },
                from: { type: String, required: false },
                to: { type: String, required: false },
                by: { type: String, required: true },
                byName: { type: String, required: false },
                at: { type: Date, required: true },
                selfApproved: { type: Boolean, required: false },
                reviewedBy: { type: String, required: false },
                reviewerName: { type: String, required: false },
                reviewedAt: { type: Date, required: false },
            }],
            default: undefined,
            required: false,
        },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Billing rates — per user / project / default hourly rate — managed by Modules/TimeSheet (TIME-07)
    billingRates: {
        scope: { type: String, required: true },
        refId: { type: String, default: '', required: false },
        rate: { type: Number, required: true },
        currency: { type: String, default: 'USD', required: false },
        createdBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Per-company enterprise SSO config (OIDC/SAML) — managed by Modules/SSO (SEC-02)
    ssoConfigs: {
        provider: { type: String, default: 'oidc', required: false },
        isEnabled: { type: Boolean, default: false, required: false },
        displayName: { type: String, default: '', required: false },
        domains: { type: [String], default: [], required: false },
        // Published as the TXT record _alianhub-sso.<domain> to prove the company controls a domain.
        domainVerificationToken: { type: String, required: false },
        verifiedDomains: {
            type: [{
                _id: false,
                domain: { type: String, required: true },
                verifiedAt: { type: Date, required: true },
                // Set by the daily re-check (Modules/SSO/domainRecheck.js); consecutive checks that found no record.
                lastCheckedAt: { type: Date, required: false },
                failedChecks: { type: Number, required: false },
            }],
            default: [],
            required: false,
        },
        lapsedDomains: {
            type: [{ _id: false, domain: { type: String, required: true }, lapsedAt: { type: Date, required: true } }],
            default: [],
            required: false,
        },
        enforcement: { type: String, default: 'optional', required: false },
        autoProvisionUsers: { type: Boolean, default: true, required: false },
        defaultRoleType: { type: Number, default: 3, required: false },
        oidc: { type: Object, required: false },
        saml: { type: Object, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Immutable audit trail — managed by Modules/Audit (SEC-04). Insert-only;
    // pruned by retention. No deletedStatusKey (rows are never soft-deleted).
    auditLogs: {
        actorId: { type: String, required: false },
        actorName: { type: String, required: false },
        action: { type: String, required: true },
        entityType: { type: String, required: false },
        entityId: { type: String, required: false },
        entityName: { type: String, required: false },
        meta: { type: Object, required: false },
        ip: { type: String, required: false },
        // Only on rows written while AUDIT_CHAIN is on (Modules/Audit/chain.js). The hash is taken before save,
        // so no auditLogs field may have a default: a value Mongoose adds on save would fail verification.
        chain: {
            seq: { type: Number, required: false },
            prevHash: { type: String, required: false },
            hash: { type: String, required: false },
        },
    },
    // One document per chain head: _id "head" in a company database, the company id in the global mirror.
    auditChainHeads: {
        _id: { type: String, required: true },
        seq: { type: Number, required: true },
        hash: { type: String, required: true },
        rowId: { type: String, required: false },
        mac: { type: String, required: true },
        at: { type: Date, required: false },
    },
    // Per-company secrets by handle (Config/secrets.js): AES-256-GCM ciphertext under the key whose
    // fingerprint is keyId. Revocation blanks the ciphertext and keeps the row as a record.
    secrets: {
        handle: { type: String, required: true },
        name: { type: String, required: true },
        kind: { type: String, required: true },
        keyId: { type: String, required: true },
        ciphertext: { type: String, required: false },
        iv: { type: String, required: false },
        tag: { type: String, required: false },
        createdBy: { type: String, required: false },
        createdAt: { type: Date, required: true },
        rotatedAt: { type: Date, required: false },
        revokedAt: { type: Date, required: false },
        lastResolvedAt: { type: Date, required: false },
        // No document points at the handle any more, and no key was set to revoke it with (Config/secrets.js retire).
        orphanedAt: { type: Date, required: false },
        // A skill_read secret is sent only to these hosts, in this request header (authorization when unset).
        hosts: { type: [String], required: false, default: undefined },
        header: { type: String, required: false },
    },
    // The last chained row a retention sweep deleted; verification starts after the newest one.
    auditChainAnchors: {
        seq: { type: Number, required: true },
        hash: { type: String, required: true },
        rowId: { type: String, required: false },
        cutoff: { type: Date, required: false },
        mac: { type: String, required: true },
    },
    // Where resumed verification has got to, shared by every server (Modules/Audit/chain.js): _id "progress".
    auditChainProgress: {
        _id: { type: String, required: true },
        anchorSeq: { type: Number, required: false },
        seq: { type: Number, required: false },
        hash: { type: String, required: false },
        rewalkSeq: { type: Number, required: false },
        rewalkHash: { type: String, required: false },
        brokenAt: { type: Number, required: false },
        gen: { type: Number, required: false },
        mac: { type: String, required: false },
        at: { type: Date, required: false },
        owner: { type: String, required: false },
        leaseId: { type: String, required: false },
        leaseUntil: { type: Date, required: false },
        leaseMac: { type: String, required: false },
    },
    // Where an erasure's audit redaction has got to (Modules/Audit/redact.js), keyed by the person's pseudonym.
    auditRedactions: {
        _id: { type: String, required: true },
        after: { type: String, required: false },
        rows: { type: Number, required: false },
        fields: { type: Number, required: false },
        by: { type: String, required: false },
        reason: { type: String, required: false },
        startedAt: { type: Date, required: false },
        finishedAt: { type: Date, required: false },
        recordedRowId: { type: String, required: false },
        runId: { type: String, required: false },
        owner: { type: String, required: false },
        leaseUntil: { type: Date, required: false },
        pending: { type: Object, required: false },
    },
    // One document, _id "key", in the global database: the fingerprint of the AUDIT_CHAIN_KEY the chain was
    // started with (Modules/Audit/keyGuard.js). Never the key itself.
    auditChainKey: {
        _id: { type: String, required: true },
        fingerprint: { type: String, required: true },
        at: { type: Date, required: false },
    },
    // Per-company SCIM 2.0 provisioning config — managed by Modules/Scim (SEC-05).
    // The IdP-held bearer token is stored only as a bcrypt hash; the company is
    // resolved from the token itself, so SCIM requests carry no companyId header.
    scimConfigs: {
        isEnabled: { type: Boolean, default: false, required: false },
        tokenHash: { type: String, required: false },
        tokenLast4: { type: String, required: false },
        defaultRoleType: { type: Number, default: 3, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Time-off / PTO entries — managed by Modules/Pto (SEC-08). Approved entries
    // reduce a user's available capacity (helpers/ptoRules.computeAvailableCapacity).
    ptoEntries: {
        userId: { type: String, required: true },
        type: { type: String, default: 'casual', required: false },
        startDate: { type: Date, required: true },
        endDate: { type: Date, required: true },
        hoursPerDay: { type: Number, default: 8, required: false },
        status: { type: String, default: 'pending', required: false },
        reason: { type: String, required: false },
        approvedBy: { type: String, required: false },
        createdBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Cross-project portfolios — managed by Modules/Portfolio (REP-01). Groups N
    // projects for a rolled-up leadership/CEO view (progress / at-risk / milestones).
    portfolios: {
        name: { type: String, required: true },
        projectIds: { type: Array, default: [], required: false },
        description: { type: String, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Saved custom reports — managed by Modules/CustomReports (REP-02). A report
    // config (metric + dimension + filters + chartType) resolved by a whitelisted
    // query engine; values are validated against an allow-list, never raw fields.
    savedReports: {
        name: { type: String, required: true },
        source: { type: String, default: 'tasks', required: false },
        metric: { type: String, default: 'count', required: false },
        dimension: { type: String, default: 'statusType', required: false },
        filters: { type: Object, default: {}, required: false },
        chartType: { type: String, default: 'bar', required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Scheduled report deliveries — managed by Modules/ScheduledReports (REP-08).
    // Emails a saved report (savedReportId) to recipients on a cadence; nextRunAt
    // is advanced after each run so the prod cron stays idempotent.
    reportSchedules: {
        savedReportId: { type: String, required: true },
        cadence: { type: String, default: 'weekly', required: false },
        recipients: { type: Array, default: [], required: false },
        // Who last set the recipients: outside addresses are sent to only while this person is an owner or admin.
        recipientsBy: { type: String, required: false },
        active: { type: Boolean, default: true, required: false },
        lastRunAt: { type: Date, required: false },
        nextRunAt: { type: Date, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Email-to-task inboxes — managed by Modules/EmailIn (AUTO-01). Lives in the
    // GLOBAL db keyed by token so the unauthenticated inbound webhook can resolve
    // token -> company. Snapshots project/sprint/user so taskMongo.create needs no reload.
    emailInboxes: {
        token: { type: String, required: true },
        companyId: { type: String, required: true },
        name: { type: String, required: false },
        ProjectID: { type: mongoose.Schema.Types.ObjectId, required: false },
        sprintId: { type: String, required: false },
        templateSnapshot: { type: Object, default: {}, required: false },
        projectSnapshot: { type: Object, default: {}, required: false },
        userSnapshot: { type: Object, default: {}, required: false },
        sprintArray: { type: Object, default: {}, required: false },
        enabled: { type: Boolean, default: true, required: false },
        createdBy: { type: String, required: false },
        lastEmailFrom: { type: String, required: false },
        lastTaskId: { type: String, required: false },
        lastReceivedAt: { type: Date, required: false },
        receivedCount: { type: Number, default: 0, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Calendar feeds — managed by Modules/Calendar (AUTO-02). Token-keyed in the
    // GLOBAL db; an unauthenticated .ics URL resolves its company + scope.
    calendarFeeds: {
        // Only 012-hash-calendar-feed-tokens reads it; it stays declared so that migration's $unset survives the strict schema.
        token: { type: String, required: false },
        tokenHash: { type: String, required: false },
        companyId: { type: String, required: true },
        userId: { type: String, required: false },
        scope: { type: String, default: 'my', required: false },
        projectId: { type: String, required: false },
        name: { type: String, required: false },
        enabled: { type: Boolean, default: true, required: false },
        createdBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Automation rules — managed by Modules/Automations (AUTO-03). conditions
    // (which tasks) + actions (set_priority); applied on demand as a bulk update.
    automationRules: {
        name: { type: String, required: true },
        // v1 stored a bare trigger name ("task_created"); v2 stores
        // { type, event, cron, tz }. Mixed so both shapes validate — existing
        // rules keep working untouched, and the matcher reads either
        // (`rule.trigger.event || rule.trigger`). Narrowing this to Object would
        // orphan every rule already saved.
        trigger: { type: mongoose.Schema.Types.Mixed, default: 'manual', required: false },
        version: { type: Number, default: 1, required: false },
        conditions: { type: Object, default: {}, required: false },
        // v1 flat action list. Kept because the on-demand bulk `apply` still
        // reads it; v2 rules use `steps` instead.
        actions: { type: Array, default: [], required: false },
        steps: { type: Array, default: [], required: false },
        scope: { type: Object, default: {}, required: false },
        limits: { type: Object, default: {}, required: false },
        stats: { type: Object, default: {}, required: false },
        // Opt-in to reacting to automation-authored events. Off by default: this
        // is the switch that stops rule A and rule B triggering each other forever.
        reactToAutomation: { type: Boolean, default: false, required: false },
        // Round-robin turn per assign step id, advanced atomically by Modules/Automations/engine/assignees.
        assignCursors: { type: Object, default: {}, required: false },
        // { [userId]: { hour, count } } — notices the rule's notify steps sent each person in the current hour (Modules/Automations/engine/noticeRecipients).
        notifyWindows: { type: Object, default: {}, required: false },
        // [{ reason: 'unknown_status', status, step? }] — a condition naming a status no project in scope has,
        // flagged by migrations 061 (conditions) and 062 (condition steps) instead of being dropped; cleared when the rule is saved again.
        needsReview: { type: Array, default: undefined, required: false },
        enabled: { type: Boolean, default: true, required: false },
        // The v1 on-demand bulk apply only: when it last ran and how many tasks it
        // changed. A v2 rule is fired by events, never applied, so these stay unset
        // on one — how often it fired is counted from its automationRuns.
        lastRunAt: { type: Date, required: false },
        lastRunCount: { type: Number, default: 0, required: false },
        createdBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Canonical domain events, written by event/domainEventBus.js. Phase 0 of the
    // automation engine records envelopes without acting on them, so we can read a
    // week of real traffic and find the events we don't yet emit before the matcher
    // is built against the wrong shape. Capped by TTL — this is a diagnostic log,
    // never a source of truth.
    automationEventLog: {
        eventId: { type: String, required: true },
        type: { type: String, required: true },
        occurredAt: { type: Date, required: true },
        actor: { type: Object, default: {}, required: false },
        depth: { type: Number, default: 0, required: false },
        scope: { type: Object, default: {}, required: false },
        entity: { type: Object, default: {}, required: false },
        changedFields: { type: Array, default: [], required: false },
        hasPrevious: { type: Boolean, default: false, required: false },
    },
    // One document per rule execution. `cursor` is what makes a container restart
    // mid-run resumable instead of replaying: the runner writes it after every
    // step, so a resumed run picks up at the next step rather than re-applying
    // mutations that already landed.
    // What an agent has already reported for a task, keyed on the STABLE fact id
    // rather than the finding's title. The model re-words the same defect on every
    // run ("Shorten meta description to 160 characters" one run, "…to avoid
    // truncation" the next), so title-based dedup silently fails and the board
    // fills with the same six defects again and again.
    agentFindings: {
        projectId: { type: mongoose.Schema.Types.Mixed, required: true, set: objectIdIfHex },
        taskId: { type: String, required: true },
        factId: { type: String, required: true },
        skill: { type: String, required: false },
        subtaskId: { type: String, required: false },
        title: { type: String, required: false },
        severity: { type: String, required: false },
        // open | resolved | wontfix — `wontfix` is set by a human and is never
        // re-filed, which is how the "ignore this check" list learns itself.
        status: { type: String, default: 'open', required: false },
        occurrences: { type: Number, default: 1, required: false },
        firstSeenAt: { type: Date, required: false },
        lastSeenAt: { type: Date, required: false },
    },
    // What a project's daily look found, by rule and with no model — managed by Modules/Agents/manager.
    projectFindings: {
        projectId: { type: mongoose.Schema.Types.Mixed, required: true, set: objectIdIfHex },
        // rule, subject and cause; one row per project and key, reopened when the cause comes back
        key: { type: String, required: true },
        rule: { type: String, required: true },
        taskId: { type: String, required: false },
        // every task the finding names or counts: a reader sees it only when they can open them all
        taskIds: { type: [String], default: [], required: false },
        userId: { type: String, required: false },
        facts: { type: Object, default: {}, required: false },
        // open | handled (its change was approved and the cause lasts) | declined (never offered again) | closed (the cause is gone)
        status: { type: String, default: 'open', required: true },
        proposalId: { type: String, required: false },
        openedAt: { type: Date, required: false },
        lastSeenAt: { type: Date, required: false },
        closedAt: { type: Date, required: false },
        // The connected agent that holds the item in the work queue: { by, userId, name, at, until }. Absent, or past `until`, the item is free.
        claim: { type: Object, required: false },
        // { why: 'taken_back' | 'finished' | 'withdrawn', userId, name, at }: not handed to an agent again while the row stays open.
        leftQueue: { type: Object, required: false },
    },
    // What agents leave while they work (Modules/Agents/workMarks.js): one row per scope and key, taken by a conditional write.
    //   place:<projectId> / <n>   one of the project's places for agents at work; `by` holds it for the queue item `ref`
    //   hand / <connection>       the one queue item `ref` a connected agent holds
    //   read:<taskId> / <reader>  the task's change stamp `seen` when that agent last read it
    //   turn / <taskId>           the agent `by` that is changing the task until `until`
    //   direct:<projectId> / <connection>  the tasks that connection `changed` there on its own lately, each { id, at }
    agentWorkMarks: {
        scope: { type: String, required: true },
        key: { type: String, required: true },
        by: { type: String, required: false },
        ref: { type: String, required: false },
        at: { type: Date, required: false },
        until: { type: Date, required: false },
        seen: { type: Date, required: false },
        listed: { type: Date, required: false },
        changed: { type: Array, default: undefined, required: false },
        rev: { type: Number, default: 0, required: false },
    },
    // Agents as teammates — managed by Modules/Agents.
    agents: {
        // Set only by scripts/demo; demo:unseed deletes nothing without it.
        demo: { type: Boolean, required: false },
        name: { type: String, required: true },
        slug: { type: String, required: false },
        description: { type: String, required: false },
        ownerId: { type: String, required: false },
        skills: { type: Array, default: [], required: false },
        // Subset of Modules/Agents/registry.js keys this agent may use. Empty = every registry action.
        allowedActions: { type: Array, default: [], required: false },
        // The connected apps and their tools this agent may use (Modules/Agents/agentConnectors.js). Empty = none, unlike allowedActions.
        connectors: {
            type: [{ _id: false, provider: { type: String, required: true }, tools: { type: [String], default: [] } }],
            default: [],
            required: false,
        },
        // The role it plays ('blueprint/slug' of Modules/Agents/roles), so the dispatcher can give a role's task to the least loaded of its agents.
        role: { type: String, required: false },
        // 'team-pack:<blueprint>' on an agent a team pack made, so undoing the pack can find it again.
        madeBy: { type: String, required: false },
        // 'workspace-guide' on the agent the product ships (Modules/Agents/workspaceGuide.js); unique per company.
        builtIn: { type: String, required: false },
        projectIds: { type: Array, default: [], required: false },
        // 0 suggest everything · 1 act on low risk · 2 act on medium, propose the rest · 3 also on a schedule
        autonomy: { type: Number, default: 0, required: false },
        spendCapUsd: { type: Number, default: 30, required: false },
        // { month: 'YYYY-MM', usd, tokens, runs }
        spendMonth: { type: Object, required: false },
        paused: { type: Boolean, default: false, required: false },
        pausedReason: { type: String, required: false },
        pausedAt: { type: Date, required: false },
        // 'workspace' | 'personal' | 'local'
        account: { type: String, default: 'workspace', required: false },
        // 'server' | 'computer' - "Runs on my computer": AlianHub Agents on the owner's PC executes its runs (Modules/Agents/runs.js)
        runsOn: { type: String, default: 'server', required: false },
        model: { type: String, required: false },
        schedule: { type: Object, required: false },
        // How the agent is meant to be started ('mention' for a project Guide). Informational; runs.canStart enforces the rest.
        trigger: { type: String, required: false },
        rateLimitPerDay: { type: Number, required: false },
        // Overrides the skill's verifier floor (Modules/Agents/engine/confidence.js); null uses the skill's.
        confidenceFloor: { type: Number, required: false },
        // { state: pending | approved | declined, requestedBy, requestedAt, decidedBy, decidedAt, reason } (Modules/Agents/agentApproval.js); none = approved
        approval: { type: Object, required: false },
        // private | shared | everyone (Modules/Agents/agentAudience.js); none = everyone
        visibility: { type: String, required: false },
        // { userIds: [], teamIds: [] } when visibility is shared
        sharedWith: { type: Object, required: false },
        // { [kind]: 'self' | 'ask' | 'never' } (Modules/Agents/actionChoices.js); none = today's rules alone
        actionChoices: { type: Object, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    agentRuns: {
        agentId: { type: String, required: true },
        // A run scripts/demo/industries wrote to show how the agent works; no model ran. The UI labels it.
        simulated: { type: Boolean, required: false },
        agentName: { type: String, required: false },
        taskId: { type: String, required: false },
        projectId: { type: mongoose.Schema.Types.Mixed, required: false, set: objectIdIfHex },
        skill: { type: String, required: false },
        trigger: { type: String, required: false },
        // Depth of the domain event that started a rule-triggered run; its actions emit at depth + 1
        triggerDepth: { type: Number, default: 0, required: false },
        triggerEventId: { type: String, required: false },
        // queued | running | waiting_approval | done | skipped | failed | stopped
        status: { type: String, default: 'queued', required: true },
        // caller-supplied (Idempotency-Key) or derived from agent:task:trigger:ref; unique where present
        idempotencyKey: { type: String, required: false },
        viaAccount: { type: String, required: false },
        startedBy: { type: String, required: false },
        // What the request that started the run was held to (event/writerLimits.js); the run's skill executes under it
        startedUnder: {
            agent: { type: Boolean, required: false },
            chat: { type: Boolean, required: false },
            projectIds: { type: [String], default: undefined, required: false },
        },
        startedAt: { type: Date, required: false },
        finishedAt: { type: Date, required: false },
        // set with the terminal status; the TTL index deletes the run once it passes
        expiresAt: { type: Date, required: false },
        elapsedMs: { type: Number, default: 0, required: false },
        // { tokens, usd, model, billedToWorkspace }
        spend: { type: Object, required: false },
        // Estimated cost of the model calls in flight, held against the caps until each settles
        reservedUsd: { type: Number, default: 0, required: false },
        actions: { type: Array, default: [], required: false },
        proposals: { type: Array, default: [], required: false },
        refusals: { type: Number, default: 0, required: false },
        // [{ action, decision: act | propose | refuse, reason, rating, at }] — one per change the policy reviewed
        decisions: { type: Array, default: [], required: false },
        revertedAt: { type: Date, required: false },
        revertedBy: { type: String, required: false },
        // { reverted, failed: [{ action, auditId, reason }] }
        revert: { type: Object, required: false },
        spendCapUsd: { type: Number, required: false },
        notifyMe: { type: Boolean, default: false, required: false },
        outcome: { type: String, required: false },
        error: { type: String, required: false },
        // { type, code, provider, model, status, requestId, groupKey, message } — only when a provider error failed the run
        failure: { type: Object, required: false },
        // { skill, taskId, taskTitle, proposed, acted, approved, declined, declinedReason, reverted, spendUsd, at }
        episode: { type: Object, required: false },
        // LangGraph thread the run executes on (the run id); resumed by approve/decline
        threadId: { type: String, required: false },
        // agent_revisions.n pinned at start; absent on runs from before revisions (read as 0)
        agentRevision: { type: Number, required: false },
        // { key, hash, n } — the skill identity pinned at start: a data skill's version as n, a code skill's module hash with n null
        skillRevision: { type: Object, required: false },
        // { kind: code | seed | workspace, version } — which implementation of the skill ran; version only on a workspace copy
        skillSource: { type: Object, required: false },
        // W3C trace id shared by the run's steps, audit rows, log lines and spans
        traceId: { type: String, required: false },
        // [{ node, startedAt, endedAt, durationMs, spanId, traceId, status: ok | error | interrupted, tokens, costUsd }], one per node execution
        steps: { type: Array, default: [], required: false },
        // Set once the run took in content from outside the workspace (Modules/Agents/taint.js); absent on a clean run
        tainted: { type: Boolean, required: false },
        // [{ kind: fetch | email | form | webhook | file | passage | client | instruction | connector, ref, at }] — where it came from, never the content
        taintSources: { type: Array, default: undefined, required: false },
        // [{ action, connector, channelId, connectionId, slot, state: pending | applied | failed | refused, messages, chars, truncated, reason, error, at }] — one per
        // connector read the run tried; the per-run caps are counted from it, and it never holds what was read
        connectorReads: { type: Array, default: undefined, required: false },
        // 'report' for a scheduled report run (no task); absent on a task run
        kind: { type: String, required: false },
        scheduleId: { type: String, required: false },
        slotAt: { type: Date, required: false },
        // { key, title, summary, sections, counts, text, delivered: { inbox, email, comment, page }, shared: { comment, page: { projectId, counts } }, notes }
        report: { type: Object, required: false },
        // 'computer' on a run the owner's PC executes; the server leaves it queued. The rest is set when a PC takes it.
        runsOn: { type: String, required: false },
        computerId: { type: String, required: false },
        // A team's job: the run is the lead's; helperIds is the team's helpers when the job was made, each given its own pass.
        teamId: { type: String, required: false },
        helperIds: { type: [String], default: undefined, required: false },
        takenAt: { type: Date, required: false },
        lastSeenAt: { type: Date, required: false },
        waitReason: { type: String, required: false },
        resumeAt: { type: Date, required: false },
        // The lead's final text the PC reported, and the comment it was posted as (posted once).
        result: { type: String, required: false },
        commentId: { type: String, required: false },
        // Since when a call is posting the result; left behind by a server that stopped in between, and then the PC's next report posts it
        postingAt: { type: Date, required: false },
        // When the owner was told the PC has been silent for a day, so they are told once.
        offlineToldAt: { type: Date, required: false },
        // [{ from: person | agent, agentId, agentName, text, at }] — the person's talk with the job's team, read by the run's owner alone (Agents/computerTalk.js)
        talk: { type: Array, default: undefined, required: false },
        // A "Change it" job (Agents/computerChange.js): only this PC may take it; the question it changes, the job that asked, the person's words and what was asked.
        forComputerId: { type: String, required: false },
        changeOf: { type: String, required: false },
        fromRunId: { type: String, required: false },
        changeWords: { type: String, required: false },
        changeWas: { type: String, required: false },
    },
    // Modules/Agents/schedules — when an L3 agent runs a report, and as whom
    agentSchedules: {
        agentId: { type: String, required: true },
        // the person whose access the run reads with and who receives the report
        ownerId: { type: String, required: true },
        createdBy: { type: String, required: false },
        // daily_briefing | deadline_watch | mentions_digest | weekly_status
        report: { type: String, required: true },
        // daily | weekdays | weekly
        every: { type: String, required: true },
        // HH:MM in `timezone`
        at: { type: String, required: true },
        // 0 (Sunday) to 6, weekly only
        weekday: { type: Number, required: false },
        timezone: { type: String, default: 'UTC', required: false },
        // { days } for deadline_watch
        options: { type: Object, required: false },
        // { email, taskId, pageProjectId }
        deliver: { type: Object, required: false },
        enabled: { type: Boolean, default: true, required: false },
        // slots at or before this never fire, so saving a schedule does not fire the slot just gone
        since: { type: Date, required: false },
        lastSlotAt: { type: Date, required: false },
        // { status: done | failed | skipped | missed, reason, code, slot, runId, at }
        lastResult: { type: Object, required: false },
        nextRunAt: { type: Date, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    agentRevisions: {
        agentId: { type: String, required: true },
        n: { type: Number, required: true },
        // draft | candidate | live | superseded | declined — the only fields that change after creation are state and its timestamps
        state: { type: String, required: true },
        // a candidate someone who is not an owner or admin saved, waiting for one of them to promote or decline it
        requestedApproval: { type: Boolean, required: false },
        declinedBy: { type: String, required: false },
        declinedAt: { type: Date, required: false },
        declineReason: { type: String, required: false },
        // every agent field that affects a run, frozen at creation
        snapshot: { type: Object, required: true },
        // skill keys the revision executes
        serves: { type: Array, default: [], required: false },
        // [{ key, hash, n }] — the identity of each skill when the revision was written
        skillRefs: { type: Array, default: [], required: false },
        // save | create | promote | rollback | migration | bootstrap
        source: { type: String, required: false },
        rollbackOf: { type: Number, required: false },
        note: { type: String, required: false },
        createdBy: { type: String, required: false },
        promotedBy: { type: String, required: false },
        promotedAt: { type: Date, required: false },
        supersededAt: { type: Date, required: false },
    },
    aiUsage: {
        companyId: { type: String, required: false },
        feature: { type: String, required: true },
        model: { type: String, required: false },
        provider: { type: String, required: false },
        inputTokens: { type: Number, default: 0, required: false },
        outputTokens: { type: Number, default: 0, required: false },
        totalTokens: { type: Number, default: 0, required: false },
        // null when the model had no price on file; never a silent 0
        costUsd: { type: Number, required: false },
        priced: { type: Boolean, default: false, required: false },
        billedToWorkspace: { type: Boolean, default: true, required: false },
        // Set on a call priced by something other than tokens: unit 'audio_minute', quantity in that unit,
        // estimated when the quantity came from the upload's size rather than its length
        unit: { type: String, required: false },
        quantity: { type: Number, required: false },
        estimated: { type: Boolean, required: false },
        runId: { type: String, required: false },
        userId: { type: String, required: false },
        at: { type: Date, required: true },
    },
    // One per model call (Modules/AICore/replay.js); system, messages and response are redacted and capped
    aiReplays: {
        feature: { type: String, required: true },
        // 'tool' for a registry read an agent called, 'fetch' for a data skill's declared read; absent on a model call
        kind: { type: String, required: false },
        runId: { type: String, required: false },
        agentId: { type: String, required: false },
        agentRevision: { type: Number, required: false },
        // { key, hash, n }
        skillRevision: { type: Object, required: false },
        model: { type: String, required: false },
        provider: { type: String, required: false },
        params: {
            temperature: { type: Number, required: false },
            maxTokens: { type: Number, required: false },
            jsonMode: { type: Boolean, required: false },
        },
        // the routing decision for this call (Modules/AICore/decision.js)
        decision: { type: Object, required: false },
        // sha256 of the unredacted { system, messages }, or of the query on a tool row
        promptHash: { type: String, required: true },
        system: { type: String, required: false },
        // [{ role, content }]
        messages: { type: Array, default: [], required: false },
        retrievedChunkIds: { type: [String], default: [], required: false },
        // the run's taint marker at the time of the call (agentRuns.tainted / taintSources); absent on a clean run
        tainted: { type: Boolean, required: false },
        taintSources: { type: Array, default: undefined, required: false },
        // tool rows: { action, args, scope } and the numbers the action returned
        query: { type: Object, required: false },
        // fetch rows: { host, path, status, bytes, hops, sha256, body, bodyTruncated }; no headers, no query strings
        fetch: { type: Object, required: false },
        result: { type: Object, required: false },
        response: { type: String, required: false },
        truncated: { type: Boolean, default: false, required: false },
        usage: {
            inputTokens: { type: Number, default: 0, required: false },
            outputTokens: { type: Number, default: 0, required: false },
        },
        costUsd: { type: Number, required: false },
        durationMs: { type: Number, default: 0, required: false },
        // ok | error
        status: { type: String, required: true },
        errorCode: { type: String, required: false },
        traceId: { type: String, required: false },
        createdAt: { type: Date, required: true },
        expiresAt: { type: Date, required: true },
    },
    // One in-flight budget hold (Modules/AICore/reservation.js); deleted by the
    // TTL on expiresAt, which is also what stops a stranded hold blocking a budget
    aiReservations: {
        companyId: { type: String, required: false },
        feature: { type: String, required: true },
        // held | settled | released
        state: { type: String, required: true },
        amountUsd: { type: Number, default: 0, required: true },
        model: { type: String, required: false },
        provider: { type: String, required: false },
        taskClass: { type: String, required: false },
        estimatedInputTokens: { type: Number, default: 0, required: false },
        estimatedOutputTokens: { type: Number, default: 0, required: false },
        actualInputTokens: { type: Number, required: false },
        actualOutputTokens: { type: Number, required: false },
        actualUsd: { type: Number, required: false },
        runId: { type: String, required: false },
        userId: { type: String, required: false },
        at: { type: Date, required: true },
        settledAt: { type: Date, required: false },
        expiresAt: { type: Date, required: true },
    },
    // One rate-alert incident (Modules/Agents/alerts.js); at most one open row per { type, key }
    aiAlerts: {
        // agent_error_rate | approval_rate_falling | cost_forecast | queue_age
        type: { type: String, required: true },
        // the agentId for agent_error_rate, "company" otherwise
        key: { type: String, required: true },
        agentName: { type: String, required: false },
        // open | resolved
        status: { type: String, default: 'open', required: true },
        openedAt: { type: Date, required: true },
        resolvedAt: { type: Date, required: false },
        lastValue: { type: Number, required: false },
        threshold: { type: Number, required: false },
        window: { type: String, required: false },
        // condition-specific context, e.g. { baselinePct } or { source, runId }
        detail: { type: Object, required: false },
        lastEvaluatedAt: { type: Date, required: false },
        notifiedUserIds: { type: [String], default: [], required: false },
        traceId: { type: String, required: false },
    },
    // A per-company skill in the closed vocabulary of Modules/Agents/skills/catalogues.js (ADR 003).
    agentSkills: {
        key: { type: String, required: true },
        name: { type: String, required: true },
        description: { type: String, required: false },
        version: { type: Number, required: true },
        // 'words' for a skill of words alone, which only an agent on a PC runs (Agents/skills/wordsSkill.js); absent for a full skill.
        form: { type: String, required: false },
        enabled: { type: Boolean, default: true, required: false },
        inputs: { type: Array, default: [], required: false },
        // [{ reader, as, params }]
        gather: { type: Array, default: [], required: false },
        // { partials, instructions, template, output, maxTokens }
        prompt: { type: Object, required: true },
        // [{ action, each, max, label, params }]
        emit: { type: Array, default: [], required: false },
        // The distinct action keys of `emit`, kept for the manifest and the allowed-actions intersection.
        emits: { type: Array, default: [], required: false },
        // Template for the run's summary over answer and emitted; absent means the answer's own summary.
        summary: { type: String, required: false },
        // Template rendered from gathered data alone, posted when the model answered nothing.
        fallback: { type: String, required: false },
        // { keys, numbers, fields, mustNameKey, allowHours, cites } — the ground-truth gate over the answer.
        grounded: { type: Object, required: false },
        risk: { type: String, required: false },
        // Model pinned to this skill, validated against the priced allowlist at save time
        model: { type: String, required: false },
        declaredHosts: { type: [String], default: undefined, required: false },
        retiredAt: { type: Date, required: false },
        createdBy: { type: String, required: false },
        // { state: pending | approved | declined, requestedBy, requestedAt, decidedBy, decidedAt, reason } on a skill someone who is not an owner or admin wrote
        approval: { type: Object, required: false },
        // { set, requestedBy, requestedAt }: their change to a live skill, applied when an owner or admin approves it
        pendingChange: { type: Object, required: false },
    },
    agentProposals: {
        agentId: { type: String, required: true },
        // Written by scripts/demo/industries rather than by a run; approving it still applies its changes for real.
        simulated: { type: Boolean, required: false },
        agentName: { type: String, required: false },
        runId: { type: String, required: false },
        taskId: { type: String, required: false },
        // Every task a batch names. A person who cannot read one of them does not see the proposal (Agents/access.js).
        taskIds: { type: [String], default: undefined, required: false },
        projectId: { type: mongoose.Schema.Types.Mixed, required: false, set: objectIdIfHex },
        what: { type: String, required: true },
        why: { type: String, required: false },
        // [{ action, params, label, reversible }] — every action a registry key
        changes: { type: Array, default: [], required: false },
        // pending | applying | approved | edited | declined | undone | failed | superseded
        status: { type: String, default: 'pending', required: true },
        // The PC whose job filed it (Agents/computerQuestions.js), and whether approving it can be undone.
        computerId: { type: String, required: false },
        undoable: { type: Boolean, required: false },
        // "Change it": the person's words sent back to the agent when this version was superseded.
        changeWords: { type: String, required: false },
        gate: { type: String, required: false },
        priority: { type: String, required: false },
        decidedBy: { type: String, required: false },
        decidedAt: { type: Date, required: false },
        failedAt: { type: Date, required: false },
        failedReason: { type: String, required: false },
        undoUntil: { type: Date, required: false },
        auditIds: { type: Array, default: [], required: false },
        // [{ action, ok, channelId, channelName, ts, error, at }] — what the provider answered for each connector change
        delivery: { type: Array, required: false },
        // The one person who may approve a connector write (Connectors/writes.js).
        connectionOwner: { type: String, required: false },
        // The Ask thread a connector change was asked in, so its approval can allow the tool for that chat (task 115)
        askThreadId: { type: String, required: false },
        editedAt: { type: Date, required: false },
        revision: { type: Number, required: false },
        // Each write of an approval claimed before it is sent, so it is sent once.
        sendAttempts: { type: Array, required: false },
        cost: { type: Object, required: false },
        // a canned Inbox key (too_many_changes | wrong_tone | needs_person | not_now) or free text, ≤ 200 chars
        declineReason: { type: String, required: false },
        // { sources: [{ kind, ref, at }], reason } — set when the run behind it read external content
        taint: { type: Object, required: false },
        // 'mcp' when an MCP tool call filed it: requestedBy is the token's person, who the approved change runs as.
        // 'system' when a project's daily look filed it: the approved change runs on the approver's own rights.
        source: { type: String, required: false },
        // { id, rule, facts, projectName } of the finding a 'system' proposal answers
        finding: { type: Object, required: false },
        requestedBy: { type: String, required: false },
        tokenId: { type: String, required: false },
        // the token's project list when it filed; approval refuses a target outside it
        tokenProjectIds: { type: Array, required: false },
        // Set instead of tokenId when an outside client filed it: the grant approval re-checks, and its client
        oauthClientId: { type: String, required: false },
        oauthGrantId: { type: String, required: false },
        allowedActions: { type: Array, required: false },
        // Set on a change a standing approval applied: it is filed already approved, by the person who made that approval.
        standingApprovalId: { type: String, required: false },
        // Set on the parts of a plan an approval left to be made later (Agents/planFollowUp.js): the proposal they came from.
        splitFrom: { type: String, required: false },
        // Set where those parts were tried and not made: the person who approved, who alone may try them once more, and why they were not made.
        retryBy: { type: String, required: false },
        retryWhy: { type: String, required: false },
        // [{ part, name, error }] — what an approved change answered that it did not make, kept so the finished proposal says why
        notMade: { type: Array, default: undefined, required: false },
    },
    // "Always do this": one kind of change, by one connection, in one project — managed by Modules/Agents/standingApprovals.js.
    rolePlaybookOverrides: {
        key: { type: String, required: true },
        body: { type: String, required: true },
        updatedBy: { type: String, required: true },
    },
    agentStandingApprovals: {
        projectId: { type: String, required: true },
        action: { type: String, required: true },
        label: { type: String, required: false },
        // the connection it covers: a personal token, or an outside client's grant
        tokenId: { type: String, required: false },
        oauthClientId: { type: String, required: false },
        oauthGrantId: { type: String, required: false },
        // the person behind that connection
        requestedBy: { type: String, required: true },
        agentId: { type: String, required: false },
        agentName: { type: String, required: false },
        madeBy: { type: String, required: true },
        madeAt: { type: Date, required: true },
        proposalId: { type: String, required: false },
        expiresAt: { type: Date, required: true },
        // active | ended
        status: { type: String, default: 'active', required: true },
        endedAt: { type: Date, required: false },
        endedBy: { type: String, required: false },
        endedBecause: { type: String, required: false },
        uses: { type: Number, default: 0, required: false },
        lastUsedAt: { type: Date, required: false },
    },
    automationRuns: {
        ruleId: { type: String, required: true },
        ruleName: { type: String, required: false },
        eventId: { type: String, required: true },
        eventType: { type: String, required: false },
        entity: { type: Object, default: {}, required: false },
        envelope: { type: Object, default: {}, required: false },
        traceId: { type: String, required: false },
        status: { type: String, default: 'queued', required: true },
        cursor: { type: Number, default: 0, required: false },
        attempts: { type: Number, default: 0, required: false },
        steps: { type: Array, default: [], required: false },
        outputs: { type: Object, default: {}, required: false },
        error: { type: String, required: false },
        startedAt: { type: Date, required: false },
        finishedAt: { type: Date, required: false },
    },
    /* Task 028 sprint 5 step 1. A workflow run is the durable unit of multi-step
     * work; an automation rule is a one-node workflow, so `definition.steps` holds
     * exactly one node of type "automation_rule" and `automationRunId` points at
     * the automation_runs row the compatibility wrapper executes. */
    workflowRuns: {
        workflowId: { type: String, required: true },
        name: { type: String, required: false },
        // A run scripts/demo/industries drove: some of its steps were finished by the seed, not by the role. The UI labels it.
        simulated: { type: Boolean, required: false },
        source: { type: String, default: 'automation_rule', required: false },
        // Unique when present: what makes a redelivered trigger a no-op rather than a second run.
        dedupeKey: { type: String, required: false },
        ruleId: { type: String, required: false },
        ruleName: { type: String, required: false },
        automationRunId: { type: String, required: false },
        eventId: { type: String, required: false },
        eventType: { type: String, required: false },
        entity: { type: Object, default: {}, required: false },
        envelope: { type: Object, default: {}, required: false },
        traceId: { type: String, required: false },
        startedBy: { type: String, required: false },
        // The agent, task and project an agent-run workflow works on; what scopes
        // a run to the projects its reader may open.
        agentId: { type: String, required: false },
        taskId: { type: String, required: false },
        projectId: { type: String, required: false },
        // queued | running | success | failed | stopped | blocked
        status: { type: String, default: 'queued', required: true },
        // { steps: [{ id, type, action, dependsOn, config, maxAttempts }] } — snapshotted at
        // start, so editing the rule mid-run cannot change the graph underneath it.
        definition: { type: Object, default: {}, required: false },
        outputs: { type: Object, default: {}, required: false },
        error: { type: String, required: false },
        /* Task 028 sprint 5 step 4. The deadline and the budget the whole chain
         * spends down, fixed when the run starts, and the re-entry depth it
         * inherited from whatever started it. Absent means unbounded, which is
         * every run written before these existed. */
        deadlineAt: { type: Date, required: false },
        budgetUsd: { type: Number, required: false },
        spentUsd: { type: Number, default: 0, required: false },
        depth: { type: Number, default: 0, required: false },
        /* Why the run stopped short of what it was asked to do, when that was a
         * limit rather than an error: the hourly run limit of step 5
         * ({ reason, stepId, agentId, limit, used, resetsAt, detail, at }) or the
         * deadline, budget or depth a hop was refused for in step 4
         * ({ code, reason, stepId, at }). */
        blocked: { type: Object, required: false },
        startedAt: { type: Date, required: false },
        finishedAt: { type: Date, required: false },
    },
    /* One row per step of a workflow run, unique on { runId, stepId }. `fencingToken`
     * is bumped by every claim; a worker whose token is stale has lost its lease and
     * its write is refused. */
    workflowStepRuns: {
        runId: { type: String, required: true },
        stepId: { type: String, required: true },
        index: { type: Number, default: 0, required: false },
        type: { type: String, required: true },
        action: { type: String, required: false },
        dependsOn: { type: Array, default: [], required: false },
        config: { type: Object, default: {}, required: false },
        // pending | running | success | failed | skipped | stopped
        status: { type: String, default: 'pending', required: true },
        attempts: { type: Number, default: 0, required: false },
        maxAttempts: { type: Number, default: 3, required: false },
        fencingToken: { type: Number, default: 0, required: false },
        workerId: { type: String, required: false },
        claimedAt: { type: Date, required: false },
        leaseExpiresAt: { type: Date, required: false },
        nextAttemptAt: { type: Date, required: false },
        // Action-level key: the audit row it opens is what stops a replay repeating the effect.
        idempotencyKey: { type: String, required: false },
        auditId: { type: String, required: false },
        replayed: { type: Boolean, default: false, required: false },
        output: { type: Object, required: false },
        error: { type: String, required: false },
        // { type, code, deterministic } — `deterministic` is what decides retry versus give up.
        failure: { type: Object, required: false },
        // Set when a person skipped the step by hand. A skip nobody asked for blocks
        // everything behind it; one an operator asked for lets the run carry on.
        skippedBy: { type: String, required: false },
        // { action: retry | skip | resume, by, at, reason } — the last operator control applied.
        control: { type: Object, required: false },
        // { at, by, reverted, failed } — the result of compensating this step.
        compensation: { type: Object, required: false },
        startedAt: { type: Date, required: false },
        finishedAt: { type: Date, required: false },
        /* Task 028 sprint 5 step 2. A step that is waiting — on a person, on a
         * clock, on its fan-out children — is pending with a `nextAttemptAt`,
         * and these say why, so a pending row is readable as blocked rather
         * than as failed-and-retrying. */
        waitingSince: { type: Date, required: false },
        // When a role_handoff step put its task in the role's queue; the step's deadline counts from here.
        handedAt: { type: Date, required: false },
        // A hand-over scripts/demo/industries finished for the role, which never ran. The UI labels it.
        simulated: { type: Boolean, required: false },
        waitUntil: { type: Date, required: false },
        waitReason: { type: String, required: false },
        approvalId: { type: String, required: false },
        agentSessionId: { type: String, required: false },
        // Fan-out children are written at run time and point back at the step that expanded them.
        parentStepId: { type: String, required: false },
        childIndex: { type: Number, required: false },
        item: { type: Object, required: false },
        // A loop's bounds: the iteration it is on and the spend its body has taken.
        iteration: { type: Number, required: false },
        budgetUsedUsd: { type: Number, required: false },
        /* Task 028 sprint 5 step 4. What this hop was granted out of what the run
         * had left, the re-entry depth it ran at, and what it took. */
        deadlineAt: { type: Date, required: false },
        budgetUsd: { type: Number, required: false },
        costUsd: { type: Number, required: false },
        depth: { type: Number, required: false },
        // Ids only, never the credential. The previous one stays accepted until the next re-mint.
        credentialId: { type: String, required: false },
        previousCredentialId: { type: String, required: false },
        credentialExpiresAt: { type: Date, required: false },
    },
    /* Task 028 sprint 5 step 2. One row per human approval step: who owns the
     * decision, when it escalates, when it expires and what happened. The step
     * run waits on this row and resumes when it is decided. */
    workflowApprovals: {
        runId: { type: String, required: true },
        stepId: { type: String, required: true },
        workflowId: { type: String, required: false },
        title: { type: String, required: false },
        prompt: { type: String, required: false },
        ownerUserId: { type: String, required: false },
        ownerRole: { type: String, required: false },
        escalateToUserId: { type: String, required: false },
        escalateAt: { type: Date, required: false },
        escalatedAt: { type: Date, required: false },
        // Owners in order: the original owner first, then whoever an escalation handed it to.
        owners: { type: Array, default: [], required: false },
        deadlineAt: { type: Date, required: false },
        // escalate | approve | reject | fail — what the deadline does when nobody decided.
        onDeadline: { type: String, default: 'fail', required: false },
        // pending | approved | rejected | expired
        status: { type: String, default: 'pending', required: true },
        decidedBy: { type: String, required: false },
        decidedAt: { type: Date, required: false },
        comment: { type: String, required: false },
        // Who handed the request on, and to whom: one entry per reassignment,
        // in the order they happened.
        reassignedBy: { type: String, required: false },
        reassignedAt: { type: Date, required: false },
        reassignments: { type: Array, default: [], required: false },
        context: { type: Object, default: {}, required: false },
    },
    /* Task 028 sprint 5. A workflow an author composed and saved, as opposed to
     * `workflowRuns`, which is one execution of one. A definition is saved
     * disabled and stays that way until somebody turns it on, the way an
     * automation rule does: a workflow that starts spending the moment it is
     * saved gives its author no chance to read it back first. */
    workflowDefinitions: {
        name: { type: String, required: true },
        description: { type: String, required: false },
        // [{ id, type, action, dependsOn, config, maxAttempts }] — the same shape
        // `workflowRuns.definition.steps` snapshots when a run starts.
        steps: { type: Array, default: [], required: false },
        deadlineMs: { type: Number, required: false },
        budgetUsd: { type: Number, required: false },
        enabled: { type: Boolean, default: false, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        enabledBy: { type: String, required: false },
        enabledAt: { type: Date, required: false },
        // [{ reason: 'unknown_status', status, step }] — a condition or loop step naming a status no
        // project has, flagged by migration 062 instead of being dropped.
        needsReview: { type: Array, default: undefined, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Integration connections — managed by Modules/Integrations (AUTO-04). Generic
    // registry backing the marketplace, Slack and iframe apps. Secret config keys
    // are AES-256-GCM ciphertext (utils/secretField); secretsVersion 0 marks a row
    // migration 007 has not sealed yet.
    integrationConnections: {
        type: { type: String, required: true },
        name: { type: String, required: false },
        config: { type: Object, default: {}, required: false },
        secretsVersion: { type: Number, default: 0, required: false },
        // { [secret field key]: 'sec_…' } when SECRETS_STORE keeps the value in `secrets`; the field is then absent from config.
        secretHandles: { type: Object, required: false },
        status: { type: String, default: 'connected', required: false },
        enabled: { type: Boolean, default: true, required: false },
        createdBy: { type: String, required: false },
        connectedBy: { type: String, required: false },
        connectedAt: { type: Date, required: false },
        projectIds: { type: [String], default: undefined, required: false },
        // GitHub: [{ repo: 'owner/name', projectIds: [String], sync: {...} }], each repository with its own cursor and backoff (migration 075).
        repos: { type: Array, default: undefined, required: false },
        sync: { type: Object, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    appConnectionEvents: {
        key: { type: String, required: true },
        connectionId: { type: String, required: false },
        taskId: { type: String, required: false },
    },
    // The retired per-person attachment picker (AHE-3838), replaced by the connectors module (076). Nothing reads
    // these rows; they stay declared so migrations 084 and 087 can clear their stored client secrets and tokens.
    cloudStorageConnections: {
        provider: { type: String, required: true },      // google_drive | dropbox
        userId: { type: String, required: true },
        // MUST stay declared — this sub-schema is strict: true, so an undeclared
        // path is silently dropped on save and only shows up as data that
        // vanishes after a reload.
        config: { type: Object, default: {}, required: false },
        accountEmail: { type: String, required: false },
        accountName: { type: String, required: false },
        accessToken: { type: String, required: false },  // encrypted
        refreshToken: { type: String, required: false },  // encrypted
        expiresAt: { type: Date, required: false },
        scope: { type: String, required: false },
        // 'connected' | 'reauth_required' — set to reauth_required when the
        // provider rejects our refresh token, so the UI can prompt instead of
        // failing every pick with an opaque error.
        status: { type: String, default: 'connected', required: false },
        lastUsedAt: { type: Date, required: false },
        connectedAt: { type: Date, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Wiki pages (Editor.js blocks; versioned) — managed by Modules/Pages
    pages: {
        title: { type: String, required: true },
        content: { type: Object, required: false },
        rawText: { type: String, required: false },
        parentPageId: { type: mongoose.Schema.Types.ObjectId, required: false },
        ProjectID: { type: mongoose.Schema.Types.ObjectId, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        order: { type: Number, required: false },
        // Tasks this doc is attached to. Held on the DOC, not on the task: one place to
        // read and write, and a doc knows what it belongs to without a second lookup.
        // A project link needs no field of its own — ProjectID above already is one.
        linkedTasks: { type: [mongoose.Schema.Types.ObjectId], required: false, default: [] },
        // 'project' (anyone who can see the project) or 'private' (only its author).
        visibility: { type: String, required: false, default: 'project' },
        isWiki: { type: Boolean, required: false, default: false },
        ownerId: { type: String, required: false },
        reviewDate: { type: Date, required: false },
        reviewedAt: { type: Date, required: false },
        reviewedBy: { type: String, required: false },
        createdByAgent: { type: Boolean, required: false, default: false },
        agentName: { type: String, required: false },
        // 'draft' until a person approves an agent-written page.
        agentStatus: { type: String, required: false },
        approvedBy: { type: String, required: false },
        // Same contract as tasks.origin, for a page an inbound path creates; a member's or an agent's page has none
        origin: { type: Object, required: false },
        // Who last changed the title or the body, and when. updatedBy moves on a property change too, so it cannot
        // say who wrote the state a version keeps.
        editedBy: { type: String, required: false },
        editedAt: { type: Date, required: false },
        // Everyone already told that the doc names them. No default: a doc without the list predates it, and a
        // mongoose array would otherwise read as an empty list and tell everyone it names again.
        mentionsTold: { type: [String], required: false, default: undefined },
        // People this one doc is shared with by name, whatever its project or privacy; role is 'viewer' or 'editor'.
        // Modules/Pages/helpers/pageRules.js holds the limit and what a share gives.
        sharedWith: {
            type: [{
                _id: false,
                userId: { type: String, required: true },
                role: { type: String, required: true },
                by: { type: String, required: false },
                at: { type: Date, required: false },
            }],
            required: false,
            default: undefined,
        },
        // Everyone already told the doc was shared with them, so naming a person again tells them nothing twice.
        sharesTold: { type: [String], required: false, default: undefined },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Doc history (Modules/Pages/versions.js). savedBy and savedAt are the writer and the time of the state held, not of
    // the row. A row with no reason is from the removed history: no savedAt (createdAt stands in) and no visibility.
    pageVersions: {
        pageId: { type: mongoose.Schema.Types.ObjectId, required: true },
        title: { type: String, required: false },
        content: { type: Object, required: false },
        rawText: { type: String, required: false },
        savedBy: { type: String, required: false },
        savedAt: { type: Date, required: false },
        name: { type: String, required: false },
        // 'author' | 'interval' | 'rewrite' | 'restore' | 'manual'
        reason: { type: String, required: false },
        // The doc's visibility while this state was live; a 'private' version is its author's alone for good.
        visibility: { type: String, required: false },
        hash: { type: String, required: false },
        size: { type: Number, required: false },
    },
    // Comments on a doc (Modules/Pages/comments.js). A reply carries its thread's first comment as parentId and that
    // comment's blockId; a blockId the doc no longer has is read as a doc-level comment.
    pageComments: {
        pageId: { type: mongoose.Schema.Types.ObjectId, required: true },
        blockId: { type: String, required: false },
        parentId: { type: mongoose.Schema.Types.ObjectId, required: false },
        userId: { type: String, required: true },
        message: { type: String, required: false, default: '' },
        mentionIds: { type: [String], required: false, default: [] },
        assigneeId: { type: String, required: false },
        assignedBy: { type: String, required: false },
        assignedAt: { type: Date, required: false },
        resolved: { type: Boolean, required: false },
        resolvedBy: { type: String, required: false },
        resolvedAt: { type: Date, required: false },
        reactions: { type: Array, required: false, default: [] },
        mediaURL: { type: String, required: false },
        mediaOriginalName: { type: String, required: false },
        mediaSize: { type: Number, required: false },
        editedAt: { type: Date, required: false },
        isDeleted: { type: Boolean, required: false },
        deletedBy: { type: String, required: false },
        deletedAt: { type: Date, required: false },
    },
    // Public share links for sprints/projects (+ optional intake form)
    publicShares: {
        entityType: { type: String, required: true },
        entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
        token: { type: String, required: true },
        enabled: { type: Boolean, default: true, required: false },
        allowIntake: { type: Boolean, default: false, required: false },
        createdBy: { type: String, required: false },
        expiresAt: { type: Date, required: false },
        passwordHash: { type: String, required: false },
        // No default: a missing value is what marks a hash made before this format (Modules/Auth/helpers/passwordHash.js).
        passwordHashVersion: { type: Number, required: false },
    },
    /* Forms — a form belongs to a project and files every submission as a task in
     * one sprint. That sprint IS the response list: there is no separate response
     * store, nothing to read them in, and nothing to keep in step with the tasks.
     *
     * `questions` is an untyped Array on purpose: a question's shape depends on
     * what it binds to, and pinning a sub-schema here would mean editing this file
     * for every new field type. The module validates it instead. Everything else
     * stays declared — this sub-schema is strict, so an undeclared path is dropped
     * on save and only shows up later as data that vanished.
     *
     * Each question is { id, label, help, fieldKey, fieldSource, required, order }
     * where fieldSource is 'task' | 'custom' and fieldKey names what it fills.
     */
    forms: {
        title: { type: String, required: true },
        description: { type: String, default: '', required: false },
        ProjectID: { type: mongoose.Schema.Types.ObjectId, required: true },
        // Where submissions land. Held on the form so a submission needs no
        // lookup and cannot be pointed at another project's sprint.
        sprintId: { type: mongoose.Schema.Types.ObjectId, required: false },
        questions: { type: Array, default: [], required: false },
        // Applied to every submission task.
        defaults: { type: Object, default: {}, required: false },
        // Presentation of the public page: layout, theme, colours, toggles.
        settings: { type: Object, default: {}, required: false },
        // Shown after submitting.
        successMessage: { type: String, default: '', required: false },
        // 'draft' | 'live' — a draft has no working public link.
        state: { type: String, default: 'draft', required: false },
        submissionCount: { type: Number, default: 0, required: false },
        // Taken when the form is published, exactly as an email inbox does it:
        // the public submission handler has no logged-in user and no company
        // context, so everything it needs to build a task is frozen here rather
        // than looked up per submission.
        CompanyId: { type: String, default: '', required: false },
        projectSnapshot: { type: Object, default: {}, required: false },
        sprintArray: { type: Object, default: {}, required: false },
        userSnapshot: { type: Object, default: {}, required: false },
        templateSnapshot: { type: Object, default: {}, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // One row per public form submission, stored whether or not a task was
    // created from it: the form's own response table is the record of what was
    // submitted, and task creation is optional.
    form_submissions: {
        formId: { type: mongoose.Schema.Types.ObjectId, required: true },
        ProjectID: { type: mongoose.Schema.Types.ObjectId, required: true },
        CompanyId: { type: String, default: '', required: false },
        // [{ questionId, label, value }] — the label is copied in as given, so
        // renaming or deleting a question later cannot rewrite past answers.
        answers: { type: Array, default: [], required: false },
        // Empty when the form does not create tasks.
        taskId: { type: String, default: '', required: false },
        taskKey: { type: String, default: '', required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // One billing contract per project — managed by Modules/Milestone (handoff 19a/19b).
    // The milestones themselves stay in `milestone`; this holds the terms the
    // money maths needs and that live nowhere else in the product: who the
    // client is, whether the project is fixed-price or hourly, the tax rate, the
    // monthly ceiling, and the blended cost rate profitability is measured
    // against. Rates are stored in MINOR UNITS and tax in BASIS POINTS so no
    // stored figure is ever a float.
    projectContracts: {
        ProjectID: { type: mongoose.Schema.Types.ObjectId, required: true },
        // 'fixed' | 'hourly'
        billingMode: { type: String, default: 'fixed', required: false },
        clientName: { type: String, default: '', required: false },
        vendorName: { type: String, default: '', required: false },
        // Company users with the client's seat — they are who a sign-off task is
        // assigned to and who the client view answers for.
        clientContactIds: { type: Array, default: [], required: false },
        currency: { type: String, default: 'USD', required: false },
        currencySymbol: { type: String, default: '$', required: false },
        taxLabel: { type: String, default: '', required: false },
        taxRateBp: { type: Number, default: 0, required: false },
        paymentTermsDays: { type: Number, default: 30, required: false },
        // Null until somebody sets it. There is no honest default for a blended
        // cost rate, so profitability stays unavailable rather than wrong.
        blendedCostRateMinor: { type: Number, default: null, required: false },
        monthlyCapMinor: { type: Number, default: null, required: false },
        // Contract-level rule toggles shown on 19a.
        requireTasksDoneToInvoice: { type: Boolean, default: true, required: false },
        signOffIsTask: { type: Boolean, default: true, required: false },
        warnWhenHoursExceedValue: { type: Boolean, default: false, required: false },
        allowClientMessages: { type: Boolean, default: true, required: false },
        invoicePrefix: { type: String, default: 'INV', required: false },
        invoiceSeq: { type: Number, default: 0, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // One row per day, mode, method, route pattern, permission key, role, project scope and reason
    // (Config/permissionDecisions.js). Never a request body or a query string.
    permissionDecisions: {
        day: { type: Date, required: true },
        mode: { type: String, required: true },
        method: { type: String, required: true },
        route: { type: String, required: true },
        permission: { type: String, required: true },
        role: { type: Number, default: null, required: false },
        scope: { type: String, required: true },
        reason: { type: String, required: true },
        count: { type: Number, required: false },
        firstSeen: { type: Date, required: false },
        lastSeen: { type: Date, required: false },
        // When a permission.refused audit row was last written for this key, at most once a minute.
        lastAuditedAt: { type: Date, required: false },
        userIds: { type: [String], required: false },
    },
    // Global only. One row per day, directive, blocked host and document path shape (Modules/CspReport):
    // a violation report's URLs, referrer and sample are never stored.
    cspReports: {
        day: { type: Date, required: true },
        directive: { type: String, required: true },
        blockedHost: { type: String, required: true },
        documentPath: { type: String, required: true },
        count: { type: Number, required: false },
        lastSeen: { type: Date, required: false },
    },
    // MCP OAuth authorization server (Modules/OAuthServer), global database. Secrets, codes and tokens are
    // kept only as keyed hashes; a client whose companyId is set was pre-registered by that workspace.
    oauthClients: {
        clientId: { type: String, required: true },
        kind: { type: String, required: true },
        name: { type: String, required: true },
        redirectUris: { type: [String], required: true },
        tokenEndpointAuthMethod: { type: String, required: true },
        secretHash: { type: String, required: false },
        scopes: { type: [String], required: false },
        companyId: { type: String, required: false },
        createdBy: { type: String, required: false },
        createdAt: { type: Date, required: true },
        revokedAt: { type: Date, required: false },
        revokedBy: { type: String, required: false },
    },
    oauthGrants: {
        grantId: { type: String, required: true },
        clientId: { type: String, required: true },
        companyId: { type: String, required: true },
        userId: { type: String, required: true },
        scopes: { type: [String], required: true },
        resource: { type: String, required: true },
        createdAt: { type: Date, required: true },
        expiresAt: { type: Date, required: true },
        // The TTL index removes a grant this long after its cap, revoked or not, so the collection stays bounded.
        purgeAt: { type: Date, required: true },
        revokedAt: { type: Date, required: false },
        revokedReason: { type: String, required: false },
        lastUsedAt: { type: Date, required: false },
        // Set when the person was told the grant is about to end, so they are told once.
        expiryNoticeAt: { type: Date, required: false },
    },
    // kind is code, access, refresh or consent (an answered consent request). purgeAt drives the TTL index; a code outlives its expiry there so a replay is recognised.
    oauthTokens: {
        tokenHash: { type: String, required: true },
        kind: { type: String, required: true },
        grantId: { type: String, required: true },
        clientId: { type: String, required: true },
        companyId: { type: String, required: true },
        userId: { type: String, required: true },
        scopes: { type: [String], required: true },
        resource: { type: String, required: true },
        redirectUri: { type: String, required: false },
        codeChallenge: { type: String, required: false },
        createdAt: { type: Date, required: true },
        expiresAt: { type: Date, required: true },
        purgeAt: { type: Date, required: true },
        spentAt: { type: Date, required: false },
        revokedAt: { type: Date, required: false },
    },
    // One row per client per workspace; status is pending, approved, denied or revoked. scopes is the ceiling a
    // person may consent to there, and privateSprints the admin opt-in private-sprint delegation needs (S7, S8).
    oauthClientApprovals: {
        companyId: { type: String, required: true },
        clientId: { type: String, required: true },
        clientName: { type: String, required: false },
        clientKind: { type: String, required: false },
        redirectHosts: { type: [String], required: false },
        status: { type: String, required: true },
        scopes: { type: [String], required: false },
        requestedScopes: { type: [String], required: false },
        privateSprints: { type: Boolean, required: false },
        requestedBy: { type: String, required: false },
        requestedAt: { type: Date, required: false },
        decidedBy: { type: String, required: false },
        decidedAt: { type: Date, required: false },
        revokedBy: { type: String, required: false },
        revokedAt: { type: Date, required: false },
        updatedAt: { type: Date, required: false },
    },
    // One document per workspace (_id "workspace"): the hosts its agents may fetch when
    // AGENT_EGRESS_ALLOWLIST is on (Modules/Agents/engine/egressAllowlist.js).
    egressAllowlists: {
        _id: { type: String, required: true },
        hosts: { type: [String], required: false },
        updatedBy: { type: String, required: false },
        updatedAt: { type: Date, required: false },
        // Moves on with every save; a save names the version it read, so two console tabs cannot drop each other's hosts.
        version: { type: Number, required: false },
    },
    // One row per workspace and connector, or per person and connector when the connection is a person's own
    // (Modules/Agents/connectors). Tokens live in `secrets` by handle, never here.
    // Rows from before the connector module (task 056) have `connector` and `secretHandles`; module rows have
    // `provider`, `handles` and the rest of 063's contract section 6. Task 073 migrates the old rows.
    connectorConnections: {
        connector: { type: String, required: false },
        companyId: { type: String, required() { return typeof this.provider === 'string'; } },
        provider: { type: String, required: false },
        products: { type: [String], default: undefined, required: false },
        // api | mcp: how the provider is reached
        kind: { type: String, required: false },
        // registered_app | self_register | personal_token: how the person signed in
        signIn: { type: String, required: false },
        // The person a personal connection belongs to; absent on a workspace connection.
        userId: { type: String, required: false },
        // { bot_token: 'sec_…', signing_secret: 'sec_…' } or { refresh_token: 'sec_…', access_token: 'sec_…' }
        secretHandles: { type: Object, default: {}, required: false },
        secretSetAt: { type: Object, default: {}, required: false },
        team: { type: Object, required: false },
        // [{ id, name, member }] as the provider listed them when the token was saved or the list refreshed
        channels: { type: Array, default: [], required: false },
        channelsFetchedAt: { type: Date, required: false },
        // [{ id, name, read, post }] the channels an owner or admin chose and what agents may do in each; a row
        // without the two ticks is from before reading existed and means post only
        allowedChannels: { type: Array, default: [], required: false },
        // connected | broken, and for a person's connection also pending | reauth_required | revoked
        status: { type: String, default: 'connected', required: false },
        brokenReason: { type: String, required: false },
        lastError: { type: String, required: false },
        brokenAt: { type: Date, required: false },
        // What the provider granted, and the account the person connected: { id, label } on module rows,
        // { email, sub } on older ones
        scopes: { type: [String], default: undefined, required: false },
        account: { type: Object, required: false },
        // [{ key, permission }] for a REST app's tools whose owner chose other than the default (task 115)
        toolPermissions: { type: Array, default: undefined, required: false },
        // Retired by task 115; kept declared so migration 089 can find and unset it under strict queries
        toolsOff: { type: [String], default: undefined, required: false },
        // { source: 'instance' | 'company', appId }: appId is the connector_apps id, null for the instance app
        app: { type: Object, required: false },
        // { access: 'sec_…', refresh: 'sec_…' } secrets store handles of a module row
        handles: { type: Object, required: false },
        backoffUntil: { type: Date, required: false },
        accessExpiresAt: { type: Date, required: false },
        connectedAt: { type: Date, required: false },
        lastUsedAt: { type: Date, required: false },
        lastRefreshedAt: { type: Date, required: false },
        // { stateHash, verifier, sessionId, origin } of a connect attempt in progress; cleared when it is used
        oauth: { type: Object, required: false },
        disconnectedAt: { type: Date, required: false },
        // self | admin | member_removed | server_removed, or on a row that only carries a revoke: reconnected | late_grant
        disconnectedBy: { type: String, required: false },
        // { handles, attempts, nextAt, by } on a closed row whose grant the provider has not yet revoked; the sweep retries it
        revokeRetry: { type: Object, required: false },
        lastPostAt: { type: Date, required: false },
        lastReadAt: { type: Date, required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // A workspace's own OAuth app for one provider; it wins over the instance's CONNECTOR_<ID>_* app (FR-5).
    connectorApps: {
        companyId: { type: String, required: true },
        provider: { type: String, required: true },
        clientId: { type: String, required: true },
        secretHandle: { type: String, required: true },
        // Browser-safe values a provider also needs, such as Google Picker's { apiKey, appId }
        extra: { type: Object, required: false },
        setBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedAt: { type: Date, required: true },
    },
    // One document per connection, caller and day, incremented in place (FR-28, FR-29).
    connectorUsage: {
        companyId: { type: String, required: true },
        connectionId: { type: String, required: true },
        userId: { type: String, required: true },
        // { type: 'agent' | 'mcp' | 'chat', id }
        actor: { type: Object, required: true },
        day: { type: String, required: true },
        reads: { type: Number, default: 0, required: false },
        writeProposals: { type: Number, default: 0, required: false },
    },
    // The client an MCP server registered for this workspace when it signs clients up itself, reused by every member (FR-41).
    connectorRegistrations: {
        companyId: { type: String, required: true },
        provider: { type: String, required: true },
        clientId: { type: String, required: true },
        // Empty for a public client, which proves itself with PKCE alone
        secretHandle: { type: String, default: '', required: false },
        // dcr: dynamic client registration
        method: { type: String, required: true },
        // A different APIURL needs a new registration, since the server checks the callback against it
        redirectUri: { type: String, required: true },
        registeredBy: { type: String, required: true },
        registeredAt: { type: Date, required: true },
    },
    // A workspace's review of an MCP server's tool: what it looked like when reviewed and whether it is on (FR-44, FR-54).
    connectorTools: {
        companyId: { type: String, required: true },
        provider: { type: String, required: true },
        // The server's own tool name
        tool: { type: String, required: true },
        // The shape the server describes now, and the one a person last reviewed
        shape: { type: String, required: true },
        reviewedShape: { type: String, default: '', required: false },
        // new | changed | reviewed
        state: { type: String, required: true },
        // read | write, decided by the reviewer
        access: { type: String, default: 'write', required: false },
        enabled: { type: Boolean, default: false, required: false },
        // A custom server's tool as its reviewer accepted it: the words a model is shown and the arguments it takes
        label: { type: String, required: false },
        description: { type: String, required: false },
        inputSchema: { type: Object, required: false },
        reviewedBy: { type: String, default: '', required: false },
        reviewedAt: { type: Date, required: false },
        seenAt: { type: Date, required: true },
    },
    // One tool of one member's connection to a built-in MCP app, as its server last listed it (task 115)
    connectionTools: {
        companyId: { type: String, required: true },
        connectionId: { type: String, required: true },
        userId: { type: String, required: true },
        provider: { type: String, required: true },
        tool: { type: String, required: true },
        // The server's own words, shown as outside content
        description: { type: String, default: '', required: false },
        inputSchema: { type: Object, required: false },
        usable: { type: Boolean, default: true, required: false },
        shape: { type: String, required: true },
        // The shape the connection's owner last looked at; the tool is changed while it differs from shape
        seenShape: { type: String, required: true },
        changed: { type: Boolean, default: false, required: false },
        noticedShape: { type: String, default: '', required: false },
        gone: { type: Boolean, default: false, required: false },
        // read | write, from the server's readOnlyHint
        access: { type: String, required: true },
        // What readOnlyHint last said, so a flip of it flags the tool as changed
        hinted: { type: String, required: false },
        // allow | chat | approval | blocked
        permission: { type: String, required: true },
    },
    // A workspace's own MCP server, added by its address (task 096); members connect to it as `custom_<_id>`.
    connectorServers: {
        companyId: { type: String, required: true },
        name: { type: String, required: true },
        url: { type: String, required: true },
        // self_register | registered_app | personal_token
        signIn: { type: String, required: true },
        // The sign-in addresses its metadata named: authorizeUrl, tokenUrl, revokeUrl, pkce, registration, registrationUrl
        auth: { type: Object, required: false },
        scopes: { type: [String], default: undefined, required: false },
        hosts: { type: [String], required: true },
        // The hosts this server put on the workspace egress list, taken off again when it is removed
        egressAdded: { type: [String], default: undefined, required: false },
        // A registered app's client; its secret is in the secrets store by handle
        clientId: { type: String, default: '', required: false },
        secretHandle: { type: String, default: '', required: false },
        // active | needs_app
        status: { type: String, required: true },
        // True while an admin has yet to approve a server its adder may only add with approval (task 116)
        awaitingApproval: { type: Boolean, required: false },
        // The picture the app's address shows the world, as a data address, and when it was last looked for
        icon: { type: String, default: '', required: false },
        iconCheckedAt: { type: Date, required: false },
        iconFinder: { type: Number, required: false },
        addedBy: { type: String, required: true },
        updatedBy: { type: String, required: false },
        createdAt: { type: Date, required: true },
        updatedAt: { type: Date, required: true },
    },
    // An owner or admin's daily limit for the workspace, a member or an agent; a field left out falls to the wider
    // limit, then to the default in Modules/Connectors/quotas.js (FR-29).
    connectorQuotas: {
        companyId: { type: String, required: true },
        // workspace | member | agent
        scope: { type: String, required: true },
        targetId: { type: String, default: '', required: false },
        reads: { type: Number, required: false },
        writeProposals: { type: Number, required: false },
        agentReads: { type: Number, required: false },
        setBy: { type: String, required: true },
        updatedAt: { type: Date, required: true },
    },
    // Instance-wide, in the global database: patterns the owner added to the instruction guard on top of
    // the built-in list (Modules/AICore/instructionPatterns.js).
    instructionPatterns: {
        source: { type: String, required: true },
        note: { type: String, required: false },
        addedBy: { type: String, required: false },
        addedAt: { type: Date, required: false },
    },
    // A PC that runs its owner's agents with AlianHub Agents (Modules/Agents/computers.js). installId is made by the app,
    // so a restart finds the same record; sessionId is the sign-in it registered under, ended when the PC is removed.
    agentComputers: {
        ownerId: { type: String, required: true },
        name: { type: String, required: true },
        installId: { type: String, required: true },
        appVersion: { type: String, required: false },
        sessionId: { type: String, required: false },
        lastSeenAt: { type: Date, required: false },
        removedAt: { type: Date, required: false },
        removedBy: { type: String, required: false },
        // { [agentId]: true | false }, this PC's own switch; unset is on for the owner's agents, off for shared ones
        agentSwitches: { type: Object, required: false },
    },
    // A lead and one to five helpers that work one job together on their owner's PC (Modules/Agents/teams.js).
    agentTeams: {
        ownerId: { type: String, required: true },
        name: { type: String, required: true },
        leadId: { type: String, required: true },
        helperIds: { type: [String], default: undefined, required: true },
        folderName: { type: String, required: false },
        // What the team is for, up to 500 characters; optional
        description: { type: String, required: false },
        // 'owner' in v1: only the person who made it sees and uses it
        visibility: { type: String, default: 'owner', required: false },
        deletedAt: { type: Date, required: false },
    },
    // An outside agent delegated a task (Modules/AgentSessions, EXTERNAL_AGENT_SESSIONS). state is offered, active,
    // completed, failed, revoked or unresponsive; the handle is stored only as a hash and dies with the offer.
    agentSessions: {
        taskId: { type: String, required: true },
        projectId: { type: mongoose.Schema.Types.Mixed, required: false, set: objectIdIfHex },
        sprintId: { type: String, required: false },
        taskKey: { type: String, required: false },
        taskName: { type: String, required: false },
        clientId: { type: String, required: true },
        clientName: { type: String, required: false },
        grantId: { type: String, required: true },
        delegatedBy: { type: String, required: true },
        assignedDelegator: { type: Boolean, required: false },
        privateSprint: { type: Boolean, required: false },
        state: { type: String, required: true },
        reason: { type: String, required: false },
        handleHash: { type: String, required: false },
        handleExpiresAt: { type: Date, required: false },
        tainted: { type: Boolean, required: false },
        // Set when a workflow's external_agent step opened the session; the step waits on it.
        workflowRunId: { type: String, required: false },
        workflowStepId: { type: String, required: false },
        createdAt: { type: Date, required: true },
        deliveredAt: { type: Date, required: false },
        firstActivityAt: { type: Date, required: false },
        lastActivityAt: { type: Date, required: false },
        endedAt: { type: Date, required: false },
        activityCount: { type: Number, required: false },
        activities: {
            type: [{
                _id: false,
                type: { type: String, required: true },
                text: { type: String, required: false },
                at: { type: Date, required: true },
            }],
            required: false,
        },
    },
    // Where a workspace announces delegations to one outside client: an https URL and the HMAC secret that signs each
    // announcement, by handle when SECRETS_STORE is on and on the row otherwise.
    agentSessionEndpoints: {
        clientId: { type: String, required: true },
        url: { type: String, required: true },
        secret: { type: String, required: false },
        secretHandle: { type: String, required: false },
        updatedBy: { type: String, required: false },
        updatedAt: { type: Date, required: false },
    },
    // One person's Ask conversation (Modules/AI/askThreads). Private to ownerId, admins included; a turn keeps only the
    // ids of what it cited, so reopening a thread re-reads each source under the reader's access of the day.
    askThreads: {
        ownerId: { type: String, required: true },
        title: { type: String, required: false, default: '' },
        // A thread saved before this field existed has none, and counts as titled by its question.
        titleBy: { type: String, required: false, enum: ['question', 'model', 'person'], default: 'question' },
        pinnedAt: { type: Date, required: false, default: null },
        turns: {
            type: [{
                _id: false,
                turnId: { type: String, required: true },
                question: { type: String, required: true },
                answer: { type: String, required: false, default: '' },
                mode: { type: String, required: false, default: 'ask' },
                model: { type: String, required: false, default: '' },
                cited: {
                    type: [{
                        _id: false,
                        kind: { type: String, required: true },
                        sourceId: { type: String, required: true },
                        ref: { type: String, required: false, default: '' },
                    }],
                    required: false,
                },
                // Ids of the connected app changes this turn filed (agentProposals), so a reopened chat shows their cards
                proposals: { type: [String], required: false, default: undefined },
                createdAt: { type: Date, required: true },
            }],
            required: false,
        },
        turnCount: { type: Number, required: false, default: 0 },
        lastTurnAt: { type: Date, required: false },
        // [{ key, connectionId, at }]: tools set to "Allow for this chat" that the owner approved once in this thread (task 115)
        connectorGrants: { type: Array, default: undefined, required: false },
    },
    // The answer one viewer got from an Ask card on a dashboard (Modules/AI/askCard). It was built from what userId could
    // open, so it is only ever read back by userId; cited keeps ids alone and they are re-read under that reader's access.
    dashboardCardAnswers: {
        dashboardId: { type: String, required: true },
        cardUid: { type: String, required: true },
        userId: { type: String, required: true },
        question: { type: String, required: true },
        projectId: { type: String, required: false, default: '' },
        answer: { type: String, required: false, default: '' },
        cited: {
            type: [{
                _id: false,
                kind: { type: String, required: true },
                sourceId: { type: String, required: true },
                ref: { type: String, required: false, default: '' },
            }],
            required: false,
        },
        askedAt: { type: Date, required: true },
        autoAskedAt: { type: Date, required: false },
    },
    // The summary or the area an AI column shows for a task (Modules/AI/taskAiValues): one per task and kind, with what
    // it was made from (basis: the comment count, or a fingerprint of the task text and labels), when, and who asked.
    // The text is derived from the task and its thread, so it is removed with them and read only through a task read.
    taskAiValues: {
        taskId: { type: String, required: true },
        kind: { type: String, required: true },
        value: { type: mongoose.Schema.Types.Mixed, required: false },
        basis: { type: String, required: false, default: '' },
        madeAt: { type: Date, required: true },
        madeBy: { type: String, required: false, default: '' },
    },
    // One person's thumbs up or down on an AI answer (Modules/AI/feedback). Never the question; the answer and its
    // cited ids only when the person ticked "include the answer" (shared).
    aiFeedback: {
        userId: { type: String, required: true },
        feature: { type: String, required: true },
        kind: { type: String, required: true },
        itemId: { type: String, required: true },
        threadId: { type: String, required: false, default: '' },
        runId: { type: String, required: false, default: '' },
        model: { type: String, required: false, default: '' },
        rating: { type: String, required: true },
        reasons: { type: [String], required: false, default: [] },
        note: { type: String, required: false, default: '' },
        via: { type: String, required: false, default: 'thumbs' },
        shared: { type: Boolean, required: false, default: false },
        answer: { type: String, required: false, default: '' },
        sources: {
            type: [{
                _id: false,
                kind: { type: String, required: true },
                sourceId: { type: String, required: true },
                ref: { type: String, required: false, default: '' },
            }],
            required: false,
            default: [],
        },
        createdAt: { type: Date, required: true },
        updatedAt: { type: Date, required: false },
    },
    // A held-out eval run from the AI quality page (Modules/AI/quality): counts and the failing cases only.
    aiEvalRuns: {
        suite: { type: String, required: true },
        passed: { type: Number, required: true },
        total: { type: Number, required: true },
        failures: {
            type: [{
                _id: false,
                question: { type: String, required: true },
                expected: { type: [String], required: false, default: [] },
                got: { type: [String], required: false, default: [] },
            }],
            required: false,
            default: [],
        },
        ranBy: { type: String, required: true },
        ranAt: { type: Date, required: true },
    },
    // Who a project's AI assignment rules name, and when (Modules/AssignmentRules). One row per project.
    assignmentRules: {
        projectId: { type: String, required: true },
        entries: {
            type: [{
                _id: false,
                userId: { type: String, required: true },
                when: { type: String, required: true },
            }],
            default: [],
            required: false,
        },
        fallbackUserId: { type: String, required: false, default: null },
        onCreate: { type: Boolean, required: false, default: true },
        onChange: { type: Boolean, required: false, default: false },
        mode: { type: String, required: false, default: 'suggest' },
        revision: { type: Number, required: false, default: 1 },
        updatedBy: { type: String, required: false },
        updatedAt: { type: Date, required: false },
        // The dispatcher (Modules/AssignmentRules/dispatcher): { mode: off | suggest | apply, threshold, modelGuess, roles: ['blueprint/slug'],
        // rules: [{ id?, role, when: { taskTypeKeys, tags, priorities, statusKeys, sprintIds, fields: [{ id, value }] } }], revision, updatedBy, updatedAt }
        dispatcher: { type: Object, required: false },
        // What each team pack applied here, so its undo takes back only that (Modules/AssignmentRules/dispatcher/packs.js):
        // [{ applyId, blueprint, projectIds, roles, rules: [{ id, role, when }], proposalId, fieldProposalId, fieldNames, modeWas, waitingRules: [{ role, tag, proposalId }],
        //    agents: { made, widened: [{ agentId, projectIds }] }, skills, by, at }]
        teamPacks: { type: Array, default: undefined, required: false },
    },
    // One decision per task revision: what the rules chose, why, and what became of it. `inputHash` covers the task text
    // and the rule revision, so the same task is never decided twice for the same input.
    assignmentDecisions: {
        taskId: { type: String, required: true },
        projectId: { type: String, required: true },
        inputHash: { type: String, required: true },
        trigger: { type: String, required: false, default: 'create' },
        state: { type: String, required: true },
        mode: { type: String, required: false, default: 'suggest' },
        userId: { type: String, required: false, default: null },
        source: { type: String, required: false, default: null },
        rejectedUserId: { type: String, required: false, default: null },
        reason: { type: String, required: false, default: '' },
        model: { type: String, required: false, default: '' },
        rulesRevision: { type: Number, required: false, default: 0 },
        rulesBy: { type: String, required: false, default: '' },
        resolvedBy: { type: String, required: false, default: '' },
        resolvedAt: { type: Date, required: false },
        createdAt: { type: Date, required: false },
        updatedAt: { type: Date, required: false },
    },
    // Which role the dispatcher routed a task to, why, and what a lead made of it (Modules/AssignmentRules/dispatcher).
    // state: suggested | needs_routing | applied | accepted | dismissed | routed | superseded. `inputHash` covers the task fields the rules read
    // and the dispatcher revision, so a task is routed once per input.
    dispatchDecisions: {
        taskId: { type: String, required: true },
        projectId: { type: String, required: true },
        inputHash: { type: String, required: true },
        trigger: { type: String, required: false, default: 'create' },
        state: { type: String, required: true },
        mode: { type: String, required: false, default: 'suggest' },
        role: { type: String, required: false, default: null },
        source: { type: String, required: false, default: null },
        ruleIndex: { type: Number, required: false, default: null },
        confidence: { type: Number, required: false, default: null },
        reason: { type: String, required: false, default: null },
        agentId: { type: String, required: false, default: null },
        skipped: { type: Array, required: false, default: [] },
        taskTypeKey: { type: Number, required: false, default: null },
        chosenRole: { type: String, required: false, default: null },
        resolvedBy: { type: String, required: false, default: '' },
        resolvedAt: { type: Date, required: false },
        createdAt: { type: Date, required: false },
        updatedAt: { type: Date, required: false },
    },
    // One person's AI memory (Modules/AI/aiProfile): private to ownerId, admins included, and read only into
    // prompts that person starts.
    aiProfiles: {
        ownerId: { type: String, required: true },
        enabled: { type: Boolean, required: false, default: true },
        nickname: { type: String, required: false, default: '' },
        role: { type: String, required: false, default: '' },
        preferences: { type: String, required: false, default: '' },
        facts: {
            type: [{
                _id: false,
                id: { type: String, required: true },
                text: { type: String, required: true },
                source: { type: String, required: false, default: 'manual' },
                createdAt: { type: Date, required: false },
            }],
            required: false,
        },
    },
    // Client invoices raised against a project (handoff 19c). Distinct from the
    // global `invoices` collection, which is AlianHub's own subscription billing.
    // Every line keeps the ids it was drafted from so a client question about a
    // number can be answered by opening the tasks or the time logs behind it.
    projectInvoices: {
        ProjectID: { type: mongoose.Schema.Types.ObjectId, required: true },
        number: { type: String, required: true },
        clientName: { type: String, default: '', required: false },
        // 'milestone' | 'month'
        source: { type: String, default: 'milestone', required: false },
        periodStart: { type: Date, required: false },
        periodEnd: { type: Date, required: false },
        issuedDate: { type: Date, required: false },
        dueDate: { type: Date, required: false },
        // [{ id, kind, label, detail, qtyMilli, unitMinor, amountMinor,
        //    milestoneId, taskIds, timelogIds }]
        lines: { type: Array, default: [], required: false },
        currency: { type: String, default: 'USD', required: false },
        currencySymbol: { type: String, default: '$', required: false },
        taxLabel: { type: String, default: '', required: false },
        taxRateBp: { type: Number, default: 0, required: false },
        subtotalMinor: { type: Number, default: 0, required: false },
        taxMinor: { type: Number, default: 0, required: false },
        totalMinor: { type: Number, default: 0, required: false },
        // 'draft' | 'sent' | 'paid'
        status: { type: String, default: 'draft', required: false },
        sentAt: { type: Date, required: false },
        paidAt: { type: Date, required: false },
        notes: { type: String, default: '', required: false },
        createdBy: { type: String, required: false },
        updatedBy: { type: String, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false },
    },
    // Retrieval corpus written by Modules/Knowledge/ingest: one row per chunk of a source document.
    knowledgeChunks: {
        companyId: { type: String, required: true },
        sourceType: { type: String, required: true },
        sourceId: { type: String, required: true },
        ordinal: { type: Number, required: true },
        projectId: { type: mongoose.Schema.Types.ObjectId, required: false, default: null },
        sprintId: { type: mongoose.Schema.Types.ObjectId, required: false, default: null },
        taskId: { type: String, required: false, default: '' },
        participants: { type: [String], required: false, default: [] },
        visibility: { type: String, required: false, default: 'project' },
        createdBy: { type: String, required: false, default: '' },
        // Pages only: the user ids the page is shared with by name.
        sharedWith: { type: [String], required: false, default: [] },
        // 'human' | 'agent'
        authorKind: { type: String, required: false, default: 'human' },
        // 'member' | 'agent' | 'external', the taint contract of Modules/Agents/taint.js; absent on chunks older than the field reads as not external.
        origin: { type: String, required: false },
        title: { type: String, required: false, default: '' },
        headingPath: { type: [String], required: false, default: [] },
        text: { type: String, required: false, default: '' },
        // UTF-8 length of `text`, stored so the console's figures are summed from an index instead of from the text.
        textBytes: { type: Number, required: false },
        contentHash: { type: String, required: true },
        // The vector for `text` under `embeddingModel`; empty until a hybrid company embeds it.
        embedding: { type: [Number], required: false, default: [] },
        embeddingModel: { type: String, required: false, default: null },
        deleted: { type: Boolean, required: false, default: false },
        deletedAt: { type: Date, required: false, default: null },
        // 'task' marks a comment left out because its task is deleted, which is how a restore is told apart from a move.
        tombstoneReason: { type: String, required: false, default: '' },
        // Files only: the storage key the text was extracted from, how many chunks that text made, and how many extractions have failed.
        fileKey: { type: String, required: false },
        pieceCount: { type: Number, required: false },
        extractAttempts: { type: Number, required: false },
        // Set while a file is owed an extraction (queued, or a retry due then); cleared once its sync is done.
        extractDueAt: { type: Date, required: false },
        // The source row's updatedAt when it was read, so a slower, older read never overwrites a newer one.
        sourceUpdatedAt: { type: Date, required: false },
        embedLeaseUntil: { type: Date, required: false },
        embedLeaseOwner: { type: String, required: false },
        // Agent memory only (sourceType 'memory'): the scope, the agent whose runs alone read it, and what it was formed from.
        scope: { type: String, required: false },
        agentId: { type: String, required: false },
        projectIds: { type: [String], required: false, default: undefined },
        runId: { type: String, required: false },
        startedBy: { type: String, required: false },
        // Read only by runs of the person in startedBy: the note formed outside any project, or from content outside the workspace.
        starterOnly: { type: Boolean, required: false },
        tainted: { type: Boolean, required: false },
        taintRefs: { type: [String], required: false, default: undefined },
        derivedFrom: { type: [String], required: false, default: undefined },
        derivedAuthors: { type: [String], required: false, default: undefined },
        derivedOnlyPrivateOf: { type: String, required: false },
    },
    // What an erasure keeps out of the index for good: one document, one task's comments and files, or one person's private pages and comments.
    knowledgeExclusions: {
        companyId: { type: String, required: true },
        // 'document' | 'task' | 'author'
        kind: { type: String, required: true },
        sourceType: { type: String, required: false, default: '' },
        sourceId: { type: String, required: false, default: '' },
        userId: { type: String, required: false, default: '' },
        reason: { type: String, required: false, default: 'erased' },
        erasedAt: { type: Date, required: false },
        erasedBy: { type: String, required: false, default: '' },
        erasedChunks: { type: Number, required: false, default: 0 },
    },
    // Backfill progress per source type, one row per tenant database.
    knowledgeIndexState: {
        companyId: { type: String, required: true },
        sourceType: { type: String, required: true },
        // 'running' | 'catching-up' | 'complete' | 'failed'
        status: { type: String, required: false, default: 'running' },
        cursor: { type: String, required: false, default: '' },
        indexed: { type: Number, required: false, default: 0 },
        skipped: { type: Number, required: false, default: 0 },
        startedAt: { type: Date, required: false },
        finishedAt: { type: Date, required: false, default: null },
        lastRunAt: { type: Date, required: false },
        // The service identity the last run was recorded under (STEP_CREDENTIALS), e.g. service:indexer.
        lastRunBy: { type: String, required: false },
        error: { type: String, required: false, default: '' },
        // Written while the indexer is on; a stale one means events may have been dropped while it was off.
        lastSeenOnAt: { type: Date, required: false },
        catchUpFrom: { type: Date, required: false, default: null },
        catchUpPass: { type: Number, required: false, default: 0 },
        // When the source's chunks were given their origin, so the fill runs once.
        originFilledAt: { type: Date, required: false },
        reindexStatus: { type: String, required: false, default: '' },
        reindexCursor: { type: String, required: false, default: '' },
        reindexSynced: { type: Number, required: false, default: 0 },
        reindexRequestedAt: { type: Date, required: false },
        reindexRequestedBy: { type: String, required: false },
        reindexFinishedAt: { type: Date, required: false },
        reindexError: { type: String, required: false, default: '' },
        reindexFailures: { type: Number, required: false, default: 0 },
        reindexOwner: { type: String, required: false, default: '' },
        reindexLeaseUntil: { type: Date, required: false, default: null },
    },
    // Submissions arriving through a public intake form
    intakeItems: {
        publicShareId: { type: mongoose.Schema.Types.ObjectId, required: true },
        name: { type: String, required: false },
        email: { type: String, required: false },
        title: { type: String, required: true },
        description: { type: String, required: false },
        status: { type: String, required: true },
        taskId: { type: mongoose.Schema.Types.ObjectId, required: false },
    },
    // GLOBAL-DB lookup: public share token -> tenant (no auth context on
    // public requests, so the token must resolve the company first)
    publicShareIndex: {
        token: { type: String, required: true },
        companyId: { type: String, required: true },
        shareId: { type: mongoose.Schema.Types.ObjectId, required: true },
    },
    // Outgoing webhook registrations (per-company) — managed by
    // Modules/Webhooks/controller.js, delivered by dispatcher.js
    webhooks: {
        name: {
            type: String,
            required: true,
        },
        url: {
            type: String,
            required: true,
        },
        // Subscribed event names, or ['*'] for everything.
        events: {
            type: Array,
            default: [],
            required: true,
        },
        // HMAC secret — generated server-side, returned once on create. Absent when
        // secretHandle names the row in `secrets` that holds it (SECRETS_STORE).
        secret: {
            type: String,
            required: false,
        },
        secretHandle: {
            type: String,
            required: false,
        },
        // Set by the dispatcher while the signing secret will not resolve, cleared by the next delivery it can sign.
        needsAttention: {
            type: String,
            required: false,
        },
        active: {
            type: Boolean,
            default: true,
            required: false,
        },
        // Outbound payload shape: 'json' (raw, default), 'slack' (Block Kit),
        // or 'discord' (embed) — lets a hook target a Slack/Discord incoming
        // webhook directly without a transform service.
        format: {
            type: String,
            default: "json",
            required: false,
        },
        createdBy: {
            type: String,
            required: false,
        },
        lastStatus: {
            type: Number,
            required: false,
        },
        lastDeliveredAt: {
            type: Date,
            required: false,
        },
    },
    // Delivery log per webhook attempt — written by the dispatcher only.
    webhookLogs: {
        webhookId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
        },
        event: {
            type: String,
            required: true,
        },
        statusCode: {
            type: Number,
            required: false,
        },
        success: {
            type: Boolean,
            required: true,
        },
        durationMs: {
            type: Number,
            required: false,
        },
        attempt: {
            type: Number,
            required: false,
        },
        error: {
            type: String,
            required: false,
        },
    },
    users: {
        // Set only by scripts/demo; demo:unseed deletes nothing without it.
        demo: { type: Boolean, required: false },
        // Set only by scripts/seed-scale.js; its --drop deletes no user without it.
        scaleSeed: { type: String, required: false },
        // Set only by scripts/demo/industries on the people it makes; its --drop deletes no user without it.
        demoShowcase: { type: String, required: false },
        "legacyId": {
            type: String,
            required: false
        },
        Employee_Email: {
            type: String,
            required: false,
        },
        Employee_FName: {
            type: String,
            required: false,
        },
        Employee_LName: {
            type: String,
            required: false,
        },
        Employee_Name: {
            type: String,
            required: false,
        },
        Time_Format: {
            type: String,
            required: false,
        },
        Time_Zone: {
            type: String,
            required: false,
        },
        isActive: {
            type: Boolean,
            required: false,
        },
        isOnline: {
            type: Boolean,
            required: false,
        },
        verificationToken: {
            type: String,
            required: false
        },
        verificationTokenTime: {
            type: Date,
            required: false
        },
        AssignCompany: {
            type: Array,
            required: false
        },
        Employee_profileImage: {
            type: String,
            required: false
        },
        Employee_profileImageURL: {
            type: String,
            required: false
        },
        webTokens: {
            type: Array,
            required: false
        },
        forgotPasswordToken: {
            type: String,
            required: false
        },
        forgotPasswordTokenTime: {
            type: Date,
            required: false
        },
        lastActive: {
            type: Date,
            required: false
        },
        isEmailVerified: {
            type: Boolean,
            required: true
        },
        customerId: {
            type: String,
            required: false
        },
        customerIds: {
            type: Array,
            required: false
        },
        isProductOwner: {
            type: Boolean,
            required: false
        },
        isVesionUpdate: {
            type: Boolean,
            required: false
        },
        tour: {
            type: Object,
            required: false
        },
        // Written only by PUT /api/v2/users/onboarding (Modules/Users/onboarding.js). It was once
        // $set through /api/v1/user while undeclared, and this strict schema dropped every write.
        homeChecklist: {
            dismissed: { type: Boolean, required: false },
            openedProject: { type: Boolean, required: false },
            completedTask: { type: Boolean, required: false },
            loggedTime: { type: Boolean, required: false },
            reviewedPermissions: { type: Boolean, required: false },
            chosenApps: { type: Boolean, required: false },
            viewedBoard: { type: Boolean, required: false },
            viewedNotifications: { type: Boolean, required: false },
            importedWork: { type: Boolean, required: false },
            openedMyWork: { type: Boolean, required: false },
            viewedShortcuts: { type: Boolean, required: false },
            connectAiSkipped: { type: Boolean, required: false },
            toursOffered: { type: [String], required: false, default: undefined }
        },
        // mode has no default on purpose: see newAccountNavPreferences in Modules/Users/helpers/navPreferencesRules.js.
        navPreferences: {
            pinned: { type: [String], required: false, default: undefined },
            mode: { type: String, required: false }
        },
        accessibilityPreferences: {
            singleKeyShortcuts: { type: Boolean, required: false }
        },
        // Written by Settings > Language (frontend/src/views/Settings/Language/localePrefs.js).
        localePreferences: {
            language: { type: String, required: false },
            numerals: { type: String, required: false },
            dateFormat: { type: String, required: false },
            numberFormat: { type: String, required: false },
            weekStart: { type: String, required: false },
            currency: { type: String, required: false }
        },
        // Stars across companies live on the global user record, so each entry names its company.
        favourites: {
            type: [new mongoose.Schema({
                companyId: { type: String, required: true },
                type: { type: String, required: true },
                id: { type: String, required: true },
                addedAt: { type: Date, required: false }
            }, { _id: false })],
            required: false,
            default: undefined
        },
        // Written only by PUT /api/v2/users/home-cards (Modules/Users/homeCards.js).
        // A saved layout replaces hidden, which only users who never rearranged Home still carry.
        homeCards: {
            hidden: { type: [String], required: false, default: undefined },
            layout: { type: [String], required: false, default: undefined }
        },
        languageCode: {
            type: String,
            required: false,
            default: "en"
        },
        lastSelectedCompany: {
            type: String,
            required: false,
            default: ""
        },
        workingHours: {
            type: Object,
            required: false
        },
        // Personal coding-agent link (27b): { mode, provider, linkedAt, label, email }
        agentAccount: {
            type: Object,
            required: false
        },
        // Written by the JWT middleware at most once an hour (Config/lastSeen.js), for the platform usage report.
        lastSeenAt: { type: Date, required: false },
        // HOSTING_MODE=managed: an owner the platform created without a password; set until the activation link is used.
        activationPending: { type: Boolean, required: false },
        // HOSTING_MODE=managed: the one AlianHub Support account (Modules/Platform/supportSession.js), never a seat.
        isSupportUser: { type: Boolean, required: false },
        supportSession: { type: Object, required: false }
    },
    adminDetail: {
        companyName: {
            type: String,
            required: true
        },
        address1: {
            type: String,
            required: true,
        },
        address2: {
            type: String,
            required: false,
        },
        country: {
            type: String,
            required: true,
        },
        state: {
            type: String,
            required: true,
        },
        city: {
            type: String,
            required: true,
        },
        pincode: {
            type: String,
            required: true,
        }
    },
    wasabicredentials: {
        accessKeyId: {
            type: String,
            required: true
        },
        secretAccessKey: {
            type: String,
            required: true
        }
    },
    ProjectTemplate: {
        AssigneeUserId: {
            type: Array,
            required: true
        },
        Description: {
            type: String,
            required: false
        },
        LeadUserId: {
            type: Array,
            required: true
        },
        ProjectCurrency: {
            type: Map,
            required: true
        },
        TaskTypeTemplateId: {
            type: String,
            required: false
        },
        TemplateCategory: {
            type: Map,
            required: false
        },
        TemplateName: {
            type: String,
            required: true
        },
        TemplateRequiredComponent: {
            type: Array,
            required: true
        },
        TemplateTaskActiveKey: {
            type: Array,
            required: false
        },
        TemplateTaskCloseKey: {
            type: Number,
            required: false
        },
        TemplateTaskDoneKey: {
            type: Array,
            required: false
        },
        TemplateTaskStatusId: {
            type: String,
            required: false
        },
        TemplateTaskType: {
            type: Array,
            required: true
        },
        apps: {
            type: Array,
            required: true
        },
        projectStatusData: {
            type: Array,
            required: true
        },
        taskStatusData: {
            type: Array,
            required: true
        }
    },
    timeTrackerDownload: {
        downloadUrl: {
            type: String,
            required: true
        },
        description: {
            type: String,
            required: false
        },
        type: {
            type: String,
            required: true
        },
        title: {
            type: String,
            required: true
        },
        version: {
            type: String,
            required: true
        }
    },
    companies: {
        // { by, anchor } — set only by scripts/seed-scale.js, which writes to and drops no company without it.
        scaleSeed: { type: Object, required: false },
        // { by, key, industry, guidePageId } — set only by scripts/demo/industries, which writes to and drops no company without it.
        demoShowcase: { type: Object, required: false },
        // The id of the migration that wrote this row for a workspace opened without one; its down() deletes no row without it.
        rowRepairedBy: { type: String, required: false },
        // { allowedModes: ['workspace','personal','local'], requireCheckBeforeDone, connectedPaused, connectedPausedBy, connectedPausedAt }
        agentPolicy: {
            type: Object,
            required: false
        },
        agentUndoHours: {
            type: Number,
            required: false
        },
        agentMonthlyBudgetUsd: {
            type: Number,
            required: false
        },
        // 0 or unset = no daily limit; the day is the UTC day
        agentDailyBudgetUsd: {
            type: Number,
            required: false
        },
        // { day: 'YYYY-MM-DD', '80': Date|null, '100': Date|null }
        agentDailyBudgetAlerts: {
            type: Object,
            required: false
        },
        // { month: 'YYYY-MM', '80': Date|null, '100': Date|null }
        agentBudgetAlerts: {
            type: Object,
            required: false
        },
        // { enabled, errorRatePct, errorMinRuns, approvalFloorPct, approvalDropPts, costForecastPct, queueAgeMinutes }
        agentAlerts: {
            type: Object,
            required: false
        },
        // { classes: { <task class>: { model?, qualityFloor?, latencyTargetMs? } }, updatedAt, updatedBy }
        // — the routing policy (Modules/AICore/routingPolicy.js); read only while AI_MODEL_ROUTER is on
        aiRoutingPolicy: {
            type: Object,
            required: false
        },
        // { <provider>: 'sec_…' } — per-workspace LLM API keys by secrets-store handle
        // (Modules/AICore/providerKeys.js); read only while TENANT_PROVIDER_KEYS is on
        aiProviderKeys: {
            type: Object,
            required: false
        },
        // { enabled: false, updatedAt, updatedBy } — the workspace "AI off" switch (Modules/AICore/aiSwitch.js);
        // absent or enabled:true is on. An Object for the same reason as knowledgeRetrieval below.
        aiSwitch: {
            type: Object,
            required: false
        },
        // { mode: 'on' | 'off' } — read by Modules/Knowledge/flag.js while KNOWLEDGE_RETRIEVAL is
        // "tenant" or "all"; absent is off under "tenant". An Object, not a nested path: a nested
        // path makes the company document a getter node-cache cannot clone, and every company read fails.
        knowledgeRetrieval: {
            type: Object,
            required: false
        },
        // { mode: 'on' | 'off' } — read by Modules/Knowledge/flag.js while KNOWLEDGE_INDEXER is "tenant" or "all".
        knowledgeIndexer: {
            type: Object,
            required: false
        },
        // { mode: 'off' | 'report' | 'enforce' } for browser sessions, read by Config/permissionEnforcement.js;
        // absent inherits PERMISSION_ENFORCEMENT_MODE. An Object for the same reason as knowledgeRetrieval.
        permissionEnforcement: {
            type: Object,
            required: false
        },
        "legacyId": {
            type: String,
            required: false
        },
        // Set before a deletion drops the database; every process refuses to open the company from then on.
        deletingAt: {
            type: Date,
            required: false
        },
        Cst_City: {
            type: String,
            required: false
        },
        Cst_Country: {
            type: String,
            required: true
        },
        Cst_CompanyName: {
            type: String,
            required: true
        },
        // What the team mainly does, answered once during setup. Decides which sample content the
        // company starts with, and which templates are worth showing first. Blank for every company
        // created before the question existed, which the code treats as "no preference".
        teamFocus: {
            type: String,
            default: ''
        },
        Cst_DialCode: {
            type: Map,
            required: true
        },
        Cst_LogTimeDays: {
            type: String,
            required: true
        },
        // Whether the desktop tracker is capped by a task's estimated hours (AHE-3831).
        // ON: a task needs an estimate to start, and the tracker auto-stops when the
        // estimate is met. OFF: neither gate applies and the tracker runs freely.
        //
        // Defaults to true so every company that predates this setting keeps the behaviour
        // it has today — an absent field must not silently switch the cap off.
        //
        // MUST stay declared: this schema is strict, so an undeclared path is dropped on
        // save and only shows up as a setting that will not stick after a reload.
        trackerEstimateLimit: {
            type: Boolean,
            required: false,
            default: true
        },
        // Weekday numbers (0 = Sunday) the company works; absent reads as Monday to Friday
        // (Modules/Company/helpers/workingDays.js). No default, so only a chosen week is stored.
        workingDays: {
            type: [Number],
            required: false,
            default: undefined
        },
        Cst_Phone: {
            type: String,
            required: false
        },
        Cst_State: {
            type: String,
            required: false
        },
        customerId: {
            type: String,
            required: false
        },
        isInactive: {
            type: Boolean,
            required: false
        },
        SubcriptionId: {
            type: String,
            required: false
        },
        totalData: {
            type: Map,
            required: true
        },
        totalProjects: {
            type: String,
            required: true
        },
        userId: {
            type : mongoose.Schema.Types.ObjectId,
            required : false
        },
        Cst_profileImage: {
            type : String,
            required : false
        },
        planFeature: {
            type: Map,
            required: false
        },
        // Per-company opt-in retention policy for time-tracker screenshots.
        // Map shape:
        //   enabled: Boolean
        //   maxAgeMonths: Number (3 | 6 | 12 | 24)
        //   enabledAt: Date
        //   enabledBy: String (userId)
        //   lastRunAt: Date
        //   lastRunStats: { deletedCount, failedCount, durationMs, cutoffIso }
        //   firstRunCompletedAt: Date (used to lift the first-run safety cap)
        //   runningSince: Date (advisory lock — set when a run starts, cleared on finish)
        screenshotRetention: {
            type: Map,
            required: false
        },
        // Per-company opt-in policy for auto-closing inactive projects (AHE-3798).
        // Applied nightly by Modules/projectClose/helper.js. Map shape:
        //   enabled: Boolean (default false)
        //   inactiveMonths: Number (1 | 2 | 3 | 6) — quiet period before closing
        //   enabledAt: Date, enabledBy: String (userId)
        //   lastRunAt: Date, lastRunStats: { closedCount, durationMs }
        autoCloseProjects: {
            type: Map,
            required: false
        },
        // Per-company opt-in policy for the daily "log your time" reminder email.
        // Map shape:
        //   enabled: Boolean (default false — no reminder until an owner enables it)
        //   userIds: [String] (global users _id; ONLY these members are emailed)
        //   enabledAt: Date
        //   enabledBy: String (userId)
        timeReminderSettings: {
            type: Map,
            required: false
        },
        availableUser: {
            type: Number,
        },
        projectCount: {
            type : Object,
            required : false
        },
        isPlanShchedule: {
            type: Boolean,
        },
        trackshotSize: {
            type: Number,
            required: false,
        },
        isPaymentFailed: {
            type: Boolean,
            required: false,
        },
        paymentFailed_error_text: {
            type: String,
            required: false,
        },
        trackerUsers: {
            type: Number,
            required: false,
        },
        companyData: {
            type: Array,
            required: false
        },
        subscriptionRenewalDate: {
            type: Number,
        },
        isDisable: {
            type: Boolean,
            required: false
        },
        billingDetails: {
            type: Object,
            required : false
        },
        aiTotalRequestedCount: {
            type: Number,
            required: false
        },
        Cst_stateCode: {
            type: String,
            required: false
        },
        Cst_countryCode: {
            type: String,
            required: false
        }
    },
    companyProjectTemplate: {
        AssigneeUserId: {
            type: Array,
            required: true
        },
        CompanyId: {
            type: String,
            required: false
        },
        CompanyName: {
            type: String,
            required: false
        },
        Description: {
            type: String,
            required: false
        },
        LeadUserId: {
            type: Array,
            required: true
        },
        ProjectCurrency: {
            type: Map,
            required: true
        },
        ProjectRequiredDefaultComponent: {
            type: String,
            required: true
        },
        TaskTypeTemplateId: {
            type: String,
            required: false
        },
        TemplateName: {
            type: String,
            required: true
        },
        TemplateRequiredComponent: {
            type: Array,
            required: true
        },
        TemplateTaskActiveKey: {
            type: Array,
            required: false
        },
        TemplateTaskCloseKey: {
            type: Number,
            required: false
        },
        TemplateTaskDoneKey: {
            type: Array,
            required: false
        },
        TemplateTaskStatusId: {
            type: String,
            required: false
        },
        TemplateTaskType: {
            type: Array,
            required: true
        },
        apps: {
            type: Array,
            required: true
        },
        projectStatusData: {
            type: Array,
            required: true
        },
        taskStatusData: {
            type: Array,
            required: true
        },
        templateImageURL: {
            type: Map,
            required: false
        },
        customFiedlsValue: {
            type: Array,
            required: false
        }
    },
    proejctTabComponents: {
        activeIcon: {
            type: String,
            required: false
        },
        icon: {
            type: String,
            required: false
        },
        keyName: {
            type: String,
            required: true
        },
        name: {
            type: String,
            required: true
        },
        setAsDefault: {
            type: Boolean,
            required: true
        },
        sortIndex: {
            type: Number,
            required: true
        },
        value: {
            type: String,
            required: true
        },
        viewStatus: {
            type: Boolean,
            required: true
        }
    },
    projectStatusTemplate: {
        TemplateName: {
            type: String,
            required: true
        },
        projectActiveStatus: {
            type: Array,
            required: true
        },
        projectCompletedStatus: {
            type: Map,
            required: true
        },
        projectDoneStatus: {
            type: Array,
            required: true
        },
        default: {
            type: Boolean,
            required: false
        }
    },
    taskTypeTemplates: {
        TemplateName: {
            type: String,
            required: true
        },
        taskTypes: {
            type: Array,
            required: true
        },
        default: {
            type: Boolean,
            required: false
        },
    },
    taskStatusTemplates: {
        ActiveStatusList: {
            type: Array,
            required: true
        },
        DoneStatusList: {
            type: Array,
            required: true
        },
        TemplateName: {
            type: String,
            required: true
        },
        defaultActive: {
            type: Map,
            required: true
        },
        defaultComplete: {
            type: Map,
            required: true
        },
        default: {
            type: Boolean,
            required: false
        },
        taskActiveStatus: {
            type: Array,
            required: false
        },
        taskcloseStatus: {
            type: Number,
            required: false
        }
    },
    temsManagment: {
        assigneeUsersArray: {
            type: Array,
            required: true
        },
        name: {
            type: String,
            required: true
        },
        teamColor: {
            type: Map,
            required: true
        },
        value: {
            type: String,
            required: true
        }
    },
    companyUsers: {
        // Set only by scripts/demo; demo:unseed deletes nothing without it.
        demo: { type: Boolean, required: false },
        "legacyId": {
            type: String,
            required: false
        },
        companyId: {
            type: String,
            required: true
        },
        designation: {
            type: Number,
            required: true
        },
        isDelete: {
            type: Boolean,
            required: true,
            default: false
        },
        linkId: {
            type: String,
            required: false,
            default: ""
        },
        roleType: {
            type: Number,
            required: true
        },
        sendInvitationTime: {
            type: Number,
            required: false
        },
        status: {
            type: Number,
            required: true
        },
        userEmail: {
            type: String,
            required: true
        },
        embedViews: {
            type: Map,
            required: false
        },
        userId: {
            type: String,
            required: false
        },
        // What the company's SCIM IdP says about this member. The shared users record belongs to every
        // company the person is in, so an IdP's rename lands here instead.
        scimExternalId: { type: String, required: false },
        scimGivenName: { type: String, required: false },
        scimFamilyName: { type: String, required: false },
        // Set when SCIM deactivates a live seat; a deactivated row without it may never have been a membership.
        scimDeactivatedSeatAt: { type: Date, required: false },
        // The AlianHub Support account's seat, given for a support session only and not counted as a seat.
        isSupportUser: { type: Boolean, required: false },
        // The userId of this member's manager in the same company. Empty means no
        // reporting line is recorded, which is the normal state for most workspaces.
        managerId: {
            type: String,
            required: false,
            default: ""
        },
        isTrackerUser: {
            type: Boolean,
            required: false
        },
        isRestrict: {
            type : Boolean,
            required: false,
            default : false
        },
        dashboardLocked: {
            type : Boolean,
            required: false,
            default : false
        },
        aiRequestedCount: {
            type: Number,
            required: false
        },
        ProjectRequiredComponent: {
            type: Array,
            required: false
        },
        // { points: { value, per: 'day' | 'week' }, count: { value, per } }; hours capacity stays on users.workingHours.
        workloadCapacity: {
            type: Object,
            required: false
        }
    },
    rules: {
        dependency: {
            type: String,
            required: false,
            default: ""
        },
        desc: {
            type: String,
            required: false,
            default: ""
        },
        isParent: {
            type: Boolean,
            required: true,
            default: false
        },
        key: {
            type: String,
            required: true,
            default: ""
        },
        name: {
            type: String,
            required: true,
            default: ""
        },
        parentId: {
            type: String,
            required: false,
            default: ""
        },
        priorityIndex: {
            type: Number,
            required: false,
        },
        roles: {
            type: Array,
            required: true,
            default: []
        },
        allowAdminForPrivateSpace : {
            type:Boolean,
            required : false
        },
        showAllTasks : {
            type:Boolean,
            required : false
        },
        showAllProjects : {
            type:Boolean,
            required : false
        },
        selectionField : {
            type: Boolean,
            required : false
        },
        switchOnly : {
            type: Boolean,
            required : false
        },
        riskField : {
            type: Boolean,
            required : false
        }

    },
    estimatedTime: {
        Date: {
            type: Date,
            required: true
        },
        ProjectId: {
            type: mongoose.Schema.Types.Mixed,
            required: true,
            set: objectIdIfHex,
        },
        TaskId: {
            type: String,
            required: true
        },
        UserId: {
            type: String,
            required: true
        },
        EstimatedTime: {
            type: Number,
            required: true
        },
        userId: {
            type: String,
            required: true
        }
    },
    currency_list: {
        code: {
            type: String,
            required: true
        },
        count: {
            type: Number,
            required: true
        },
        decimal_digits: {
            type: Number,
            required: true
        },
        isDefault: {
            type: Boolean,
            required: true
        },
        isDelete: {
            type: Boolean,
            required: true
        },
        name: {
            type: String,
            required: true
        },
        name_plural: {
            type: String,
            required: true
        },
        rounding: {
            type: Number,
            required: true
        },
        symbol: {
            type: String,
            required: true
        },
        symbol_native: {
            type: String,
            required: true
        }
    },
    projects: {
        // Set only by scripts/demo; demo:unseed deletes nothing without it.
        demo: { type: Boolean, required: false },
        "legacyId": {
            type: String,
            required: false
        },
        // Auto-archive rule: { enabled: Boolean, afterDays: Number } —
        // applied nightly by Modules/projectSetting/autoArchive.js
        "autoArchive": {
            type: Object,
            required: false
        },
        AssigneeUserId: {
            type: Array,
            default: [],
            required: false
        },
        BillingPeriod: {
            type: String,
            required: false
        },
        CompanyId: {
            type: String,
            required: true
        },
        DueDate: {
            type: Date,
            required: false
        },
        EndDate: {
            type: Date,
            required: false
        },
        LeadUserId: {
            type: Array,
            default: [],
            required: true
        },
        ProjectCode: {
            type: String,
            required: true
        },
        ProjectCurrency: {
            type: Object,
            required: true
        },
        ProjectName: {
            type: String,
            required: true
        },
        ProjectRequiredComponent: {
            type: Array,
            required: true,
            default: []
        },
        ProjectRequiredDefaultComponent: {
            type: String,
            required: true
        },
        // Personal List (Modules/PersonalList). Without these the flag was stripped on
        // save, the list was never found again and a fresh "Personal" project was
        // created on every visit — and shown in the team's project list.
        isPersonal: {
            type: Boolean,
            default: false
        },
        personalOwner: {
            type: String,
            default: ""
        },
        // { done: 'never' | 'approval' | 'yes', connected: 'propose_all' | 'single_task', updatedBy, updatedAt }; absent means the defaults (Modules/Agents/projectPolicy.js).
        agentPolicy: {
            type: Object,
            required: false
        },
        // { atOnce, directTasks, paused, pausedBy, pausedAt, updatedBy, updatedAt }; absent means the defaults (Modules/Agents/projectLimits.js).
        agentLimits: {
            type: Object,
            required: false
        },
        // { on, updatedBy, updatedAt }; absent means off (Modules/Agents/manager/settings.js).
        agentManager: {
            type: Object,
            required: false
        },
        // The day (YYYY-MM-DD) of the last daily look: the mark a server takes before it looks, so two never look on one day.
        agentManagerLookedOn: {
            type: String,
            required: false
        },
        // The day (YYYY-MM-DD) of the last triage: the mark a server takes before it asks the model.
        agentManagerTriagedOn: {
            type: String,
            required: false
        },
        // The creation time up to which the manager's model has triaged new tasks (Modules/Agents/managerTriage.js).
        agentManagerTriagedAt: {
            type: Date,
            required: false
        },
        // Ids of tasks created at exactly agentManagerTriagedAt that were already triaged.
        agentManagerTriagedIds: {
            type: [String],
            required: false
        },
        ProjectType: {
            type: String,
            required: true
        },
        StartDate: {
            type: Date,
            required: false
        },
        TaskTypeTemplateId: {
            type: String,
            required: false,
            default: ""
        },
        TemplateId: {
            type: String,
            required: false,
            default: ""
        },
        TemplateTaskStatusId: {
            type: String,
            required: false,
            default: ""
        },
        apps: {
            type: Array,
            required: true,
            default: []
        },
        checklistArray: {
            type: Array,
            required: false,
            default: []
        },
        attachments: {
            type: Array,
            required: false,
            default: []
        },
        description: {
            type: String,
            required: false,
            default: ""
        },
        dueDateDeadLine: {
            type: Array,
            required: false,
            default: []
        },
        isPrivateSpace: {
            type: Boolean,
            required: true,
            default: false
        },
        lastTaskId: {
            type: Number,
            required: false,
            default: 0
        },
        projectCreatedBy: {
            type: String,
            required: true,
        },
        projectIcon: {
            type: Object,
            required: true
        },
        projectStatusData: {
            type: Array,
            required: true,
            default: []
        },
        projectStatusTemplateId: {
            type: String,
            required: false,
        },
        sprintsObj: {
            type: Object,
            required: false,
            default: {}
        },
        sprintsfolders: {
            type: Object,
            required: false,
            default: {}
        },
        status: {
            type: String,
            required: true,
        },
        statusType: {
            type: String,
            required: true,
        },
        // Kept by Project/helpers/projectLifecycle so Reopen and a Trash restore return the state before.
        statusBeforeClose: { type: String, required: false },
        trashedFromKey: { type: Number, required: false },
        // Per-project sprint cadence. Shaped like the existing autoArchive and
        // autoCloseProjects rules so the nightly cron that reads it follows a
        // pattern already in the codebase.
        // { enabled, lengthDays, startWeekday, autoClose, autoCreateNext, rolloverTarget }
        sprintCadence: {
            type: Object,
            default: {},
            required: false
        },
        taskStatusData: {
            type: Array,
            required: true,
            default: []
        },
        taskTypeCounts: {
            type: Array,
            required: true,
            default: []
        },
        milestoneAmount: {
            type: Number,
            required: false,
            default: 0
        },
        deletedStatusKey: {
            type: Number,
            required: false,
            default: 0
        },
        isGlobalPermission : {
            type: Boolean,
            required: true,
            default : true
        },
        // The project's own working week, overriding the company's; absent, null or empty uses the company's.
        workingDays: {
            type: [Number],
            required: false,
            default: undefined
        },
        lastProjectActivity: {
            type: Number,
            required: false
        },
        userActivity: {
            type: Object,
            required: false,
            default: {}
        },
        isRestrict: {
            type: Boolean,
            required: false,
            default: false
        },
        viewColumn: {
            type: Array,
            required: false,
        },
        estimationScale: {
            type: String,
            required: false,
            default: 'fibonacci'
        },
        favouriteTasks:{
            type: Array,
            required: false,
        },
        watchers:{
            type: Object,
            required:false
        },
        descriptionBlock: {
            type: Object,
            required: false
        },
        customField: {
            type: Object,
            required: false
        },
        tagsArray:{
            type: Array,
            required: false
        },
        // Id of the won proposal this project came from (bidding tool
        // `proposals.proposalId`). Free text — not validated against that DB.
        proposalId: {
            type: String,
            required: false,
            default: ''
        },
        // Digits-only form of `proposalId` when one can be derived. The bidding
        // DB stores 19-digit ids, so this is what the warehouse joins on.
        proposalIdNumeric: {
            type: String,
            required: false,
            default: ''
        },
        // Where the work came from: 'upwork' | 'fiverr' | 'other'. Required on
        // create; absent on projects that predate the field, which read 'other'.
        source: {
            type: String,
            required: false,
            default: 'other'
        },
        // Slugs from the company's `project_skills` settings list, so renames
        // are display-only and the value joins to a bid's skills downstream.
        skills: {
            type: Array,
            required: false,
            default: []
        },
        // Guide instructions generated from the approved brief (task 015):
        // { stages: [{ name, goal }], essentials, escalations, style, markdown }.
        aiGuide: {
            type: Object,
            required: false
        },
        // Assumptions the AI plan was built on: [{ point, text }].
        aiAssumptions: {
            type: Array,
            required: false,
            default: []
        }
    },
    mainChats: {
        "legacyId": {
            type: String,
            required: false
        },
        default: {
            type: Boolean,
            required: true
        },
        AssigneeUserId: {
            type: Array,
            default: [],
            required: false
        },
        DueDate: {
            type: Number,
            required: false
        },
        EndDate: {
            type: Number,
            required: false
        },
        LeadUserId: {
            type: Array,
            default: [],
            required: true
        },
        ProjectCode: {
            type: String,
            required: true
        },
        ProjectName: {
            type: String,
            required: true
        },
        ProjectRequiredComponent: {
            type: Array,
            required: true,
            default: []
        },
        StartDate: {
            type: Number,
            required: false
        },
        TaskTypeTemplateId: {
            type: String,
            required: false,
            default: ""
        },
        TemplateId: {
            type: String,
            required: false,
            default: ""
        },
        TemplateTaskStatusId: {
            type: String,
            required: false,
            default: ""
        },
        apps: {
            type: Array,
            required: true,
            default: []
        },
        checklistArray: {
            type: Array,
            required: false,
            default: []
        },
        description: {
            type: String,
            required: false,
            default: ""
        },
        dueDateDeadLine: {
            type: Array,
            required: false,
            default: []
        },
        isPrivateSpace: {
            type: Boolean,
            required: true,
            default: false
        },
        lastTaskId: {
            type: Number,
            required: false,
            default: 0
        },
        milestoneAmount: {
            type: Number,
            required: false,
            default: 0
        },
        projectIcon: {
            type: Object,
            required: false
        },
        projectStatusData: {
            type: Array,
            required: true,
            default: []
        },
        projectStatusTemplateId: {
            type: String,
            required: false,
        },
        sprintsObj: {
            type: Object,
            required: false,
            default: {}
        },
        sprintsfolders: {
            type: Object,
            required: false,
            default: {}
        },
        status: {
            type: String,
            required: false,
        },
        statusType: {
            type: String,
            required: false,
        },
        taskStatusData: {
            type: Array,
            required: true,
            default: []
        },
        taskTypeCounts: {
            type: Array,
            required: true,
            default: []
        }
    },
    settings: {
        settings: {
            type: Array,
            required: true,
            default: []
        },
        name: {
            type: String,
            required: true
        },
        totalStatus: {
            type: Number,
            required: false
        }
    },
    milestone: {
        milestoneName:{
            type: String,
            required: true,
        },
        amount:{
            type: Number,
            required: true,
        },
        projectId:{
            type: mongoose.Schema.Types.Mixed,
            required: true,
            set: objectIdIfHex,
        },
        startDate:{
            type: Number,
            required: false,
        },
        endDate:{
            type: Number,
            required: false,
        },
        dueDate:{
            type: Number,
            required: false,
        },
        statusDate:{
            type: Number,
            required: false,
        },
        statusId:{
            type: String,
            required: false,
        },
        refundedAmount:{
            type: Array,
            required: false,
        },
        statusArray:{
            type: Array,
            required: false,
        },
        order:{
            type: String,
            required: false,
        },
        maxRefundDate:{
            type: Number,
            required: false,
        },
        minRefundDate:{
            type: Number,
            required: false,
        },
        minute:{
            type:Number,
            required:false
        },
        hours:{
            type:Number,
            required:false
        },
        amountPerHours:{
            type:Number,
            required:false
        },
        billingPeriod:{
            type:String,
            required:false
        },
        // Which tasks this milestone covers. Empty means "derive from the
        // milestone's own date window" — see resolveMilestoneScope.
        taskIds:{
            type: Array,
            default: [],
            required: false
        },
        // Company user who signs the milestone off (the client contact).
        signOffUserId:{
            type: String,
            required: false
        },
        signOffAt:{
            type: Date,
            required: false
        }
    },
    apps: {
        afterIcon: {
            type: String,
            required: true,
        },
        appStatus: {
            type: Boolean,
            required: true,
        },
        beforeIcon: {
            type: String,
            required: true,
        },
        key: {
            type: String,
            required: true,
        },
        name: {
            type: String,
            required: true,
        },
        sortIndex: {
            type: Number,
            required: true,
        }
    },
    notifications: {
        key: {
            type: String,
            required: true,
        },
        message: {
            type: String,
            required: true,
        },
        // A company-wide doc belongs to no project, so a doc notice may carry none.
        projectId: {
            type: mongoose.Schema.Types.Mixed,
            required: function projectIdRequired() { return this.type !== 'docs'; },
            validate: notEmpty,
            set: objectIdIfHex,
        },
        taskId: {
            type: String,
            required: false,
        },
        type: {
            type: String,
            required: true,
        },
        userId: {
            type: String,
            required: true,
        },
        assigneeUsers: {
            type: Array,
            required: true,
        },
        folderId: {
            type: mongoose.Schema.Types.Mixed,
            required: false,
            set: objectIdIfHex,
        },
        isSelected: {
            type: Boolean,
            required: false,
        },
        notSeen: {
            type: Array,
            required: true,
            default: []
        },
        sprintId: {
            type: mongoose.Schema.Types.Mixed,
            required: false,
            set: objectIdIfHex,
        },
        companyId: {
            type: String,
            required: false,
        },
        task_leader_ID: {
            type: String,
            required: false,
        },
        changeType: {
            type: String,
            required: false,
        },
        changeData: {
            type: Object,
            required: false,
        },
        receiverID: {
            type: String,
            required: false,
        },
        notificationType: {
            type: String,
            required: true,
            default: "push"
        },
        uniqueId:{
            type: String,
            required: true,
        },
        isSchedule:{
            type: Boolean,
            required:false
        },
        Employee_Email: {
            type: String,
            required: false,
        },
        Employee_Name: {
            type: String,
            required: false,
        },
        Employee_profileImage: {
            type: String,
            required: false,
        },
        User_Employee_Email: {
            type: String,
            required: false,
        },
        User_Employee_Name: {
            type: String,
            required: false,
        },
        User_Employee_profileImage: {
            type: String,
            required: false,
        },
        notificationStatus: {
            type: String,
            required: false,
        },
        isSeen:{
            type: Boolean,
            required:false
        },
        webTokens:{
            type: Array,
            required: false,
        },
        notificationId:{
            type: String,
            required:false
        },
        comments_id:{
            type: String,
            required:false
        },
        User_Employee_Verify: {
            type: Boolean,
            required:false
        },
        // 'watching' when the reader got this only because they watch the item (Inbox "Other").
        reason: {
            type: String,
            required: false
        },
        snoozedUntil: {
            type: Date,
            required: false
        },
        snoozeUntilChange: {
            type: Boolean,
            required: false
        },
        clearedAt: {
            type: Date,
            required: false
        }
    },
    notificationsSettings: {
        before: {
            type: Object,
            required: true
        },
        project: {
            type: Object,
            required: true
        },
        tasks: {
            type: Object,
            required: true
        },
        chat: {
            type: Object,
            required: true
        },
        docs: {
            type: Object,
            required: false
        },
        goals: {
            type: Object,
            required: false
        },
        userId: {
            type: String,
            required: true,
        },
        quietHours: {
            type: Object,
            required: false
        },
        agentActivity: {
            type: Boolean,
            required: false,
            default: true
        },
        dailyDigest: {
            type: Boolean,
            required: false,
            default: false
        },
        // { agent_error_rate, approval_rate_falling, cost_forecast, queue_age } booleans; an absent type takes the role default (Modules/Agents/alertRules.js)
        aiAlerts: {
            type: Object,
            required: false
        }
    },
    mentions: {
        comment_id: {
            type: String,
            required: true
        },
        // The first message of the thread the comment is a reply in, so a mention there opens that thread.
        comment_parentId: { type: String, required: false },
        comment_mediaOriginalName: {
            type: String,
            required: false
        },
        comment_mediaName: {
            type: String,
            required: false
        },
        comment_mediaSize: {
            type: Number,
            required: false
        },
        comment_mediaURL: {
            type: String,
            required: false
        },
        comment_message: {
            type: String,
            required: false
        },
        comment_reply_id: {
            type: String,
            required: false
        },
        comment_reply_mediaOriginalName: {
            type: String,
            required: false
        },
        comment_reply_mediaName: {
            type: String,
            required: false
        },
        comment_reply_mediaSize: {
            type: Number,
            required: false
        },
        comment_reply_mediaURL: {
            type: String,
            required: false
        },
        comment_reply_message: {
            type: String,
            required: false
        },
        comment_reply_type: {
            type: String,
            required: false
        },
        comment_reply_userId: {
            type: String,
            required: false
        },
        comment_type: {
            type: String,
            required: true
        },
        folderId: {
            type: mongoose.Schema.Types.Mixed,
            required: false,
            set: objectIdIfHex,
        },
        mentionIds: {
            type: Array,
            required: true
        },
        notSeen: {
            type: Array,
            required: false
        },
        projectId: {
            type: mongoose.Schema.Types.Mixed,
            required: true,
            validate: notEmpty,
            set: objectIdIfHex,
        },
        sprintId: {
            type: mongoose.Schema.Types.Mixed,
            required: false,
            set: objectIdIfHex,
        },
        taskId: {
            type: String,
            required: false
        },
        type: {
            type: String,
            required: true
        },
        userId: {
            type: String,
            required: true
        },
        mainChat:{
            type: Boolean,
            required: false,
            default: false
        },
        // One row serves every mentioned reader, so snooze and clear are kept per reader.
        snoozes: {
            type: Array,
            required: false,
            default: undefined
        },
        clearedFor: {
            type: Array,
            required: false,
            default: undefined
        },
        purgeAt: {
            type: Date,
            required: false
        },
    },
    comments: {
        "legacyId": {
            type: String,
            required: false
        },
        "hasReply": {
            type: Boolean,
            required: false
        },
        "isDeleted": {
            type: Boolean,
            required: false
        },
        "mediaName": {
            type: String,
            required: false
        },
        "message": {
            type: String,
            required: false
        },
        "mediaSize": {
            type: Number,
            required: false
        },
        "mediaURL": {
            type: String,
            required: false
        },
        "sprintId": {
            type: mongoose.Schema.Types.ObjectId,
            required: false
        },
        "project": {
            type: Boolean,
            required: true
        },
        "projectId": {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        "reply_userId": {
            type: String,
            required: false
        },
        "reply_type": {
            type: String,
            required: false
        },
        "reply_message": {
            type: String,
            required: false
        },
        "reply_mediaURL": {
            type: String,
            required: false
        },
        "taskId": {
            type: mongoose.Schema.Types.Mixed,
            required: false
        },
        "reply_mediaSize": {
            type: Number,
            required: false
        },
        "reply_mediaName": {
            type: String,
            required: false
        },
        "reply_mediaOriginalName": {
            type: String,
            required: false
        },
        "reply_id": {
            type: String,
            required: false
        },
        "userId": {
            type: String,
            required: true
        },
        "type": {
            type: String,
            required: true
        },
        "reply_createdAt": {
            type: Date,
            required: false
        },
        "mentionIds": {
            type: Array,
            required: false
        },
        "pinnedMessage": {
            type: Boolean,
            default: false,
            required: false
        },
        // Emoji reactions: [{ emoji, userId, createdAt }], one entry per
        // user+emoji — written only by Modules/Reactions/controller.js
        "reactions": {
            type: Array,
            default: [],
            required: false
        },
        "mediaOriginalName": {
            type: String,
            required: false
        },
        folderId:{
            type: mongoose.Schema.Types.ObjectId,
            required: false,
        },
        transcript: { type: String, required: false },
        isAgent: { type: Boolean, required: false },
        // An agent comment scripts/demo/industries wrote for a simulated run; the UI labels it.
        simulated: { type: Boolean, required: false },
        agentName: { type: String, required: false },
        // 27c attribution. Without these the fields were stripped on save and every
        // agent comment read as posted by the person who approved it.
        actorType: { type: String, default: "" },
        agentId: { type: String, default: "" },
        viaAccount: { type: String, default: "" },
        runId: { type: String, default: "" },
        automationName: { type: String, required: false },
        // A threaded reply's first comment; the reply always carries that comment's thread ids.
        parentId: { type: mongoose.Schema.Types.ObjectId, required: false },
        assigneeId: { type: String, required: false },
        assignedBy: { type: String, required: false },
        assignedAt: { type: Date, required: false },
        resolved: { type: Boolean, required: false },
        resolvedBy: { type: String, required: false },
        resolvedAt: { type: Date, required: false },
        // @ai: the question's { state, askerId, at, answerId, code }, and on the AI's answer who asked, which comment and what it cites.
        aiAsk: { type: Object, required: false },
        aiAskerId: { type: String, required: false },
        aiQuestionId: { type: String, required: false },
        aiCitations: { type: Array, required: false },
        // @agent in chat: the question's { state, askerId, agentIds, at, answerIds, code }; on the agent's reply what it cites and the changes it made or proposed.
        agentAsk: { type: Object, required: false },
        agentCitations: { type: Array, required: false },
        agentChanges: { type: Array, required: false },
        // A chat message that asked its author's own connected AI (Modules/Agents/manager/chatQuestions.js): { at }. It names nobody.
        ownAiAsk: { type: Object, required: false },
        // The tool an importer brought the comment from (Modules/Importers); the author and the time are the file's word.
        importedFrom: { type: String, required: false },
        // The import job that saved the comment, and its time and author in the file, by which the same file imported
        // again knows the comment is already here.
        importJobId: { type: mongoose.Schema.Types.ObjectId, required: false },
        importKey: { type: String, required: false }
    },
    mainChat: {
        ProjectCode: {
            type: String,
            required: true
        }, 
        ProjectName: {
            type: String,
            required: true
        }, 
        default: {
            type: Boolean,
            required: true
        },
        sprintsfolders: {
            type: Object,
            required: true,
            default: {}
        },
        taskStatusData: {
            type: Array,
            required: true
        },
        taskTypeCounts: {
            type: Array,
            required: true
        },
        name : {
            type : String,
            required : true
        }
    },
    subscriptionPlan: {
        addonPriceArray: {
            type: Array,
            required: false
        },
        planName: {
            type: String,
            required: true
        },
        itemPriceArray: {
            type: Array,
            required: false
        },
        planDetails: {
            type: Object,
            required: false
        },
        isDefaultShow: {
            type: Boolean,
            required: false
        },
        defaultSubscribe: {
            type: Boolean,
            required: false,
        },
        status: {
            type: Number,
            required: false,
        }
    },
    planFeature:{
        planName: {
            type: String,
            required: true
        }
    },
    projectRules: {
        dependency: {
            type: String,
            required: false,
            default: ""
        },
        desc: {
            type: String,
            required: false,
            default: ""
        },
        isParent: {
            type: Boolean,
            required: true,
            default: false
        },
        key: {
            type: String,
            required: true,
            default: ""
        },
        name: {
            type: String,
            required: true,
            default: ""
        },
        parentId: {
            type: String,
            required: false,
            default: ""
        },
        priorityIndex: {
            type: Number,
            required: false,
        },
        roles: {
            type: Array,
            required: true,
            default: []
        },
        allowAdminForPrivateSpace : {
            type:Boolean,
            required : false
        },
        showAllTasks : {
            type:Boolean,
            required : false
        },
        showAllProjects : {
            type:Boolean,
            required : false
        },
        projectId: {
            type: mongoose.Schema.Types.Mixed,
            required: true,
            default: '',
            set: objectIdIfHex,
        }
    },
    planFeatureDisplay:{
        planName: {
            type: String,
            required: true
        }
    },
    subscriptions: {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        companyId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        }
    },
    invoices: {},
    creditNotes: {},
    globalCustomFields: {
        cfPrimaryColor: {
            type: String,
            required: true
        },
        cfType: {
            type: String,
            required: true
        },
        cfDescrption: {
            type: String,
            required: true
        },
        cfIcon: {
            type: String,
            required: true
        },
        cfTitle: {
            type: String,
            required: true
        },
        cfIconGrey: {
            type: String,
            required: true
        },
        cfBackgroundColor: {
            type: String,
            required: true
        }
    },
    customFields:{
        fieldTitle : {
            type: String, 
            required:false,
            default:''
        },
        fieldPlaceholder: {
            type: String, 
            required:false,
            default:''
        },
        fieldDescription: {
            type: String, 
            required:false,
            default:''
        },
        fieldRequired: {
            type: Array, 
            required:false,
            default:[]
        },
        fieldMinimum: {
            type: String, 
            required:false,
            default:''
        },
        fieldMaximum: {
            type: String, 
            required:false,
            default:''
        },
        fieldHide: {
            type: Array, 
            required:false,
            default:[]
        },
        fieldValidation: {
            type: String, 
            required:false,
            default:''
        },
        fieldType: {
            type: String, 
            required:true,
            default:''
        },
        global: {
            type: Boolean,
            required: false,
            default: false
        },
        type: {
            type:String,
            required: true,
            default:''
        },
        fieldEntryLimits: {
            type:Array,
            required: false,
            default:''
        },
        fieldImage: {
            type:String,
            required: false,
            default:''
        },
        fieldImageGrey:{
            type:String,
            required: false,
            default:''
        },
        fieldPrimaryColor:{
            type:String,
            required: false,
            default:''
        },
        fieldBackgroundColor:{
            type:String,
            required: false,
            default:''
        },
        isDelete:{
            type:Boolean,
            required: false,
            default:false
        },
        fieldCountryObject:{
            type:Object,
            required: false,
            default:''
        },
        fieldCountryCode:{
            type:String,
            required: false,
            default:''
        },
        fieldCountrySelect:{
            type:Array,
            required: false,
            default:''
        },
        fieldMoneyCode:{
            type:String,
            required: false,
            default:''
        },
        fieldMoneyName:{
            type:String,
            required: false,
            default:''
        },
        fieldMoneySymbol:{
            type:String,
            required: false,
            default:''
        },
        userId:{
            type:String,
            required: false,
            default:''
        },
        projectId:{
            type:mongoose.Schema.Types.Mixed,
            required: false,
            default:''
        },
        formulaExpression:{
            type:String,
            required: false,
            default:''
        },
        rollupSourceFieldId:{
            type:String,
            required: false,
            default:''
        },
        rollupFunction:{
            type:String,
            required: false,
            default:''
        },
        // Modules/CustomField/aiFields/config.js writes this shape; min to dateRule apply to one output each
        fieldAi: {
            enabled: { type: Boolean, required: false },
            template: { type: String, required: false },
            // text | option | labels | number | rating | date
            output: { type: String, required: false },
            language: { type: String, required: false },
            prompt: { type: String, required: false },
            reads: { type: [String], default: undefined, required: false },
            autoRefill: { type: Boolean, required: false },
            min: { type: Number, required: false },
            max: { type: Number, required: false },
            decimals: { type: Number, required: false },
            // clamp | reject
            outOfRange: { type: String, required: false },
            // '' | after_start | not_past
            dateRule: { type: String, required: false },
        },
        fieldTaskTypes:{
            type:Array,
            required: false,
            default:[]
        },
        // people fields: false holds one person
        fieldMultiple: { type: Boolean, required: false },
        // rating fields: 3 to 10
        fieldRatingMax: { type: Number, required: false },
        // files fields: 1 to 20 files, and any | images | documents
        fieldFilesMax: { type: Number, required: false },
        fieldFilesKind: { type: String, required: false },
        // relationship fields: 1 to 20 linked tasks, from any | project | list
        fieldLinkMax: { type: Number, required: false },
        fieldLinkScope: { type: String, required: false },
        fieldLinkProjectId: { type: String, required: false },
        fieldLinkSprintId: { type: String, required: false },
        // voting fields: false keeps the voters to the server
        fieldVotersShown: { type: Boolean, required: false }
    },
    // What a relationship or a voting field holds on one task: task ids, or the ids of the people who voted.
    customFieldLinks: {
        // "<taskId>:<fieldId>", so a task holds one document for a field
        _id: { type: String, required: false },
        taskId: { type: String, required: true },
        fieldId: { type: String, required: true },
        // relationship | voting
        kind: { type: String, required: true },
        ids: { type: [String], default: [], required: false },
        // steps on every vote, so the count a task shows is the one from the latest
        version: { type: Number, required: false },
    },
    sprints: {
        // Set only by scripts/demo; demo:unseed deletes nothing without it.
        demo: { type: Boolean, required: false },
        sendMessage: {
            type: Boolean,
            required: false,
        },
        type: {
            type: String,
            required: false,
        },
        iconName: {
            type: String,
            required: false,
        },
        prefix: {
            type: String,
            required: false,
        },
        name:{
            type: String,
            required: true,
        },
        projectId:{
            type: mongoose.Schema.Types.ObjectId,
            required: true,
        },
        tasks:{
            type: Number,
            required: false,
        },
        private:{
            type: Boolean,
            required:true
        },
        deletedStatusKey:{
            type: Number,
            required: true
        },
        archiveTaskCount:{
            type: Number,
            required: false,
        },
        folderId:{
            type: mongoose.Schema.Types.ObjectId,
            required: false,
        },
        AssigneeUserId:{
            type: Array,
            required:false
        },
        watchers:{
            type: Array,
            required:false
        },
        favouriteTasks:{
            type: Array,
            required:false
        },
        legacyId : {
            type: String,
            required:false
        },
        url : {
            type: String,
            required: false
        },
        // ── Scrum ────────────────────────────────────────────────────
        // A sprint doc is a plain container until someone opts it in. Chat
        // channels (mainChat) and Forms response lists live in this same
        // collection and never get these set, so they are unaffected.
        //
        // Declared, not inferred: the schema is strict, so an undeclared path is
        // dropped on write — it appears to work until the next reload. That is
        // exactly why burndown.js has been reading a startDate that never existed.
        isScrum: {
            type: Boolean,
            default: false,
            required: false
        },
        // The one designated container per project for un-sprinted work.
        // tasks.sprintId is required, so a backlog cannot be "no sprint".
        isBacklog: {
            type: Boolean,
            default: false,
            required: false
        },
        goal: {
            type: String,
            default: '',
            required: false
        },
        startDate: {
            type: Date,
            required: false
        },
        endDate: {
            type: Date,
            required: false
        },
        // planned | active | closed
        state: {
            type: String,
            default: '',
            required: false
        },
        // { people: [{ userId, hoursPerDay }] }; hoursPerDay null means the person's own hours.
        capacity: {
            type: Object,
            default: {},
            required: false
        },
        // Snapshot taken once, when the sprint starts: { points, tasks, minutes, at }.
        // Without it "committed vs completed" is a tautology and scope added
        // mid-sprint is invisible.
        commitment: {
            type: Object,
            default: {},
            required: false
        },
        // What the close actually did: { at, by, done, notDone, movedTo, counts }.
        closeReport: {
            type: Object,
            default: {},
            required: false
        },
        // Set on a sprint created by rolling over from another one.
        rolledFrom: {
            type: mongoose.Schema.Types.ObjectId,
            required: false
        },
        purpose: { type: String, required: false },
        linkedProjectId: { type: String, required: false },
        visibility: { type: String, required: false },
        slackMirror: { type: Object, default: {}, required: false }
    },
    calls: {
        callId: { type: String, required: true },
        chatId: { type: String, required: false },
        projectId: { type: mongoose.Schema.Types.Mixed, required: false, set: objectIdIfHex },
        sprintId: { type: String, required: false },
        media: { type: String, required: false },
        title: { type: String, required: false },
        participants: { type: Array, default: [], required: false },
        startedAt: { type: Date, required: false },
        endedAt: { type: Date, required: false },
        durationSec: { type: Number, default: 0, required: false },
        notetaker: { type: Boolean, default: false, required: false },
        transcript: { type: String, default: '', required: false },
        summary: { type: String, default: '', required: false },
        actionItems: { type: Array, default: [], required: false },
        status: { type: String, default: 'ready', required: false },
        recapPostedAt: { type: Date, required: false },
        createdBy: { type: String, required: false },
        editedBy: { type: String, required: false },
        editedAt: { type: Date, required: false },
        deletedStatusKey: { type: Number, default: 0, required: false }
    },
    folders:{
        name:{
            type: String,
            required: true,
        },
        projectId:{
            type: mongoose.Schema.Types.ObjectId,
            required: true,
        },
        deletedStatusKey:{
            type: Number,
            required: true
        },
        legacyId : {
            type: String,
            required:false
        },
        parentFolderId: {
            type: mongoose.Schema.Types.ObjectId,
            required: false
        }
    },
    preCompanies: {
        isAvailable: {
            type:Boolean,
            required: true
        },
        pickupCount: {
            type: Number,
            required: true
        }
    },
    restrictedExtensions: {
        extensions: {
            type: Array,
            required: true,
            default: []
        }
    },
    tours: {
        title: {
            type: String,
            required: true
        },
        description: {
            type: String,
            required: true
        },
        image: {
            type: String,
            required: true
        },
        isCompleted: {
            type: Boolean,
            required: true
        },
        id: {
            type: String,
            required: true
        }
    },
    bucket: {
        id: {
            type: String,
            required: true,
            unique: true,
            immutable: true
        },
        rule: {
            type: Object,
            required: true
        }
    },
    globalFilter: {
        name: {
            type: String,
            required: true,
        },
        filters: {
            type: Array,
            required: true,
        },
        userId: {
            type: String,
            required: true,
        },
        companyId: {
            type: String,
            required: true,
        },
        typeFilter: {
            type: String,
            required: true,
        },
        filter: {
            type: String,
            required: true,
        },
        sortByField: {
            type: Object,
            required: false,
        },
        sortByOrder: {
            type: Object,
            required: false,
        }
    },
    userAuth: {
        email: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true
        },
        passwordHash: {
            type: String,
            required: false
        },
        // No default: a missing value is what marks a hash made before this format (Modules/Auth/helpers/passwordHash.js).
        passwordHashVersion: {
            type: Number,
            required: false
        },
        isBlocked: {
            type: Boolean,
            default: false
        },
        token: {
            type: String,
            required: false
        },
        googleId: {
            type: String,
            required: false
        },
        githubId: {
            type: String,
            required: false
        },
        gitlabId: {
            type: String,
            required: false
        },
        // Two-factor auth (TOTP). Opt-in, password-login only (Phase 1).
        // Stored as a free-form object: { enabled, secretEnc, pendingSecretEnc,
        // recoveryCodes:[bcryptHash], enrolledAt }. The secret is AES-encrypted
        // and recovery codes are bcrypt-hashed — nothing here is ever returned
        // to the client. Object (Mixed) so these blobs are persisted as-is.
        twoFactor: {
            type: Object,
            required: false,
        },
        // { [purpose]: { hash, expiresAt } } for activation and sign-in links (Modules/Platform/ownerLinks.js):
        // one live token per purpose, its sha256 only, cleared on use.
        oneTimeTokens: {
            type: Object,
            required: false,
        },
    },
    resetAttempt: {
        ip: {
            type: String,
            required: true
        },
        attempts: {
            type: Number,
            default: 0 
        },
        firstAttemptTime: {
            type: Date,
            default: null
        },
        blockedUntil: {
            type: Date,
            default: null
        },
        isSendMail: {
            type: Boolean,
            default: false
        }
    },
    sessions: {
        expireAt: {
            type: Date,
            required: false
        },
        userId: {
            type: String,
            required: true
        },
        ip: {
            type: String,
            required: true
        },
        webToken: {
            type: String,
            required: false
        },
        info: {
            type: Object,
            required: false
        },
        refreshToken: {
            type: String,
            required: false
        },
        refreshTokenHash: {
            type: String,
            required: false
        },
        refreshTokenJti: {
            type: String,
            required: false
        },
        tokenTail: {
            type: String,
            required: false
        },
        previousRefreshTokenHash: {
            type: String,
            required: false
        },
        rotatedAt: {
            type: Date,
            required: false
        },
        trackerCodeHash: {
            type: String,
            required: false
        },
        trackerCodeExpiresAt: {
            type: Date,
            required: false
        },
        trackerCodeChallenge: {
            type: String,
            required: false
        },
        lastActive: {
            type: Date,
            default: new Date()
        }
    },
    refferalcodes: {
        code: {
            type: String,
            unique: true,
            required: true
        },
        companyId: {
            type: String,
            required: true
        },
        ownerId: {
            type: String,
            required: true
        }
    },
    refferalmapping: {
        joinedCompanyId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        inviterCompanyId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        transectionPercentage: {
            type: Number,
            required: true
        },
        validityTime:{
            type: Date,
            required: true
        }
    },
    // One row per migration id, plus the "__lock" row the runner holds while it works.
    schemaVersions: {
        _id: { type: String, required: true },
        appliedAt: { type: Date, required: false },
        durationMs: { type: Number, required: false },
        appVersion: { type: String, required: false },
        ok: { type: Boolean, required: false },
        error: { type: String, required: false },
        companies: { type: Object, required: false },
        owner: { type: String, required: false },
        expiresAt: { type: Date, required: false },
    },
    // A single document (_id "instance") holding what Settings > Instance saves; secrets encrypted.
    instanceSettings: {
        _id: { type: String, required: true },
        values: { type: Object, required: false },
        updatedAt: { type: Date, required: false },
        updatedBy: { type: String, required: false },
        // When API_TOKEN_STRICT was first seen on; the legacy-token grace counts from here and it is never rewritten.
        apiTokenStrictSince: { type: Date, required: false },
        // When the maximum API token lifetime first applied; tokens made earlier with a longer expiry count from here.
        apiTokenMaxLifetimeSince: { type: Date, required: false },
        // HOSTING_MODE=managed: what the platform pushed (PUT /api/v2/platform/config), replaced whole on each push.
        platformValues: { type: Object, required: false },
        platformUpdatedAt: { type: Date, required: false },
        platformUpdatedBy: { type: String, required: false },
        // Owner-triggered restarts, newest last, kept to the hourly limit.
        restartsAt: { type: [Date], required: false },
    },
    // One row per workspace (_id: companyId) plus "public" for avatars and shared assets: bytes kept
    // by common-storage/storageUsage.js on every put and delete, set from a full listing every night.
    // HOSTING_MODE=managed: what the platform API stores, one document per _id: 'provision', 'entitlements',
    // 'lifecycle', 'keys', 'support' (Modules/Platform/platformState.js), and 'mail' (064).
    platformState: {
        _id: { type: String, required: true },
        provisionId: { type: String, required: false },
        userId: { type: String, required: false },
        companyId: { type: String, required: false },
        startedAt: { type: Date, required: false },
        completedAt: { type: Date, required: false },
        token: { type: String, required: false },
        payload: { type: Object, required: false },
        version: { type: Number, required: false },
        source: { type: String, required: false },
        kid: { type: String, required: false },
        appliedAt: { type: Date, required: false },
        state: { type: String, required: false },
        previous: { type: String, required: false },
        reason: { type: String, required: false },
        message: { type: String, required: false },
        graceUntil: { type: Date, required: false },
        extraKeys: { type: [Object], required: false, default: undefined },
        staffEmail: { type: String, required: false },
        staffName: { type: String, required: false },
        expiresAt: { type: Date, required: false },
        endedAt: { type: Date, required: false },
        companyIds: { type: [String], required: false, default: undefined },
        day: { type: String, required: false },
        sent: { type: Number, required: false },
        updatedAt: { type: Date, required: false },
    },
    // HOSTING_MODE=managed: mail held back by the daily cap (064), sent from the next UTC day on.
    mailQueue: {
        kind: { type: String, required: true },
        subject: { type: String, required: false },
        html: { type: String, required: false },
        to: { type: mongoose.Schema.Types.Mixed, required: false },
        isHtml: { type: Boolean, required: false },
        attachments: { type: mongoose.Schema.Types.Mixed, required: false },
        recipients: { type: Number, required: false },
        queuedAt: { type: Date, required: true },
        sendAfter: { type: Date, required: true },
        attempts: { type: Number, required: false },
        lastError: { type: String, required: false },
    },
    // HOSTING_MODE=managed: one row per platform API call; never a request body.
    platformAudit: {
        at: { type: Date, required: true },
        action: { type: String, required: true },
        requestId: { type: String, required: false },
        ok: { type: Boolean, required: true },
        summary: { type: String, required: false },
        durationMs: { type: Number, required: false },
    },
    storageUsage: {
        _id: { type: String, required: true },
        bytes: { type: Number, required: false },
        objects: { type: Number, required: false },
        updatedAt: { type: Date, required: false },
        reconciledAt: { type: Date, required: false },
        drift: { type: Number, required: false },
        removalPending: { type: Boolean, required: false },
    },
    globalSettings: {
        name: {
            type: String,
            required: true
        },
        value: {
            type: mongoose.Schema.Types.Mixed,
            required: true
        }
    },
    userDashboard:{
        userId: {
            type: String,
            required: true
        },
        templateId: {
            type: String,
            required: false
        },
        cards: {
            type: Array,
            required: true
        },
        createdAt: {
            type: Date,
            required: true
        },
        updatedAt: {
            type: Date,
            required: true
        },
        title:  {
            type: String,
            required: true
        },
        isDeleted: {
            type: Boolean,
            required: true
        },
        ownerId: {
            type: String,
            required: false
        },
        visibility: {
            type: String,
            required: false
        },
        projectId: {
            type: mongoose.Schema.Types.Mixed,
            required: false,
            set: objectIdIfHex,
        },
        sharedWith: {
            type: Array,
            required: false
        },
        description: {
            type: String,
            required: false
        },
        updatedBy: {
            type: String,
            required: false
        }
    },
    plugins: {
        pluginId: { type: String, required: true },
        name: { type: String, required: true },
        version: { type: String, required: true },
        description: { type: String, required: false, default: '' },
        author: { type: String, required: false, default: '' },
        icon: { type: String, required: false, default: '' },
        category: { type: String, required: false, default: 'other' },
        pluginType: { type: String, required: false, default: 'feature', enum: ['feature', 'app'] },
        permissions: { type: [String], required: false, default: [] },
        entryPoints: { type: mongoose.Schema.Types.Mixed, required: false, default: {} },
        projectToggle: { type: Boolean, required: false, default: false },
        status: { type: String, required: true, enum: ['active', 'inactive', 'error', 'uninstalled'], default: 'inactive' },
        installedAt: { type: Date, required: false },
        installedBy: { type: String, required: false },
        config: { type: mongoose.Schema.Types.Mixed, required: false, default: {} },
        bundled: { type: Boolean, required: false, default: false },
        registryMeta: { type: mongoose.Schema.Types.Mixed, required: false, default: {} },
        minAppVersion: { type: String, required: false, default: '' },
        sidebar: { type: mongoose.Schema.Types.Mixed, required: false, default: null },
        settingsPanel: { type: mongoose.Schema.Types.Mixed, required: false, default: null },
        widgets: { type: [mongoose.Schema.Types.Mixed], required: false, default: [] },
        hooks: { type: [String], required: false, default: [] },
        webhookUrl: { type: String, required: false, default: '' },
        // Sealed with utils/secretField; never leaves the server except through the admin's reveal.
        webhookSecret: { type: String, required: false },
        appUrl: { type: String, required: false, default: '' },
        previousVersion: { type: String, required: false },
        updatedAt: { type: Date, required: false },
    },
    pluginSettings: {
        pluginId: { type: String, required: true },
        projectId: { type: String, required: true },
        enabled: { type: Boolean, required: true, default: true },
        config: { type: mongoose.Schema.Types.Mixed, required: false, default: {} },
    },
    pluginHookLogs: {
        pluginId: { type: String, required: true },
        deliveryId: { type: String, required: true },
        event: { type: String, required: true },
        attempt: { type: Number, required: true },
        success: { type: Boolean, required: true },
        statusCode: { type: Number, required: false },
        durationMs: { type: Number, required: false },
        error: { type: String, required: false },
    },
    pluginData: {
        pluginId: { type: String, required: true },
        scope: { type: String, required: true, enum: ['company', 'user'] },
        userId: { type: String, required: false, default: '' },
        key: { type: String, required: true },
        json: { type: String, required: true },
        size: { type: Number, required: true },
    },
    pluginRegistry: {
        pluginId: { type: String, required: true },
        name: { type: String, required: true },
        description: { type: String, required: false, default: '' },
        author: { type: String, required: false, default: '' },
        authorUrl: { type: String, required: false, default: '' },
        icon: { type: String, required: false, default: '' },
        category: { type: String, required: false, default: 'other' },
        pluginType: { type: String, required: false, default: 'feature', enum: ['feature', 'app'] },
        latestVersion: { type: String, required: true },
        minAppVersion: { type: String, required: false, default: '' },
        installCount: { type: Number, required: false, default: 0 },
        permissions: { type: [String], required: false, default: [] },
        entryPoints: { type: mongoose.Schema.Types.Mixed, required: false, default: {} },
        projectToggle: { type: Boolean, required: false, default: false },
        featured: { type: Boolean, required: false, default: false },
        tags: { type: [String], required: false, default: [] },
        screenshots: { type: [mongoose.Schema.Types.Mixed], required: false, default: [] },
        releasedAt: { type: String, required: false, default: '' },
        hooks: { type: [String], required: false, default: [] },
        webhookUrl: { type: String, required: false, default: '' },
        appUrl: { type: String, required: false, default: '' },
        sidebar: { type: mongoose.Schema.Types.Mixed, required: false, default: null },
        settingsPanel: { type: mongoose.Schema.Types.Mixed, required: false, default: null },
        widgets: { type: [mongoose.Schema.Types.Mixed], required: false, default: [] },
        changelog: { type: [mongoose.Schema.Types.Mixed], required: false, default: [] },
    },
    system: {
        _id: { type: String, required: true },
        value: { type: mongoose.Schema.Types.Mixed, required: false },
        createdAt: { type: Date, required: false },
    },
    updateHistory: {
        fromVersion: { type: String, required: false },
        toVersion: { type: String, required: false },
        startedAt: { type: Date, required: false },
        completedAt: { type: Date, required: false },
        status: { type: String, required: false },
        failedStep: { type: String, required: false },
        error: { type: String, required: false },
        steps: { type: Array, required: false },
        triggeredBy: { type: String, required: false },
        method: { type: String, required: false },
    },
}

module.exports = { schema };