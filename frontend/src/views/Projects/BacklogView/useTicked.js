import { computed, ref } from "vue";

/* The ticked rows of the screen, across its sections, also the ones a search has since hidden. Shift ticks every row between the last one and this one. */
export function useTicked(sectionRows) {
    const picked = ref(new Map());
    let anchor = "";

    const has = (id) => picked.value.has(id);
    const list = computed(() => [...picked.value.keys()]);

    function toggle(id, sectionId, { range = false } = {}) {
        const next = new Map(picked.value);
        const tasks = sectionRows(sectionId).filter((task) => !task.archived);
        const rows = tasks.map((task) => task._id);
        const from = rows.indexOf(anchor);
        const to = rows.indexOf(id);
        if (range && from !== -1 && to !== -1) tasks.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((task) => next.set(task._id, task));
        else if (next.has(id)) next.delete(id);
        else if (to !== -1) next.set(id, tasks[to]);
        picked.value = next;
        anchor = id;
    }

    const clear = () => { picked.value = new Map(); };

    /* The ticked tasks, as they were when ticked. */
    const tasks = () => [...picked.value.values()];

    return { list, has, tasks, toggle, clear };
}
