import { computed, toValue, watch } from 'vue';
import { useStore } from 'vuex';
import { useOtherProjectRules } from '@/composable/otherProjectRules';
import { isOwnerOrAdmin } from '@/utils/roles';

const DOCS_PERMISSION = 'project.project_docs';

/* Mirrors readsDocsOnly in Modules/Pages/helpers/pageAccess.js for the project given, or for docs outside every
   project when none is. The server decides; this only keeps what it would refuse off the screen. */
export function useDocRights(project) {
    const { getters } = useStore();
    const { check, load } = useOtherProjectRules();
    const place = computed(() => toValue(project) || {});

    watch(() => (place.value.isGlobalPermission === false ? String(place.value._id) : ''), (withOwnRules) => {
        if (withOwnRules) load(place.value);
    }, { immediate: true });

    const writesDocs = computed(() => isOwnerOrAdmin(getters['settings/companyUserDetail']?.roleType)
        || check(DOCS_PERMISSION, place.value) === true);

    return { writesDocs };
}
