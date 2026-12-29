import { ref } from "vue";
import { REPO_URL } from "@/config/env";

const STORAGE_KEY = "ah_community";
const NUDGE_AFTER_LOGINS = 5;

function load() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}
function save(data) { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }

export const COMMUNITY_LINKS = {
    repo: REPO_URL,
    star: REPO_URL,
    issues: `${REPO_URL}/issues`,
    newFeature: `${REPO_URL}/issues/new?template=feature_request.md&labels=community`,
    newBug: `${REPO_URL}/issues/new?template=bug_report.md&labels=community`,
    discussions: `${REPO_URL}/discussions`,
};

export function dismissStarPrompt() {
    const data = load();
    data.starDismissed = true;
    save(data);
}

export function isStarDismissed() {
    return !!load().starDismissed;
}

const nudgeVisible = ref(false);

export function useCommunityNudge() {
    function recordLogin() {
        const data = load();
        data.logins = (data.logins || 0) + 1;
        save(data);
        if (!data.nudgeDismissed && data.logins >= NUDGE_AFTER_LOGINS) {
            nudgeVisible.value = true;
        }
    }

    function dismissNudge() {
        nudgeVisible.value = false;
        const data = load();
        data.nudgeDismissed = true;
        save(data);
    }

    return { nudgeVisible, recordLogin, dismissNudge };
}
