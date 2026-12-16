import { computed } from 'vue';
import { useStore } from 'vuex';
import { isOwnerOrAdmin } from '@/utils/roles';

/* Mirrors requireCompanyAdmin on every plugin write route, so a member never sees a button the server refuses. */
export function useCanManagePlugins() {
    const store = useStore();
    return computed(() => isOwnerOrAdmin(store.getters['settings/companyUserDetail']?.roleType));
}
