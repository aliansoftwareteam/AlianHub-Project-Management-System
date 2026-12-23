import { computed, inject, onBeforeUnmount, provide, shallowRef, watch } from "vue";
import { apiRequest } from "@/services";
import { useEpicsChanged } from "./epicsChanged";

const PROJECT_EPICS = Symbol("projectEpics");

const NONE = Object.freeze({
    live: shallowRef([]),
    archived: shallowRef([]),
    byId: shallowRef(new Map()),
    noEpicCount: shallowRef(null),
    want: () => () => {},
});

/* The live read carries the count of tasks in no epic, so the Epics panel shows it without a request of its own. */
const read = (projectId, archived) => apiRequest("get", `/api/v2/epics?projectId=${projectId}${archived ? "&archived=1" : "&noEpic=1"}`)
    .then((response) => (response.data?.status ? response.data : null));

/* Nothing is read until a consumer wants the epics, so a project that shows no epic filter or column costs no request. */
export function provideProjectEpics(projectId) {
    const live = shallowRef([]);
    const archived = shallowRef([]);
    const noEpicCount = shallowRef(null);
    const wants = shallowRef([]);
    const id = computed(() => String(projectId() || ""));
    const wanted = computed(() => wants.value.some((want) => want()));
    let loadedFor = "";
    let loadingFor = "";
    let again = false;

    async function load() {
        const asked = id.value;
        if (!asked) return;
        if (loadingFor) {
            again = true;
            return;
        }
        loadingFor = asked;
        try {
            const [liveRead, archivedRead] = await Promise.all([read(asked, false), read(asked, true)]);
            if (asked === id.value && liveRead && archivedRead) {
                live.value = liveRead.data || [];
                archived.value = archivedRead.data || [];
                noEpicCount.value = liveRead.noEpic ? Number(liveRead.noEpic.taskCount) || 0 : null;
                loadedFor = asked;
            }
        } catch (error) {
            console.error("ERROR in fetch epics: ", error);
        } finally {
            loadingFor = "";
            if (again) {
                again = false;
                load();
            }
        }
    }

    watch([id, wanted], ([now, on]) => {
        if (now !== loadedFor) {
            live.value = [];
            archived.value = [];
            noEpicCount.value = null;
            loadedFor = "";
        }
        if (now && on && !loadedFor && loadingFor !== now) load();
    }, { immediate: true });

    // A change nobody is showing is not read; the list is read again when someone wants it.
    useEpicsChanged(() => id.value, () => {
        if (wanted.value) load();
        else loadedFor = "";
    });

    const shared = {
        live,
        archived,
        byId: computed(() => new Map([...live.value, ...archived.value].map((epic) => [String(epic._id), epic]))),
        noEpicCount,
        want(getter) {
            wants.value = [...wants.value, getter];
            return () => { wants.value = wants.value.filter((held) => held !== getter); };
        },
    };
    provide(PROJECT_EPICS, shared);
    return shared;
}

export const projectEpics = () => inject(PROJECT_EPICS, NONE);

export function useProjectEpics(wanted = () => true) {
    const shared = projectEpics();
    onBeforeUnmount(shared.want(wanted));
    return shared;
}
