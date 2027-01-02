<template>
    <section class="ah-card in-card" data-test="instance-section-branding">
        <h3 class="in-card__title">{{ $t('Instance.brand_title') }}</h3>
        <p class="ah-small in-brand__note">{{ $t('Instance.brand_note') }}</p>
        <div v-if="error" class="in-banner in-banner--danger" role="alert"><ShellIcon name="alert" :size="15" /><span>{{ error }}</span></div>

        <div v-for="slot in SLOTS" :key="slot.id" class="in-field" :data-test="`instance-brand-${slot.id}`">
            <div>
                <span :id="`in-brand-${slot.id}`" class="in-field__label">{{ $t(`Instance.brand_${slot.id}`) }}</span>
                <div class="in-field__help">{{ $t(`Instance.brand_${slot.id}_help`) }}</div>
            </div>
            <div class="in-field__control in-brand__control">
                <img class="in-brand__preview" :src="`${slot.src}&v=${versions[slot.id]}`" :alt="$t(`Instance.brand_${slot.id}`)" />
                <input :ref="(el) => { inputs[slot.id] = el; }" type="file" class="in-brand__file" accept="image/png,image/jpeg,image/webp" tabindex="-1" aria-hidden="true" @change="replace(slot.id, $event)" />
                <button :ref="(el) => { choosers[slot.id] = el; }" type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :aria-describedby="`in-brand-${slot.id}`" :disabled="Boolean(busy)" @click="inputs[slot.id].click()">{{ uploaded[slot.id] ? $t('Instance.brand_replace') : $t('Instance.brand_choose') }}</button>
                <button v-if="uploaded[slot.id]" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-describedby="`in-brand-${slot.id}`" :disabled="Boolean(busy)" @click="reset(slot.id)">{{ $t('Instance.brand_reset') }}</button>
                <span v-if="busy === slot.id" class="ah-spin"></span>
            </div>
        </div>
    </section>
</template>

<script setup>
import { nextTick, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import { useInstanceApi } from "./useInstanceApi";

defineOptions({ name: "InstanceBranding" });

const { t } = useI18n();
const $toast = useToast();
const { get, upload, del, message, env } = useInstanceApi();

const SLOTS = [
    { id: "logo", src: "/api/v1/getlogo?key=logo&type=emailTemplateLogo" },
    { id: "icon", src: "/api/v1/getlogo?key=favicon" },
];

const inputs = {};
const choosers = {};
const uploaded = reactive({ logo: false, icon: false });
const versions = reactive({ logo: "", icon: "" });
const busy = ref("");
const error = ref("");

function show(branding) {
    for (const { id } of SLOTS) {
        const at = branding[id]?.uploadedAt || "";
        uploaded[id] = Boolean(at);
        versions[id] = encodeURIComponent(at);
    }
}

async function change(slot, request, done) {
    busy.value = slot;
    error.value = "";
    try {
        show(await request());
        $toast.success(t(done));
    } catch (e) {
        error.value = message(e);
    } finally {
        busy.value = "";
    }
}

function replace(slot, event) {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) change(slot, () => upload(`${env.INSTANCE_BRANDING}/${slot}`, file), "Instance.brand_saved");
}

async function reset(slot) {
    await change(slot, () => del(`${env.INSTANCE_BRANDING}/${slot}`), "Instance.brand_was_reset");
    await nextTick();
    choosers[slot]?.focus();
}

onMounted(() => get(env.INSTANCE_BRANDING).then(show).catch((e) => { error.value = message(e); }));
</script>

<style scoped>
.in-brand__note { margin: 0 0 4px; max-width: 760px; color: var(--ink-2); }
.in-brand__control { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 8px; }
.in-brand__preview { height: 40px; max-width: 220px; object-fit: contain; border: 1px solid var(--hairline); border-radius: 6px; padding: 4px; background: var(--surface); }
.in-brand__file { display: none; }
</style>
