import { childrenKey, loadedChildren } from "@/store/ProjectData/taskTree";
import { pagedPast } from "@/views/Projects/ListView/listFilter";

/* A row opens with one page of its subtasks, and the rest are read when someone asks for them. */

const pageOf = (bucket, task, item) => bucket?.frontier?.[childrenKey(String(task._id), item)];

/* How many subtasks of a task are still on the server, for the row that opened it. A searched row that carries its
 * matches shows those alone, and the pages hold no archived subtasks. A task that moved to another group since it was
 * opened was not read under that group, so its count of children (`total`) decides until the next page answers. */
export function subtasksLeft({ bucket, task, item, total, archived, searched }) {
    if (archived || (searched && task.subtaskArray?.length)) return 0;
    const page = pageOf(bucket, task, item);
    if (page) return page.left;
    const loaded = loadedChildren(bucket, task._id).filter((sub) => !sub.deletedStatusKey).length;
    return loaded ? Math.max(0, total - loaded) : 0;
}

/* What to add to the request for the next page. Rows are counted up to the last one a page brought, since a subtask
 * that was deleted or arrived as an event since then moves where the next page starts. */
export const nextSubtasks = ({ bucket, task, item }) => ({
    moreSubtasks: true,
    skip: pagedPast(loadedChildren(bucket, task._id), pageOf(bucket, task, item), item.indexName) ?? 0
});
