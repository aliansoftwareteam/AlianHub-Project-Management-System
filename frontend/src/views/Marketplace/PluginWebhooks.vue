<template>
    <div class="pwh" data-test="plugin-webhooks">
        <div class="pp-card">
            <h3 class="pp-card-title">{{ $t('Marketplace.webhooks') }}</h3>
            <dl class="pwh__facts">
                <dt>{{ $t('Marketplace.webhook_url') }}</dt>
                <dd><code class="pwh__code" data-test="webhook-url">{{ plugin.webhookUrl }}</code></dd>
                <dt>{{ $t('Marketplace.webhook_events') }}</dt>
                <dd class="pwh__events">
                    <span v-for="event in plugin.hooks" :key="event" class="pwh__chip">{{ event }}</span>
                </dd>
                <dt>{{ $t('Marketplace.webhook_secret') }}</dt>
                <dd class="pwh__secret">
                    <code class="pwh__code" data-test="webhook-secret">{{ secret || '••••••••••••••••' }}</code>
                    <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :disabled="loadingSecret" data-test="webhook-reveal" @click="toggleSecret">
                        {{ secret ? $t('Marketplace.webhook_hide') : $t('Marketplace.webhook_reveal') }}
                    </button>
                </dd>
            </dl>
            <p class="pwh__hint">{{ $t('Marketplace.webhook_signature_hint') }}</p>
            <div class="pwh__actions">
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="testing" data-test="webhook-test" @click="sendTest">
                    {{ testing ? $t('Marketplace.webhook_sending') : $t('Marketplace.webhook_send_test') }}
                </button>
                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="loading" @click="load">
                    {{ $t('Marketplace.webhook_refresh') }}
                </button>
            </div>
        </div>

        <div class="pp-card">
            <h3 class="pp-card-title">{{ $t('Marketplace.webhook_history') }}</h3>
            <p v-if="failed" class="pwh__empty">{{ $t('Marketplace.webhook_history_failed') }}</p>
            <p v-else-if="!loading && !deliveries.length" class="pwh__empty" data-test="webhook-empty">{{ $t('Marketplace.webhook_history_empty') }}</p>
            <table v-else class="pwh__table" data-test="webhook-history">
                <thead>
                    <tr>
                        <th>{{ $t('Marketplace.webhook_col_when') }}</th>
                        <th>{{ $t('Marketplace.webhook_col_event') }}</th>
                        <th>{{ $t('Marketplace.webhook_col_attempt') }}</th>
                        <th>{{ $t('Marketplace.webhook_col_result') }}</th>
                        <th>{{ $t('Marketplace.webhook_col_duration') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(row, index) in deliveries" :key="`${row.deliveryId}-${row.attempt}-${index}`" :data-success="row.success">
                        <td>{{ when(row.createdAt) }}</td>
                        <td><code class="pwh__code">{{ row.event }}</code></td>
                        <td>{{ row.attempt }}</td>
                        <td>
                            <span class="pwh__result" :class="row.success ? 'pwh__result--ok' : 'pwh__result--failed'">
                                {{ row.statusCode || $t('Marketplace.webhook_no_response') }}
                            </span>
                            <span v-if="row.error" class="pwh__error">{{ row.error }}</span>
                        </td>
                        <td>{{ row.durationMs != null ? $t('Marketplace.webhook_ms', { ms: row.durationMs }) : '' }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';

const props = defineProps({
    plugin: { type: Object, required: true },
});

const { t, locale } = useI18n();
const $toast = useToast();
const deliveries = ref([]);
const loading = ref(false);
const failed = ref(false);
const testing = ref(false);
const secret = ref('');
const loadingSecret = ref(false);

const base = () => `/api/v2/plugins/${encodeURIComponent(props.plugin.pluginId)}/hooks`;
const errorText = (error) => error?.response?.data?.statusText || t('Marketplace.action_failed');

async function load() {
    loading.value = true;
    try {
        const res = await apiRequest('get', `${base()}/history`);
        deliveries.value = res?.data?.data?.deliveries || [];
        failed.value = false;
    } catch {
        failed.value = true;
    } finally {
        loading.value = false;
    }
}

async function sendTest() {
    testing.value = true;
    try {
        const res = await apiRequest('post', `${base()}/test`);
        const outcome = res?.data?.data || {};
        if (outcome.success) $toast.success(t('Marketplace.webhook_test_ok', { status: outcome.statusCode }), { position: 'top-right' });
        else $toast.error(t('Marketplace.webhook_test_failed', { reason: outcome.statusCode || outcome.error || '' }), { position: 'top-right' });
    } catch (error) {
        $toast.error(errorText(error), { position: 'top-right' });
    } finally {
        testing.value = false;
        load();
    }
}

async function toggleSecret() {
    if (secret.value) {
        secret.value = '';
        return;
    }
    loadingSecret.value = true;
    try {
        const res = await apiRequest('get', `${base()}/secret`);
        secret.value = res?.data?.data?.secret || '';
    } catch (error) {
        $toast.error(errorText(error), { position: 'top-right' });
    } finally {
        loadingSecret.value = false;
    }
}

const when = (value) => (value ? new Date(value).toLocaleString(locale.value) : '');

onMounted(load);
watch(() => props.plugin.pluginId, () => {
    secret.value = '';
    load();
});
</script>

<style scoped>
.pwh__facts { display: grid; grid-template-columns: max-content 1fr; gap: 10px 16px; margin: 0 0 12px; font-size: 13px; }
.pwh__facts dt { color: var(--ink-2); }
.pwh__facts dd { margin: 0; color: var(--ink); min-width: 0; }
.pwh__code { font-family: var(--font-mono); font-size: 12px; word-break: break-all; }
.pwh__events { display: flex; flex-wrap: wrap; gap: 6px; }
.pwh__chip { font-family: var(--font-mono); font-size: 12px; padding: 2px 8px; border-radius: var(--r-chip); border: 1px solid var(--border); color: var(--ink-2); }
.pwh__secret { display: flex; align-items: center; gap: 10px; }
.pwh__hint { margin: 0 0 12px; font-size: 12px; color: var(--ink-2); }
.pwh__actions { display: flex; gap: 8px; }
.pwh__empty { margin: 0; font-size: 13px; color: var(--ink-2); }
.pwh__table { width: 100%; border-collapse: collapse; font-size: 13px; }
.pwh__table th { text-align: left; font-weight: 600; color: var(--ink-2); padding: 6px 8px; border-bottom: 1px solid var(--border); }
.pwh__table td { padding: 8px; border-bottom: 1px solid var(--border); color: var(--ink); vertical-align: top; }
.pwh__result { display: inline-block; padding: 1px 8px; border-radius: var(--r-chip); font-weight: 600; font-size: 12px; }
.pwh__result--ok { background: var(--ok-bg); color: var(--ok-ink); }
.pwh__result--failed { background: var(--danger-bg); color: var(--danger-ink); }
.pwh__error { display: block; margin-top: 4px; font-size: 12px; color: var(--ink-2); }
</style>
