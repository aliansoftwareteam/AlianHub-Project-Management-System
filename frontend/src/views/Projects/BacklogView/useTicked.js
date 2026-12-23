import { computed, ref } from "vue";

/* The ticked rows of the screen, across its sections. Shift ticks every row between the last one and this one. */
export function useTicked(sectionRows) {
    const ids = ref(new Set());
    let anchor = "";

    const has = (id) => ids.value.has(id);
    const list = computed(() => [...ids.value]);

    function toggle(id, sectionId, { range = false } = {}) {
        const next = new Set(ids.value);
        const rows = sectionRows(sectionId).filter((task) => !task.archived).map((task) => task._id);
        const from = rows.indexOf(anchor);
        const to = rows.indexOf(id);
        if (range && from !== -1 && to !== -1) rows.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((row) => next.add(row));
        else if (next.has(id)) next.delete(id);
        else next.add(id);
        ids.value = next;
        anchor = id;
    }

    const clear = () => { ids.value = new Set(); };

    return { list, has, toggle, clear };
}
