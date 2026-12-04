<template>
    <section class="ah-card" data-test="install-app-settings">
        <div class="ah-card__head">
            <h2 class="ah-h3">{{ $t('Settings.install_title') }}</h2>
            <span class="ah-small">{{ $t('Settings.install_hint') }}</span>
        </div>
        <div class="ah-card__body">
            <button v-if="state === 'available'" type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="install-app-button" @click="promptInstall">
                <ShellIcon name="download" :size="14" />{{ $t('Settings.install_button') }}
            </button>
            <span v-else class="ah-small" :data-state="state" data-test="install-app-state">{{ $t(STATE_MESSAGES[state]) }}</span>
        </div>
    </section>
</template>

<script setup>
import { computed } from 'vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import { installAvailable, installedNow, installState, promptInstall } from '@/serviceWorker/installPrompt';

defineOptions({ name: 'InstallAppSection' });

const STATE_MESSAGES = {
    standalone: 'Settings.install_standalone',
    installed: 'Settings.install_installed',
    insecure: 'Settings.install_insecure',
    ios: 'Settings.install_ios',
    firefoxAndroid: 'Settings.install_firefox_android',
    firefox: 'Settings.install_firefox',
    chromium: 'Settings.install_chromium',
    safari: 'Settings.install_safari',
    unsupported: 'Settings.install_unsupported'
};

const state = computed(() => installState(window, { available: installAvailable.value, installed: installedNow.value }));
</script>
