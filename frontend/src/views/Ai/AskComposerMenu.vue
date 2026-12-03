<template>
    <div ref="root" class="ask-menu" :class="{ 'ask-menu--skills': kind === 'skill' }" data-test="ask-menu" @mousedown.prevent @scroll="refreshTip">
        <span v-if="kind !== 'skill'" class="ah-label ask-menu__head">{{ $t('Ask.menu_context') }}</span>
        <ul v-if="kind === 'skill'" :id="id" class="ask-menu__list" role="listbox" :aria-label="$t('Ask.menu_skills')">
            <li
                v-for="(item, index) in items"
                :id="`${id}-${index}`"
                :key="`${item.kind}-${item.id}`"
                class="ask-menu__item"
                :class="{ 'is-active': index === active }"
                role="option"
                :aria-selected="index === active ? 'true' : 'false'"
                :data-kind="item.kind"
                data-test="ask-menu-item"
                @mousedown.prevent
                @mousemove="$emit('hover', index)"
                @click="$emit('pick', item)"
            >
                <span class="ask-menu__title">{{ item.title }}</span>
            </li>
        </ul>
        <div v-else :id="id" class="ask-menu__list" role="listbox" :aria-label="$t('Ask.menu_context')">
            <ul v-for="group in groups" :key="group.kind" class="ask-menu__group" role="group" :aria-labelledby="`${id}-${group.kind}`" data-test="ask-menu-group">
                <li :id="`${id}-${group.kind}`" class="ask-menu__group-head" role="presentation">{{ $t(KINDS[group.kind].group) }}</li>
                <li
                    v-for="{ item, index } in group.items"
                    :id="`${id}-${index}`"
                    :key="`${item.kind}-${item.id}`"
                    class="ask-menu__item"
                    :class="{ 'is-active': index === active }"
                    role="option"
                    :aria-selected="index === active ? 'true' : 'false'"
                    :data-kind="item.kind"
                    data-test="ask-menu-item"
                    @mousedown.prevent
                    @mousemove="$emit('hover', index)"
                    @click="$emit('pick', item)"
                >
                    <ShellIcon :name="KINDS[item.kind].icon" :size="13" class="ask-menu__icon" />
                    <span class="ask-menu__title">{{ item.title }}</span>
                    <span v-if="item.sub" class="ask-menu__sub">{{ item.sub }}</span>
                    <span v-if="item.kind === 'connector' && !item.connected" class="ask-menu__connect" data-test="ask-menu-connect">{{ $t('Ask.connector_connect') }}</span>
                </li>
            </ul>
        </div>
        <p v-if="!items.length" class="ask-menu__empty">{{ emptyText }}</p>
        <p v-else-if="kind === 'mention'" class="ask-menu__keys">{{ $t('Ask.menu_keys') }}</p>
        <AskSkillTip :tip="tip" />
    </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import AskSkillTip from "./AskSkillTip.vue";
import { MENTION_KIND_LOOK } from "./askMentionLook";
import { useSkillTip } from "./useSkillTip";

defineOptions({ name: "AskComposerMenu" });

const props = defineProps({
    id: { type: String, required: true },
    kind: { type: String, required: true },
    items: { type: Array, default: () => [] },
    groups: { type: Array, default: () => [] },
    active: { type: Number, default: 0 },
    searching: { type: Boolean, default: false },
    loading: { type: Boolean, default: false }
});
defineEmits(["pick", "hover"]);

const KINDS = MENTION_KIND_LOOK;

const { t } = useI18n();

const root = ref(null);

/* The list scrolls on its own, so the row the arrow keys reach is brought into it; the page is left where it is. */
const showActive = () => {
    const list = root.value;
    const row = list && list.querySelector(".ask-menu__item.is-active");
    if (!row) return;
    if (props.active === 0) {
        list.scrollTop = 0;
        return;
    }
    const outer = list.getBoundingClientRect();
    const inner = row.getBoundingClientRect();
    if (inner.top < outer.top) list.scrollTop -= outer.top - inner.top;
    else if (inner.bottom > outer.bottom) list.scrollTop += inner.bottom - outer.bottom;
};
watch(() => props.active, showActive, { flush: "post" });

/* The selected skill's description sits beside its row, whether the arrow keys or the pointer chose it. */
const { tip, show: showTip, hide: hideTip } = useSkillTip();
const refreshTip = () => {
    if (props.kind !== "skill") {
        hideTip();
        return;
    }
    const list = root.value;
    const row = list && list.querySelector(".ask-menu__item.is-active");
    const item = props.items[props.active];
    showTip(row, list, item && item.sub);
};
watch(() => [props.active, props.items, props.kind], refreshTip, { flush: "post" });
onMounted(refreshTip);

const emptyText = computed(() => {
    if (props.kind === "skill") return props.loading ? t("AiLanding.skills_loading") : t("AiLanding.skills_none");
    return props.searching ? t("Ask.menu_searching") : t("Ask.menu_context_none");
});
</script>

<style>
.ask-menu { display: flex; flex-direction: column; gap: 4px; margin: 0 0 8px; padding: 8px; border: 1px solid var(--hairline); border-radius: var(--r-input); background: var(--surface); box-shadow: var(--shadow-pop); max-height: 320px; overflow-y: auto; }
.ask-menu__head { padding: 0 4px; }
.ask-menu__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.ask-menu__group { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.ask-menu__group + .ask-menu__group { margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--hairline); }
.ask-menu__group-head { padding: 2px 8px; color: var(--ink-2); font: var(--text-small); font-weight: 600; }
.ask-menu__item { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 8px; border-radius: var(--r-input); color: var(--ink); cursor: pointer; }
.ask-menu__item.is-active { background: var(--brand-tint); }
/* The skill list is a narrow column of names; the selected one is a soft rounded bar and its description floats beside it. */
.ask-composer .ask-menu.ask-menu--skills { right: auto; width: 320px; max-width: 100%; padding: 6px; }
.ask-menu--skills .ask-menu__item { padding: 9px 12px; }
.ask-menu--skills .ask-menu__item.is-active { background: var(--surface-hover); }
.ask-menu--skills .ask-menu__title { flex: 1; font-weight: 500; }
.ask-menu--skills button.ask-menu__item { width: 100%; border: 0; background: transparent; font: inherit; text-align: left; }
.ask-menu--skills .ask-menu__item:hover, .ask-menu--skills .ask-menu__item:focus-visible { background: var(--surface-hover); outline: none; }
.ask-menu__icon { flex: none; color: var(--ink-2); }
.ask-menu__title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.ask-menu__sub { flex: 1; min-width: 0; color: var(--ink-2); font: var(--text-small); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ask-menu__empty { margin: 0; padding: 4px; color: var(--ink-2); font: var(--text-small); }
.ask-menu__connect { margin-left: auto; color: var(--brand); font: var(--text-small); font-weight: 600; white-space: nowrap; }
.ask-menu__keys { margin: 0; padding: 4px 4px 0; color: var(--ink-2); font: var(--text-small); }
</style>
