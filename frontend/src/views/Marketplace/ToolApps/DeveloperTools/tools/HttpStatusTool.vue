<template>
    <div class="dvt">
        <input
            v-model="query"
            type="search"
            class="ah-input"
            data-test="dev-http-search"
            :placeholder="$t('DevTools.http_search')"
            :aria-label="$t('DevTools.http_search')"
        />
        <p v-if="!groups.length" class="dvt-note">{{ $t('DevTools.http_none', { query }) }}</p>
        <section v-for="group in groups" :key="group.key">
            <h3 class="dvt-section-title">{{ $t(group.key) }}</h3>
            <table class="dvt-table">
                <tbody>
                    <tr v-for="status in group.statuses" :key="status.code" :data-test="`dev-http-${status.code}`">
                        <th class="dvt-mono">{{ status.code }}</th>
                        <td><strong>{{ status.phrase }}</strong><br />{{ $t(status.descKey) }}</td>
                    </tr>
                </tbody>
            </table>
        </section>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { HTTP_STATUSES, searchStatuses } from '../lib/httpStatus';

const { t } = useI18n();
const query = ref('');

const groups = computed(() => {
    const found = searchStatuses(HTTP_STATUSES, query.value, (status) => t(status.descKey));
    const keys = Array.from(new Set(found.map((status) => status.classKey)));
    return keys.map((key) => ({ key, statuses: found.filter((status) => status.classKey === key) }));
});
</script>

<style scoped src="./devTool.css"></style>
