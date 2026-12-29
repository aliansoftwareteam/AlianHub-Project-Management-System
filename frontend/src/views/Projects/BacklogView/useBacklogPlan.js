import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { NO_FILTERS, PLANNING, isFiltered, planRequest, tasksPath } from "./planRequests";

const SEARCH_WAIT_MS = 300;
const PAGE_SIZE = 50;

const emptyPage = () => ({ items: [], total: 0, hasMore: false, loading: false, loaded: false, failed: false });

const sourceKey = (projectId) => `ah-backlog-source:${projectId}`;
const readSource = (projectId) => {
    try { return localStorage.getItem(sourceKey(projectId)) || ""; } catch (error) { return ""; }
};
const writeSource = (projectId, id) => {
    try { localStorage.setItem(sourceKey(projectId), id); } catch (error) { /* A browser without storage forgets the choice. */ }
};

/* The plan of one project: its sections with their totals, and the pages of tasks read for each.
 * `mayMakeBacklog()` says whether opening the screen makes the Backlog list a project does not have yet. */
export function useBacklogPlan(projectId, mayMakeBacklog) {
    const plan = ref(null);
    const loading = ref(false);
    const failed = ref(false);
    const pages = reactive({});
    const filters = reactive({ ...NO_FILTERS });
    const sourceId = ref("");
    const tickets = new Map();
    let asked = 0;
    let searchTimer = null;

    const sources = computed(() => [...(plan.value?.backlog ? [plan.value.backlog] : []), ...(plan.value?.sources || [])]);
    const source = computed(() => sources.value.find((section) => section._id === sourceId.value) || plan.value?.backlog || null);
    const sprints = computed(() => plan.value?.sprints || []);
    const shown = computed(() => [...(source.value ? [source.value] : []), ...sprints.value]);
    const filtered = computed(() => isFiltered(filters));
    /* The epic is chosen for the whole screen; the other filters are the backlog's own. */
    const filtersOf = (sectionId) => (sectionId === source.value?._id ? filters : { ...NO_FILTERS, epic: filters.epic });
    const filteredIn = (sectionId) => isFiltered(filtersOf(sectionId));
    const pageOf = (sectionId) => {
        if (!pages[sectionId]) pages[sectionId] = emptyPage();
        return pages[sectionId];
    };

    /* `atLeast` reads pages until that many rows are back, so a reload keeps the rows "Show more" had brought. Answers
     * whether the rows were read; not when the read failed or another one overtook it. */
    async function loadTasks(sectionId, { more = false, atLeast = 0 } = {}) {
        const ticket = (tickets.get(sectionId) || 0) + 1;
        tickets.set(sectionId, ticket);
        const page = pageOf(sectionId);
        page.loading = true;
        let items = more ? page.items : [];
        let answer = null;
        do {
            const { ok, data } = await planRequest("get", tasksPath(sectionId, { skip: items.length, filters: filtersOf(sectionId) }));
            if (tickets.get(sectionId) !== ticket) return false;
            if (!ok) {
                Object.assign(page, { loading: false, failed: true });
                return false;
            }
            const held = new Set(items.map((task) => task._id));
            items = [...items, ...data.items.filter((task) => !held.has(task._id))];
            answer = data;
        } while (answer.hasMore && answer.items.length && items.length < atLeast);
        Object.assign(page, { items, total: answer.total, hasMore: answer.hasMore, loading: false, loaded: true, failed: false });
        return true;
    }

    async function readPlan() {
        const ticket = ++asked;
        const id = projectId();
        const { ok, data } = await planRequest("get", `${PLANNING}?projectId=${id}`);
        if (ticket !== asked) return false;
        failed.value = !ok;
        if (ok) plan.value = data;
        return ok;
    }

    async function load() {
        loading.value = true;
        let ok = await readPlan();
        if (ok && !plan.value.backlog && mayMakeBacklog()) {
            const made = await planRequest("post", "/api/v2/sprints/backlog", { projectId: projectId() });
            if (made.ok) ok = await readPlan();
        }
        loading.value = false;
        if (ok) await Promise.all(shown.value.map((section) => loadTasks(section._id)));
    }

    /* Reads the totals again, and the rows of the sections named: as many rows as were on the screen. Answers whether
     * all of it was read. */
    async function refresh(sectionIds = shown.value.map((section) => section._id)) {
        if (!(await readPlan())) return false;
        const known = new Set(shown.value.map((section) => section._id));
        const fresh = [...known].filter((id) => !pageOf(id).loaded);
        const wanted = [...new Set([...sectionIds.filter((id) => known.has(id)), ...fresh])];
        const read = await Promise.all(wanted.map((id) => loadTasks(id, { atLeast: Math.max(PAGE_SIZE, pageOf(id).items.length) })));
        return read.every(Boolean);
    }

    const setTotals = (sectionId, totals) => {
        const at = (sections) => sections.map((section) => (section._id === sectionId ? { ...section, totals } : section));
        const { backlog } = plan.value;
        plan.value = { ...plan.value, backlog: backlog && at([backlog])[0], sources: at(plan.value.sources), sprints: at(plan.value.sprints) };
    };

    /* Drops the reads still on their way, whose answer would be older than the change about to be shown. Answers the
     * sections they were for, which have to be read again. */
    function interrupt() {
        asked += 1;
        return Object.keys(pages).filter((id) => pages[id].loading).map((id) => {
            tickets.set(id, (tickets.get(id) || 0) + 1);
            pages[id].loading = false;
            return id;
        });
    }

    function chooseSource(id) {
        sourceId.value = id;
        writeSource(projectId(), id);
        loadTasks(id);
    }

    const clearFilters = () => Object.assign(filters, NO_FILTERS);

    watch(() => ({ ...filters }), (now, before) => {
        clearTimeout(searchTimer);
        const affected = now.epic !== before.epic ? shown.value : shown.value.filter((section) => section._id === source.value?._id);
        affected.map((section) => pageOf(section._id)).filter((page) => !page.items.length).forEach((page) => { page.loaded = false; });
        const reload = () => affected.forEach((section) => loadTasks(section._id));
        if (now.search !== before.search) searchTimer = setTimeout(reload, SEARCH_WAIT_MS);
        else reload();
    });

    watch(projectId, (id) => {
        asked += 1;
        plan.value = null;
        failed.value = false;
        tickets.clear();
        Object.keys(pages).forEach((key) => delete pages[key]);
        clearFilters();
        sourceId.value = readSource(id);
        if (id) load();
    }, { immediate: true });

    onBeforeUnmount(() => {
        asked += 1;
        tickets.clear();
        clearTimeout(searchTimer);
    });

    return { plan, loading, failed, pages, pageOf, filters, filtered, filteredIn, sources, source, sprints, shown, load, loadTasks, refresh, setTotals, interrupt, chooseSource, clearFilters };
}
