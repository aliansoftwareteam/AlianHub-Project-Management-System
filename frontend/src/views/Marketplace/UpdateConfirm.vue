<template>
    <Teleport to="body">
        <div class="uc__wrap" @click.self="$emit('cancel')">
            <div class="uc" role="dialog" aria-modal="true" :aria-labelledby="titleId" data-test="update-confirm">
                <h3 :id="titleId" class="uc__title">{{ $t('Marketplace.update_title', { name: plugin.name, version: update.latestVersion }) }}</h3>
                <template v-if="update.addedPermissions.length">
                    <p class="uc__lead">{{ $t('Marketplace.update_new_permissions') }}</p>
                    <ul class="uc__perms" data-test="update-new-permissions">
                        <li v-for="permission in update.addedPermissions" :key="permission">{{ permission }}</li>
                    </ul>
                </template>
                <template v-if="update.changelog?.length">
                    <p class="uc__lead">{{ $t('Marketplace.update_whats_new', { version: update.latestVersion }) }}</p>
                    <PluginChangelog :entries="update.changelog" class="uc__changelog" />
                </template>
                <p class="uc__note">{{ $t('Marketplace.update_keeps_settings') }}</p>
                <div class="uc__actions">
                    <button ref="cancelBtn" type="button" class="uc__btn" @click="$emit('cancel')">{{ $t('Projects.cancel') }}</button>
                    <button type="button" class="uc__btn uc__btn--primary" :disabled="busy" @click="$emit('confirm')">
                        {{ busy ? '…' : $t('Marketplace.update') }}
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';
import PluginChangelog from './PluginChangelog.vue';

const props = defineProps({
    plugin: { type: Object, required: true },
    update: { type: Object, required: true },
    busy: { type: Boolean, default: false },
});
const emit = defineEmits(['confirm', 'cancel']);

const titleId = `uc-title-${props.plugin.pluginId}`;
const cancelBtn = ref(null);
const onKey = (event) => { if (event.key === 'Escape') emit('cancel'); };

onMounted(() => {
    document.addEventListener('keydown', onKey);
    cancelBtn.value?.focus();
});
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<style scoped>
.uc__wrap { position: fixed; inset: 0; z-index: 1300; display: flex; align-items: center; justify-content: center;
    padding: 16px; background: var(--scrim); font-family: var(--font-ui); animation: ah-fade-in var(--motion-base) var(--ease-out); }
.uc { width: 100%; max-width: 420px; padding: 20px; background: var(--surface); border-radius: 12px;
    box-shadow: var(--shadow-ink); animation: ah-rise-in var(--motion-base) var(--ease-out); }
.uc__title { margin: 0 0 12px; font-size: 14.5px; font-weight: 600; color: var(--ink); }
.uc__lead { margin: 0 0 6px; font-size: 12.5px; font-weight: 600; color: var(--ink); }
.uc__perms { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; padding: 0; margin: 0 0 14px; }
.uc__perms li { font-size: 12px; padding: 3px 10px; border-radius: 12px; background: var(--warn-bg); color: var(--warn); }
.uc__changelog { margin: 0 0 14px; max-height: 180px; overflow-y: auto; }
.uc__note { margin: 0 0 18px; font-size: 12px; color: var(--ink-2); }
.uc__actions { display: flex; gap: 10px; }
.uc__btn { flex: 1; padding: 8px 14px; font-family: inherit; font-size: 13px; font-weight: 600; color: var(--ink);
    background: var(--surface); border: 1px solid var(--border); border-radius: 8px; cursor: pointer; }
.uc__btn:hover { background: var(--fill); }
.uc__btn--primary { color: var(--on-brand); background: var(--brand); border-color: var(--brand); }
.uc__btn--primary:hover:not(:disabled) { background: var(--brand); opacity: .9; }
.uc__btn:disabled { opacity: .7; cursor: default; }
</style>
