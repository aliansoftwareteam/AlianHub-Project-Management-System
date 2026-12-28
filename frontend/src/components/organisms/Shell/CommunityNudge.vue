<template>
    <transition name="ah-fade">
        <div v-if="nudgeVisible" class="ah-community-nudge" role="status">
            <ShellIcon name="github" :size="16" />
            <span>{{ $t('Community.nudge_text') }}</span>
            <div class="ah-community-nudge__actions">
                <a :href="COMMUNITY_LINKS.newFeature" target="_blank" rel="noopener" class="ah-community-nudge__link" @click="dismissNudge">{{ $t('Community.request_feature') }}</a>
                <a :href="COMMUNITY_LINKS.newBug" target="_blank" rel="noopener" class="ah-community-nudge__link" @click="dismissNudge">{{ $t('Community.report_bug') }}</a>
                <button type="button" class="ah-community-nudge__close" :aria-label="$t('Community.dismiss')" @click="dismissNudge">
                    <ShellIcon name="x" :size="14" />
                </button>
            </div>
        </div>
    </transition>
</template>

<script setup>
import ShellIcon from "./ShellIcon.vue";
import { COMMUNITY_LINKS, useCommunityNudge } from "@/composable/useCommunity";

const { nudgeVisible, dismissNudge } = useCommunityNudge();
</script>

<style scoped>
.ah-community-nudge { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: var(--surface-hover); border-bottom: 1px solid var(--border); font: var(--text-sm); color: var(--ink-2); flex-wrap: wrap; }
.ah-community-nudge__actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.ah-community-nudge__link { color: var(--brand); text-decoration: none; white-space: nowrap; font-weight: 500; }
.ah-community-nudge__link:hover { text-decoration: underline; }
.ah-community-nudge__close { all: unset; cursor: pointer; display: flex; color: var(--ink-2); opacity: .55; padding: 2px; border-radius: 4px; }
.ah-community-nudge__close:hover { color: var(--ink); opacity: 1; background: var(--surface-active); }
</style>
