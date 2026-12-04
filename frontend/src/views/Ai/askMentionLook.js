export const MENTION_KIND_LOOK = Object.freeze({
    connector: { icon: "integrations", group: "Ask.group_apps", label: "Ask.kind_connector" },
    project: { icon: "projects", group: "Ask.group_projects", label: "Ask.kind_project" },
    list: { icon: "layers", group: "Ask.group_lists", label: "Ask.kind_list" },
    task: { icon: "checkSquare", group: "Ask.group_tasks", label: "Ask.kind_task" },
    page: { icon: "docs", group: "Ask.group_docs", label: "Ask.kind_page" },
    person: { icon: "user", group: "Ask.group_people", label: "Ask.kind_person" },
    skill: { icon: "docs", group: "Ask.menu_skills", label: "Ask.kind_skill" }
});

export const mentionIcon = (kind) => (MENTION_KIND_LOOK[kind] || {}).icon || "at";
