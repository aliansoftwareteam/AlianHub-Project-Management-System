import { computed, inject, provide, ref, watch } from "vue";
import { EPIC_GROUP } from "@viewSettings";

const BOARD_LANES = Symbol("boardLanes");
const NO_LANES = "none";
const COLUMNS_OF = Object.freeze({ assignee: 1, priority: 2, epic: EPIC_GROUP });

/* What is folded, kept so "Collapse all" also covers a row that appears later: `all`, and the rows that differ from it. */
const OPEN = Object.freeze({ all: false, except: [] });

export const laneStorageKey = (userId, projectId, laneBy) => `board.lanes.${userId || ""}.${projectId || ""}.${laneBy}`;

function readFolded(key) {
    try {
        const saved = JSON.parse(localStorage.getItem(key) || "null");
        return saved ? { all: saved.all === true, except: (Array.isArray(saved.except) ? saved.except : []).map(String) } : OPEN;
    } catch (error) {
        return OPEN;
    }
}

function writeFolded(key, folded) {
    try {
        if (folded.all || folded.except.length) localStorage.setItem(key, JSON.stringify(folded));
        else localStorage.removeItem(key);
    } catch (error) {
        // Private-mode storage refuses writes; the rows stay folded until the page is left.
    }
}

/* The Board's rows are chosen in the toolbar and drawn by the Board, so the project page holds the choice for both. */
export function provideBoardLanes({ laneBy, groupBy, userId, projectId }) {
    const isColumns = (choice) => COLUMNS_OF[choice] !== undefined && COLUMNS_OF[choice] === groupBy();
    const shown = computed(() => (isColumns(laneBy.value) ? NO_LANES : laneBy.value));
    const key = computed(() => laneStorageKey(userId(), projectId(), laneBy.value));
    const folded = ref(OPEN);
    watch(key, (now) => { folded.value = readFolded(now); }, { immediate: true });

    const fold = (next) => {
        folded.value = next;
        writeFolded(key.value, next);
    };
    const differs = (id) => folded.value.except.includes(id);

    const lanes = {
        laneBy,
        isColumns,
        shown,
        active: computed(() => shown.value !== NO_LANES),
        choose: (value) => { laneBy.value = value; },
        isFolded: (id) => folded.value.all !== differs(id),
        toggle: (id) => fold({ ...folded.value, except: differs(id) ? folded.value.except.filter((held) => held !== id) : [...folded.value.except, id] }),
        foldAll: () => fold({ all: true, except: [] }),
        openAll: () => fold(OPEN),
    };
    provide(BOARD_LANES, lanes);
    return lanes;
}

export const useBoardLanes = () => inject(BOARD_LANES, null);
