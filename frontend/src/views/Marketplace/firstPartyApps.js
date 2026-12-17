import { defineAsyncComponent } from 'vue';

const FIRST_PARTY_APPS = Object.freeze({
    'alianhub-pdf-tools': () => import('./PdfTools/PdfToolsApp.vue'),
    'alianhub-image-tools': () => import('./ToolApps/ImageTools/ImageToolsApp.vue'),
    'alianhub-developer-tools': () => import('./ToolApps/DeveloperTools/DeveloperToolsApp.vue'),
    'alianhub-text-tools': () => import('./ToolApps/TextTools/TextToolsApp.vue'),
    'alianhub-data-tools': () => import('./ToolApps/DataTools/DataToolsApp.vue'),
});

const components = new Map();

export const isFirstPartyApp = (pluginId) => Object.prototype.hasOwnProperty.call(FIRST_PARTY_APPS, pluginId);

export function firstPartyAppOf(pluginId) {
    if (!isFirstPartyApp(pluginId)) return null;
    if (!components.has(pluginId)) components.set(pluginId, defineAsyncComponent(FIRST_PARTY_APPS[pluginId]));
    return components.get(pluginId);
}

export const FIRST_PARTY_APP_IDS = Object.freeze(Object.keys(FIRST_PARTY_APPS));
