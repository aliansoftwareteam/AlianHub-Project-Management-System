<template>
    <form class="psf" novalidate data-test="plugin-settings-form" @submit.prevent="submit">
        <div v-for="field in fields" :key="field.key" class="ah-field psf__field" :data-field="field.key">
            <div v-if="field.type === 'boolean'" class="psf__switch-row">
                <span :id="labelId(field)" class="ah-field__label">{{ text(field.label) }}</span>
                <AhSwitch :model-value="draft[field.key] === true" :label="text(field.label)" @update:model-value="set(field, $event)" />
            </div>
            <template v-else>
                <label :id="labelId(field)" :for="inputId(field)" class="ah-field__label">
                    {{ text(field.label) }}<span v-if="field.required" class="psf__required" aria-hidden="true">*</span>
                </label>

                <input
                    v-if="field.type === 'text'"
                    :id="inputId(field)"
                    class="ah-input"
                    :class="{ 'ah-input--error': shown(field) }"
                    type="text"
                    :maxlength="MAX_TEXT"
                    :value="draft[field.key] ?? ''"
                    :aria-invalid="Boolean(shown(field))"
                    :aria-describedby="describedBy(field)"
                    @input="set(field, $event.target.value)"
                    @blur="touch(field)"
                />

                <input
                    v-else-if="field.type === 'number'"
                    :id="inputId(field)"
                    class="ah-input psf__number"
                    :class="{ 'ah-input--error': shown(field) }"
                    type="number"
                    :min="field.min"
                    :max="field.max"
                    :value="draft[field.key] ?? ''"
                    :aria-invalid="Boolean(shown(field))"
                    :aria-describedby="describedBy(field)"
                    @input="set(field, numberOf($event.target.value))"
                    @blur="touch(field)"
                />

                <select
                    v-else-if="field.type === 'select'"
                    :id="inputId(field)"
                    class="ah-input"
                    :class="{ 'ah-input--error': shown(field) }"
                    :aria-invalid="Boolean(shown(field))"
                    :aria-describedby="describedBy(field)"
                    @change="set(field, optionAt(field, $event.target.selectedIndex - 1))"
                    @blur="touch(field)"
                >
                    <option value="" :selected="draft[field.key] === undefined || draft[field.key] === null">—</option>
                    <option v-for="option in field.options" :key="optionValue(option)" :selected="optionValue(option) === draft[field.key]">{{ optionLabel(option) }}</option>
                </select>

                <div v-else-if="field.type === 'multiselect'" class="psf__choices" role="group" :aria-labelledby="labelId(field)" :aria-describedby="describedBy(field)">
                    <label v-for="option in field.options" :key="optionValue(option)" class="psf__choice">
                        <input type="checkbox" class="ah-check" :checked="(draft[field.key] || []).includes(optionValue(option))" @change="toggleChoice(field, optionValue(option), $event.target.checked)" />
                        <span>{{ optionLabel(option) }}</span>
                    </label>
                </div>

                <div v-else-if="field.type === 'color'" class="psf__color">
                    <input type="color" class="psf__swatch" :value="draft[field.key] || '#000000'" :aria-labelledby="labelId(field)" @input="set(field, $event.target.value)" />
                    <input
                        :id="inputId(field)"
                        class="ah-input psf__hex"
                        :class="{ 'ah-input--error': shown(field) }"
                        type="text"
                        maxlength="7"
                        :value="draft[field.key] ?? ''"
                        :aria-invalid="Boolean(shown(field))"
                        :aria-describedby="describedBy(field)"
                        @input="set(field, $event.target.value.trim())"
                        @blur="touch(field)"
                    />
                </div>
            </template>

            <span v-if="field.help" :id="helpId(field)" class="ah-field__hint">{{ text(field.help) }}</span>
            <span v-if="shown(field)" :id="errorId(field)" class="ah-field__error" role="alert">{{ errorText(field) }}</span>
        </div>

        <div class="psf__actions">
            <button type="submit" class="ah-btn ah-btn--primary" :disabled="busy" data-test="plugin-settings-save">{{ busy ? '…' : $t('Marketplace.save_settings') }}</button>
        </div>
    </form>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { checkConfig, optionValue, settingsFieldsOf, MAX_TEXT } from '@pluginSettings';
import AhSwitch from '@/components/molecules/Setting/AhSwitch.vue';

const props = defineProps({
    plugin: { type: Object, required: true },
    busy: { type: Boolean, default: false },
});
const emit = defineEmits(['save']);

const { t, te } = useI18n();
const fields = computed(() => settingsFieldsOf(props.plugin));
const draft = ref({});
const touched = ref({});
const submitted = ref(false);

const defaultsOf = () => Object.fromEntries(fields.value.filter((field) => field.default !== undefined).map((field) => [field.key, field.default]));

function reset() {
    draft.value = { ...defaultsOf(), ...(props.plugin.config || {}) };
    touched.value = {};
    submitted.value = false;
}
watch(() => [props.plugin.pluginId, props.plugin.config, props.plugin.settingsPanel], reset, { immediate: true, deep: true });

const errors = computed(() => checkConfig(fields.value, draft.value));

/* Field labels, help and option labels may be i18n keys (bundled plugins) or plain text (anyone else's). */
const text = (value) => (typeof value === 'string' && te(value) ? t(value) : value);
const optionLabel = (option) => text(option && typeof option === 'object' ? (option.label ?? option.value) : option);
const optionAt = (field, index) => (index < 0 ? null : optionValue(field.options[index]));
const numberOf = (value) => (value === '' ? null : Number(value));

const uid = computed(() => props.plugin.pluginId);
const inputId = (field) => `psf-${uid.value}-${field.key}`;
const labelId = (field) => `${inputId(field)}-label`;
const helpId = (field) => `${inputId(field)}-help`;
const errorId = (field) => `${inputId(field)}-error`;
const describedBy = (field) => [field.help && helpId(field), shown(field) && errorId(field)].filter(Boolean).join(' ') || null;

const shown = (field) => (submitted.value || touched.value[field.key]) && errors.value[field.key];

function errorText(field) {
    const code = errors.value[field.key];
    return t(`Marketplace.setting_error_${code}`, { min: field.min, max: field.max });
}

function set(field, value) {
    draft.value = { ...draft.value, [field.key]: value };
}

function touch(field) {
    touched.value = { ...touched.value, [field.key]: true };
}

function toggleChoice(field, value, checked) {
    const current = draft.value[field.key] || [];
    set(field, checked ? [...current, value] : current.filter((item) => item !== value));
    touch(field);
}

function submit(event) {
    submitted.value = true;
    const invalid = fields.value.find((field) => errors.value[field.key]);
    if (invalid) {
        event.target.querySelector(`[data-field="${invalid.key}"] input, [data-field="${invalid.key}"] select, [data-field="${invalid.key}"] button`)?.focus();
        return;
    }
    emit('save', { ...draft.value });
}
</script>

<style scoped>
.psf { display: flex; flex-direction: column; gap: 16px; }
.psf__required { margin-left: 2px; color: var(--danger-ink); }
.psf__switch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.psf__number { max-width: 180px; }
.psf__choices { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.psf__choice { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ink); cursor: pointer; }
.psf__color { display: flex; align-items: center; gap: 8px; }
/* index.css pins every colour input to 12px with !important. */
.psf__swatch { flex: none; width: 38px !important; height: 38px !important; padding: 3px !important; border: 1.5px solid var(--border); border-radius: var(--r-input); background: var(--surface); cursor: pointer; appearance: none; }
.psf__swatch::-webkit-color-swatch-wrapper { padding: 0; }
.psf__swatch::-webkit-color-swatch { border: 0; border-radius: 5px; }
.psf__swatch::-moz-color-swatch { border: 0; border-radius: 5px; }
.psf__hex { max-width: 120px; font-family: var(--font-mono); }
.psf__actions { display: flex; justify-content: flex-start; }
</style>
