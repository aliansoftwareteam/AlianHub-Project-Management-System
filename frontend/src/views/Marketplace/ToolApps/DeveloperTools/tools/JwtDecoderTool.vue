<template>
    <div class="dvt">
        <label class="dvt-field">
            {{ $t('DevTools.jwt_token') }}
            <textarea v-model="token" class="ah-input dvt-area" rows="5" spellcheck="false" data-test="dev-jwt-input"></textarea>
        </label>
        <p class="dvt-warn" data-test="dev-jwt-warning">{{ $t('DevTools.jwt_not_verified') }}</p>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <template v-else-if="decoded">
            <table class="dvt-table" data-test="dev-jwt-times">
                <tbody>
                    <tr>
                        <th>{{ $t('DevTools.jwt_algorithm') }}</th>
                        <td class="dvt-mono">{{ decoded.algorithm || '—' }}</td>
                    </tr>
                    <tr v-for="row in times" :key="row.key">
                        <th>{{ $t(row.label) }}</th>
                        <td>
                            {{ row.value ? formatDate(row.value) : '—' }}
                            <span v-if="row.status" class="dvt-tag" :class="row.status.css">{{ $t(row.status.label) }}</span>
                        </td>
                    </tr>
                </tbody>
            </table>
            <div class="dvt-cols">
                <OutputBox :value="pretty(decoded.header)" :label="$t('DevTools.jwt_header')" :rows="8" />
                <OutputBox :value="pretty(decoded.payload)" :label="$t('DevTools.jwt_claims')" :rows="8" />
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { decodeJwt, errorText } from '../lib/shared';

const { t, locale } = useI18n();
const token = ref('');

const state = computed(() => {
    if (!token.value.trim()) return { decoded: null, error: '' };
    try {
        return { decoded: decodeJwt(token.value), error: '' };
    } catch (e) {
        return { decoded: null, error: errorText(t, e) };
    }
});
const decoded = computed(() => state.value.decoded);
const error = computed(() => state.value.error);

const times = computed(() => {
    const d = decoded.value;
    return [
        { key: 'iat', label: 'DevTools.jwt_issued', value: d.issuedAt },
        { key: 'nbf', label: 'DevTools.jwt_not_before', value: d.notBefore, status: d.notYetValid ? { css: 'dvt-tag--changed', label: 'DevTools.jwt_not_yet' } : null },
        {
            key: 'exp',
            label: 'DevTools.jwt_expires',
            value: d.expiresAt,
            status: d.expired === null ? null : d.expired ? { css: 'dvt-tag--removed', label: 'DevTools.jwt_expired' } : { css: 'dvt-tag--added', label: 'DevTools.jwt_active' },
        },
    ];
});

const pretty = (value) => JSON.stringify(value, null, 2);
const formatDate = (iso) => new Date(iso).toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'long' });
</script>

<style scoped src="./devTool.css"></style>
