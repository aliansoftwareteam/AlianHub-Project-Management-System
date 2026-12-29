import { computed } from "vue";
import { useStore } from "vuex";
import { useGetterFunctions } from "@/composable";

const TEAM_PREFIX = "tId_";

const initialOf = (name) => (String(name || "").trim().charAt(0) || "?").toUpperCase();

export function useEpicPeople(projectData = () => ({})) {
    const { getters } = useStore();
    const { getUser, getTeam } = useGetterFunctions();

    /* Who an id on an epic or a task names, or null when the id names nobody this browser knows. */
    const personOf = (id) => {
        const key = String(id || "");
        if (!key) return null;
        if (key.startsWith(TEAM_PREFIX)) {
            const team = getTeam(key.slice(TEAM_PREFIX.length));
            return team ? { id: key, name: team.name || "", image: "", initial: initialOf(team.name) } : null;
        }
        const user = getUser(key);
        if (!user) return null;
        const name = user.Employee_Name || "";
        return { id: key, name, image: user.Employee_profileImageURL || "", initial: initialOf(name) };
    };

    /* The server takes a person who can open the project: a private project's people, otherwise anyone active in the company. */
    const candidates = computed(() => {
        const project = projectData() || {};
        const ids = project.isPrivateSpace
            ? (project.AssigneeUserId || [])
            : (getters["settings/companyUsers"] || []).filter((user) => user.isDelete === false).map((user) => user.userId);
        return [...new Set(ids.filter((id) => id && !String(id).startsWith(TEAM_PREFIX)).map(String))]
            .map(personOf)
            .filter(Boolean)
            .sort((a, b) => a.name.localeCompare(b.name));
    });

    return { personOf, candidates };
}
