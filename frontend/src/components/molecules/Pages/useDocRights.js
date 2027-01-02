import { computed, toValue, watch } from 'vue';
import { useStore } from 'vuex';
import { useOtherProjectRules } from '@/composable/otherProjectRules';
import { isOwnerOrAdmin } from '@/utils/roles';

const DOCS_PERMISSION = 'project.project_docs';

/* Mirrors readsDocsOnly in Modules/Pages/helpers/pageAccess.js for the project given, or for docs outside every
   project when none is. The server decides; this only keeps what it would refuse off the screen. A screen that
   shows several projects asks `writesDocsIn` about each, once `loadRules` has read those with rules of their own. */
export function useDocRights(project) {
    const { getters } = useStore();
    const { check, load, loadAll } = useOtherProjectRules();
    const place = computed(() => toValue(project) || {});

    watch(() => (place.value.isGlobalPermission === false ? String(place.value._id) : ''), (withOwnRules) => {
        if (withOwnRules) load(place.value);
    }, { immediate: true });

    const writesDocsIn = (where) => isOwnerOrAdmin(getters['settings/companyUserDetail']?.roleType)
        || check(DOCS_PERMISSION, where || {}) === true;
    const writesDocs = computed(() => writesDocsIn(place.value));

    const anyWithOwnRules = (projectIds) => {
        const asked = new Set(projectIds.map(String));
        return (getters['projectData/projects']?.data || []).some((where) => where.isGlobalPermission === false && asked.has(String(where._id)));
    };

    return { writesDocs, writesDocsIn, anyWithOwnRules, loadRules: loadAll };
}
