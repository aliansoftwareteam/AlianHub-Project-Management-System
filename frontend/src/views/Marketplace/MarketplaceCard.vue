<template>
    <div class="mp-card" :class="{ 'mp-card--shot': shot }" data-test="mp-card" @click="$emit('open', plugin)">
        <div v-if="shot" class="mp-card-shotbox">
            <img
                class="mp-card-shot"
                :src="shot.url"
                :alt="shot.caption || plugin.name"
                loading="lazy"
                referrerpolicy="no-referrer"
                data-test="mp-card-shot"
            />
        </div>
        <div class="mp-card-header">
            <PluginIcon :icon="plugin.icon || 'extension'" size="lg" colored />
            <div class="mp-card-info">
                <h3 class="mp-card-name">{{ plugin.name }}</h3>
                <span class="mp-card-author">{{ plugin.author }}</span>
                <RatingStars v-if="plugin.rating?.count" :average="plugin.rating.average" :count="plugin.rating.count" class="mp-card-rating" />
            </div>
        </div>
        <div class="mp-card-badges">
            <span v-if="plugin.pluginType === 'app'" class="mp-badge app-type">{{ $t('Marketplace.type_app') }}</span>
            <span v-if="canManage && hasUpdate" class="mp-badge update" data-test="mp-update-badge">{{ $t('Marketplace.update_available') }}</span>
            <span v-else-if="bundled" class="mp-badge bundled">{{ $t('Marketplace.bundled') }}</span>
            <span v-else-if="installed" class="mp-badge installed">{{ $t('Marketplace.installed') }}</span>
            <span v-else class="mp-badge">v{{ plugin.latestVersion }}</span>
            <span v-if="fresh" class="mp-badge new" data-test="mp-new-badge">{{ $t('Marketplace.new_badge') }}</span>
        </div>
        <p class="mp-card-desc">{{ plugin.description }}</p>
        <div class="mp-card-footer">
            <span class="mp-card-cat">{{ $t('Marketplace.cat_' + (plugin.category || 'other')) }}</span>
            <span class="mp-card-installs" data-test="mp-install-count">{{ $t('Marketplace.install_count', { n: installs }, installs) }}</span>
            <template v-if="canManage">
                <button v-if="installed" class="mp-btn mp-btn--outline" @click.stop="$emit('uninstall', plugin)">
                    {{ $t('Marketplace.uninstall') }}
                </button>
                <button v-else class="mp-btn" @click.stop="$emit('install', plugin)">
                    {{ $t('Marketplace.install') }}
                </button>
            </template>
        </div>
    </div>
</template>

<script setup>
import { computed } from 'vue';
import { installsOf } from '@pluginCatalog';
import PluginIcon from './PluginIcon.vue';
import RatingStars from './RatingStars.vue';

const props = defineProps({
    plugin: { type: Object, required: true },
    canManage: { type: Boolean, default: false },
    installed: { type: Boolean, default: false },
    bundled: { type: Boolean, default: false },
    hasUpdate: { type: Boolean, default: false },
    fresh: { type: Boolean, default: false },
});
defineEmits(['open', 'install', 'uninstall']);

const installs = computed(() => installsOf(props.plugin));
const shot = computed(() => props.plugin.screenshots?.[0] || null);
</script>

<style scoped>
.mp-card { display: flex; flex-direction: column; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 16px; cursor: pointer; transition: box-shadow 0.15s; min-width: 0; }
.mp-card:hover { box-shadow: 0 2px 8px var(--shadow-ink); }
.mp-card--shot { padding-top: 0; overflow: hidden; }
/* Zoomed to the top-left corner, where an app's name and first controls sit, so the card shows something legible. */
.mp-card-shotbox { margin: 0 -16px 14px; aspect-ratio: 16 / 9; overflow: hidden; background: var(--surface-hover); border-bottom: 1px solid var(--border); }
.mp-card-shot { display: block; width: 160%; max-width: none; }

.mp-card-header { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.mp-card-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
.mp-card-header :deep(.pi) { flex-shrink: 0; }
.mp-card-info { flex: 1; min-width: 0; }
.mp-card-name { font-size: 15px; font-weight: 600; color: var(--ink); margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mp-card-author { display: block; font-size: 12px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.mp-card-rating { margin-top: 3px; }

.mp-badge { font-size: 11px; padding: 2px 8px; border-radius: 10px; background: var(--surface); color: var(--ink-2); white-space: nowrap; }
.mp-badge.installed { background: var(--ok-bg); color: var(--ok); }
.mp-badge.bundled { background: var(--brand-tint); color: var(--brand); }
.mp-badge.update { background: var(--warn-bg); color: var(--warn); }
.mp-badge.app-type { background: var(--brand-tint); color: var(--brand); }
.mp-badge.new { background: var(--ok-bg); color: var(--ok); font-weight: 600; }

.mp-card-desc { font-size: 13px; color: var(--ink-2); line-height: 1.5; margin: 0 0 12px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

.mp-card-footer { display: flex; align-items: center; gap: 8px; margin-top: auto; }
.mp-card-cat { font-size: 11px; color: var(--ink-2); text-transform: capitalize; }
.mp-card-installs { margin-left: auto; margin-right: 2px; font-size: 11px; color: var(--ink-2); }

.mp-btn { padding: 6px 14px; font-size: 13px; font-weight: 500; border: none; border-radius: 6px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.mp-btn:hover { opacity: 0.9; }
.mp-btn--outline { background: none; border: 1px solid var(--border); color: var(--ink-2); }
.mp-btn--outline:hover { border-color: var(--danger); color: var(--danger); }
</style>
