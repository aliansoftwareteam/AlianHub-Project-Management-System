<template>
    <section class="el" :aria-label="$t('Epics.links')">
        <h4 class="ah-label el__title">{{ $t('Epics.links') }}</h4>
        <ul v-if="shown.length" class="el__list">
            <li v-for="link in shown" :key="link.id" class="el__item">
                <a class="el__link" :href="link.href" :title="link.href" target="_blank" rel="noopener noreferrer">{{ link.label }}</a>
                <button
                    v-if="canEdit"
                    type="button"
                    class="ah-btn ah-btn--ghost ah-btn--sm el__remove"
                    :disabled="busy"
                    :aria-label="$t('Epics.remove_link', { name: link.label })"
                    :title="$t('Epics.remove_link', { name: link.label })"
                    @click="remove(link)"
                >
                    <ShellIcon name="x" :size="12" />
                </button>
            </li>
        </ul>
        <p v-else class="ah-small el__none">{{ $t('Epics.links_none') }}</p>
        <form v-if="canEdit" class="el__form" @submit.prevent="add">
            <input v-model="url" type="text" inputmode="url" class="ah-input" maxlength="2000" :placeholder="$t('Epics.link_url')" :aria-label="$t('Epics.link_url')" />
            <input v-model="title" type="text" class="ah-input" maxlength="120" :placeholder="$t('Epics.link_title')" :aria-label="$t('Epics.link_title')" />
            <button type="submit" class="ah-btn ah-btn--secondary ah-btn--sm el__add" :disabled="busy || !url.trim()">{{ $t('Epics.add_link') }}</button>
        </form>
    </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { fromInput, hostOf, safeHref } from '@fieldTypes/url';
import { apiRequest } from '@/services';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';

defineOptions({ name: 'EpicLinks' });

const props = defineProps({
    epic: { type: Object, required: true },
    canEdit: { type: Boolean, default: false },
});
const emit = defineEmits(['saved']);

const TOAST = { position: 'top-right' };
const { t } = useI18n();
const toast = useToast();
const url = ref('');
const title = ref('');
const busy = ref(false);

/* A stored value becomes an href only through safeHref, so one that is not http or https is never a link. */
const shown = computed(() => (Array.isArray(props.epic.links) ? props.epic.links : [])
    .map((link) => ({ id: String(link?._id || ''), href: safeHref(link?.url), label: String(link?.title || '').trim() || hostOf(link?.url) }))
    .filter((link) => link.id && link.href));

function send(method, path, body) {
    busy.value = true;
    return apiRequest(method, path, body)
        .then((response) => {
            if (!response?.data?.status) {
                toast.error(response?.data?.statusText || t('Epics.link_failed'), TOAST);
                return false;
            }
            emit('saved', response.data.data);
            return true;
        })
        .catch((error) => {
            toast.error(error?.response?.data?.statusText || t('Epics.link_failed'), TOAST);
            return false;
        })
        .finally(() => { busy.value = false; });
}

async function add() {
    const href = safeHref(fromInput(url.value));
    if (!href) {
        toast.error(t('Epics.link_invalid'), TOAST);
        return;
    }
    if (await send('post', `/api/v2/epics/${props.epic._id}/links`, { url: href, title: title.value.trim() })) {
        url.value = '';
        title.value = '';
    }
}

const remove = (link) => send('delete', `/api/v2/epics/${props.epic._id}/links/${link.id}`);
</script>

<style scoped>
.el { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.el__title { margin: 0; }
.el__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.el__item { display: flex; align-items: center; gap: 6px; min-width: 0; }
.el__link { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--brand); font: var(--text-small); text-decoration: none; }
.el__link:hover, .el__link:focus-visible { text-decoration: underline; }
.el__remove { flex: none; padding: 0 4px; color: var(--ink-2); }
.el__none { margin: 0; }
.el__form { display: flex; flex-direction: column; gap: 6px; }
.el__add { align-self: flex-start; }
</style>
