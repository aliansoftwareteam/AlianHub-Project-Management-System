<template>
    <form class="epic-form" @submit.prevent="save" @keydown.esc.stop="$emit('cancel')">
        <div class="epic-form__row">
            <label class="epic-form__field epic-form__field--grow">
                <span class="epic-form__label">{{ $t('Epics.name') }}</span>
                <input ref="nameInput" v-model="form.name" type="text" class="ah-input" maxlength="120" />
            </label>
            <label class="epic-form__field">
                <span class="epic-form__label">{{ $t('Epics.color') }}</span>
                <input v-model="form.color" type="color" class="epic-form__color" />
            </label>
        </div>
        <div class="epic-form__row">
            <label class="epic-form__field">
                <span class="epic-form__label">{{ $t('Epics.priority') }}</span>
                <select v-model="form.priority" class="ah-input">
                    <option value="low">{{ $t('Projects.priority_low') }}</option>
                    <option value="medium">{{ $t('Projects.priority_medium') }}</option>
                    <option value="high">{{ $t('Projects.priority_high') }}</option>
                </select>
            </label>
            <label class="epic-form__field epic-form__field--grow">
                <span class="epic-form__label">{{ $t('Epics.owner') }}</span>
                <select v-model="form.ownerUserId" class="ah-input">
                    <option value="">{{ $t('Epics.unassigned') }}</option>
                    <option v-for="person in owners" :key="'owner-' + person.id" :value="person.id">{{ person.name }}</option>
                </select>
            </label>
            <label class="epic-form__field">
                <span class="epic-form__label">{{ $t('Epics.start_date') }}</span>
                <input v-model="form.startDate" type="date" class="ah-input" :max="form.dueDate || undefined" />
            </label>
            <label class="epic-form__field">
                <span class="epic-form__label">{{ $t('Epics.due_date') }}</span>
                <input v-model="form.dueDate" type="date" class="ah-input" :min="form.startDate || undefined" />
            </label>
        </div>
        <div class="epic-form__actions">
            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="$emit('cancel')">{{ $t('Epics.cancel') }}</button>
            <button type="submit" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy">{{ $t('Epics.save') }}</button>
        </div>
    </form>
</template>

<script setup>
import { computed, defineEmits, defineProps, onMounted, reactive, ref } from "vue";
import { useStore } from "vuex";
import { useToast } from "vue-toast-notification";
import { useI18n } from "vue-i18n";
import { useGetterFunctions } from "@/composable";

const props = defineProps({
    epic: { type: Object, required: true },
    projectData: { type: Object, required: true },
    busy: { type: Boolean, default: false },
});
const emit = defineEmits(["save", "cancel"]);

const { getters } = useStore();
const { getUser } = useGetterFunctions();
const $toast = useToast();
const { t } = useI18n();

const asDateInput = (value) => {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

const initial = {
    name: props.epic.name || "",
    color: props.epic.color || "",
    priority: props.epic.priority || "medium",
    ownerUserId: props.epic.ownerUserId || "",
    startDate: asDateInput(props.epic.startDate),
    dueDate: asDateInput(props.epic.dueDate),
};
const form = reactive({ ...initial });
const nameInput = ref(null);

/* The server takes an owner who can open the project: a private project's people, otherwise anyone active in the company. */
const owners = computed(() => {
    const project = props.projectData || {};
    const ids = project.isPrivateSpace
        ? (project.AssigneeUserId || [])
        : (getters["settings/companyUsers"] || []).filter((user) => user.isDelete === false).map((user) => user.userId);
    const people = new Set(ids.filter((id) => id && !String(id).startsWith("tId_")));
    if (initial.ownerUserId) people.add(initial.ownerUserId);
    return [...people].map((id) => ({ id, name: getUser(id)?.Employee_Name || id })).sort((a, b) => a.name.localeCompare(b.name));
});

function save() {
    const name = form.name.trim();
    if (!name) {
        $toast.error(t("Epics.name_required"), { position: "top-right" });
        return;
    }
    const changes = {};
    if (name !== initial.name) changes.name = name;
    ["color", "priority", "ownerUserId"].forEach((key) => {
        if (form[key] !== initial[key]) changes[key] = form[key] || null;
    });
    if (form.startDate !== initial.startDate || form.dueDate !== initial.dueDate) {
        changes.startDate = form.startDate || null;
        changes.dueDate = form.dueDate || null;
    }
    emit("save", changes);
}

onMounted(() => nameInput.value?.focus());
</script>

<style scoped>
.epic-form { display: flex; flex-direction: column; gap: var(--sp-3, 8px); padding: var(--sp-3, 8px) 0; }
.epic-form__row { display: flex; flex-wrap: wrap; gap: var(--sp-3, 8px); }
.epic-form__field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.epic-form__field--grow { flex: 1 1 180px; }
.epic-form__field .ah-input { width: auto; }
.epic-form__field--grow .ah-input { width: 100%; }
.epic-form__label { font: var(--text-label); color: var(--ink-2); text-transform: uppercase; }
/* A global input[type="color"] rule shrinks every colour input to a 12px dot with !important. */
.epic-form__color {
    width: 40px !important;
    height: var(--control-h, 30px) !important;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface);
    cursor: pointer;
}
.epic-form__actions { display: flex; justify-content: flex-end; gap: var(--sp-3, 8px); }
</style>
