<template>
    <div class="dvt">
        <label class="dvt-field">
            {{ $t('DevTools.subnet_input') }}
            <input v-model="input" type="text" class="ah-input dvt-mono" spellcheck="false" data-test="dev-subnet-input" />
        </label>
        <p class="dvt-note">{{ $t('DevTools.subnet_help') }}</p>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <table v-else-if="info" class="dvt-table" data-test="dev-subnet-result">
            <tbody>
                <tr v-for="row in rows" :key="row.key">
                    <th>{{ $t(`DevTools.subnet_${row.key}`) }}</th>
                    <td class="dvt-mono" :data-test="`dev-subnet-${row.key}`">{{ row.value }}</td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { calculateSubnet } from '../lib/subnet';
import { errorText } from '../lib/shared';

const { t, locale } = useI18n();
const input = ref('192.168.1.10/24');

const state = computed(() => {
    if (!input.value.trim()) return { info: null, error: '' };
    try {
        return { info: calculateSubnet(input.value), error: '' };
    } catch (e) {
        return { info: null, error: errorText(t, e) };
    }
});
const info = computed(() => state.value.info);
const error = computed(() => state.value.error);

const rows = computed(() => {
    const i = info.value;
    const number = (n) => n.toLocaleString(locale.value);
    return [
        { key: 'cidr', value: i.cidr },
        { key: 'netmask', value: `${i.netmask} (/${i.prefix})` },
        { key: 'wildcard', value: i.wildcard },
        { key: 'network', value: i.network },
        { key: 'broadcast', value: i.broadcast || '—' },
        { key: 'range', value: `${i.firstHost} – ${i.lastHost}` },
        { key: 'total', value: number(i.total) },
        { key: 'usable', value: number(i.usable) },
        { key: 'scope', value: t(i.private ? 'DevTools.subnet_private' : 'DevTools.subnet_public') },
    ];
});
</script>

<style scoped src="./devTool.css"></style>
