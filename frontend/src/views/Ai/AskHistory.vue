<template>
    <aside id="ask-history" ref="side" class="ask-side" :class="{ 'is-resizing': resizing }" :style="{ '--ask-side-w': `${width}px` }" :aria-label="$t('Ask.history_title')">
        <div
            class="ask-side__resize"
            role="separator"
            aria-orientation="vertical"
            tabindex="0"
            :aria-label="$t('Ask.threads_resize')"
            :aria-valuenow="width"
            :aria-valuemin="MIN_WIDTH"
            :aria-valuemax="maxWidth()"
            data-test="ask-sidebar-resize"
            @pointerdown="startResize"
            @pointermove="resize"
            @pointerup="endResize"
            @pointercancel="endResize"
            @dblclick="fitWidth"
            @keydown.enter.prevent="fitWidth"
            @keydown.left.prevent="nudge(-STEP)"
            @keydown.right.prevent="nudge(STEP)"
        ></div>
        <div class="ask-side__list ah-scroll" @scroll="closeMenu" @keydown.down="stepRow(1, $event)" @keydown.up="stepRow(-1, $event)" @keydown="deleteByKey">
            <template v-for="section in sections" :key="section.key">
                <div class="ask-side__head-row">
                    <button
                        type="button"
                        class="ask-side__head"
                        :aria-expanded="folds[section.key] ? 'true' : 'false'"
                        :aria-controls="`ask-${section.key}-list`"
                        :data-test="`ask-${section.key}-toggle`"
                        @click="toggleFold(section.key)"
                    >
                        <span>{{ section.key === 'pinned' ? $t('Ask.threads_pinned') : $t('Ask.history_title') }}</span>
                        <span v-if="section.key === 'all'" class="ask-side__count">{{ section.items.length }}</span>
                        <ShellIcon name="chevron" :size="13" class="ask-side__chevron" :class="{ 'is-open': folds[section.key] }" />
                    </button>
                    <button
                        v-if="section.key === 'all'"
                        type="button"
                        class="ah-btn ah-btn--ghost ah-btn--sm ask-side__add"
                        :aria-label="$t('Ask.new_thread')"
                        :title="$t('Ask.new_thread')"
                        data-test="ask-history-add"
                        @click="$emit('new')"
                    >
                        <ShellIcon name="plus" :size="14" />
                    </button>
                </div>
                <template v-if="folds[section.key]">
                    <p v-if="section.key === 'all' && loading && !threads.length" class="ah-small ask-side__empty">{{ $t('Parity.loading') }}</p>
                    <p v-else-if="section.key === 'all' && !section.items.length" class="ah-small ask-side__empty">{{ $t(threads.length ? 'Ask.threads_all_pinned' : 'Ask.history_empty') }}</p>
                    <ul v-else :id="`ask-${section.key}-list`" class="ask-side__rows" :data-test="`ask-${section.key}-list`">
                        <li
                            v-for="item in section.items"
                            :key="item.id"
                            class="ask-side__row"
                            :class="{ 'is-active': item.id === threadId, 'is-menu': item.id === menuFor }"
                            :data-thread-id="item.id"
                            data-test="ask-history-row"
                        >
                            <input
                                v-if="item.id === editing"
                                ref="renameBox"
                                v-model="draft"
                                class="ah-input ask-side__rename"
                                maxlength="120"
                                :aria-label="$t('Ask.thread_rename_label')"
                                data-test="ask-history-rename-box"
                                @keydown.enter.prevent="saveRename"
                                @keydown.esc.prevent.stop="cancelRename"
                                @blur="saveRename"
                            />
                            <template v-else>
                                <button
                                    type="button"
                                    class="ask-side__open"
                                    :title="nameOf(item)"
                                    :aria-current="item.id === threadId ? 'true' : undefined"
                                    data-test="ask-history-open"
                                    @click="$emit('open', item.id)"
                                >
                                    <span class="ask-side__title">{{ nameOf(item) }}</span>
                                </button>
                                <button
                                    v-if="item.pinnedAt"
                                    type="button"
                                    class="ah-btn ah-btn--ghost ah-btn--sm ask-side__unpin"
                                    :aria-label="$t('Ask.thread_unpin_named', { title: nameOf(item) })"
                                    :title="$t('Ask.thread_unpin')"
                                    data-test="ask-history-unpin"
                                    @click.stop="pin(item)"
                                >
                                    <ShellIcon name="pin" :size="13" />
                                </button>
                                <button
                                    type="button"
                                    class="ah-btn ah-btn--ghost ah-btn--sm ask-side__more"
                                    aria-haspopup="menu"
                                    :aria-expanded="item.id === menuFor ? 'true' : 'false'"
                                    :aria-label="$t('Ask.thread_actions', { title: nameOf(item) })"
                                    data-test="ask-history-more"
                                    @click.stop="toggleMenu(item, $event)"
                                >
                                    <ShellIcon name="more" :size="14" />
                                </button>
                            </template>
                        </li>
                    </ul>
                </template>
            </template>
        </div>
        <Teleport to="body">
            <div
                v-if="menuItem"
                ref="menuView"
                class="ah-pop ask-side__menu"
                role="menu"
                :style="menuAt"
                data-test="ask-history-menu"
                @keydown.esc.prevent.stop="closeMenu(true)"
                @keydown.down.prevent="stepMenu(1)"
                @keydown.up.prevent="stepMenu(-1)"
            >
                <button type="button" class="ah-pop__item" role="menuitem" data-test="ask-history-pin" @click="pin(menuItem)">
                    <ShellIcon name="pin" :size="14" />{{ menuItem.pinnedAt ? $t('Ask.thread_unpin') : $t('Ask.thread_pin') }}
                </button>
                <button
                    type="button"
                    class="ah-pop__item"
                    role="menuitem"
                    :aria-keyshortcuts="ariaKeyShortcuts('ask-rename')"
                    data-test="ask-history-rename"
                    @click="startRename(menuItem)"
                >
                    <ShellIcon name="edit" :size="14" />{{ $t('Ask.thread_rename') }}<KeyHint shortcut="ask-rename" />
                </button>
                <div class="ah-pop__sep" role="separator"></div>
                <button
                    type="button"
                    class="ah-pop__item ask-side__danger"
                    role="menuitem"
                    :aria-keyshortcuts="ariaKeyShortcuts('ask-delete')"
                    data-test="ask-history-delete"
                    @click="remove(menuItem)"
                >
                    <ShellIcon name="trash" :size="14" />{{ $t('Ask.thread_delete_short') }}<KeyHint shortcut="ask-delete" />
                </button>
            </div>
        </Teleport>
        <p class="ah-small ask-side__note">{{ $t('Ask.history_note', { threads: THREAD_LIMIT, turns: TURN_LIMIT }) }}</p>
    </aside>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import KeyHint from "@/components/atom/KeyHint/KeyHint.vue";
import { ariaKeyShortcuts, isEditableTarget, isMacPlatform, shortcutKey } from "@/composable/shortcuts";

defineOptions({ name: "AskHistory" });

const props = defineProps({
    threads: { type: Array, default: () => [] },
    threadId: { type: String, default: "" },
    loading: { type: Boolean, default: false }
});
const emit = defineEmits(["open", "delete", "new", "pin", "rename"]);
const { t } = useI18n();

const nameOf = (item) => item.title || t("Ask.history_untitled");

const FOLD_KEYS = Object.freeze({ pinned: "ask.pinnedOpen", all: "ask.threadsListOpen" });
const foldChoice = (key) => {
    try {
        return localStorage.getItem(FOLD_KEYS[key]) !== "false";
    } catch {
        return true;
    }
};
const folds = reactive({ pinned: foldChoice("pinned"), all: foldChoice("all") });
const toggleFold = (key) => {
    folds[key] = !folds[key];
    try {
        localStorage.setItem(FOLD_KEYS[key], String(folds[key]));
    } catch {
        /* storage refused: the next visit shows it open */
    }
};

// The Pinned section shows only while something is pinned; the server already sends pinned threads first.
const sections = computed(() => {
    const pinned = props.threads.filter((item) => item.pinnedAt);
    const rest = props.threads.filter((item) => !item.pinnedAt);
    return [...(pinned.length ? [{ key: "pinned", items: pinned }] : []), { key: "all", items: rest }];
});

const MENU_WIDTH = 200;
const MENU_HEIGHT = 140;
const menuFor = ref(null);
const menuAt = ref({});
const menuView = ref(null);
let menuButton = null;
const menuItem = computed(() => props.threads.find((item) => item.id === menuFor.value) || null);

const menuItems = () => (menuView.value ? [...menuView.value.querySelectorAll('[role="menuitem"]')] : []);

const closeOutside = (event) => {
    if (menuView.value?.contains(event.target) || menuButton?.contains(event.target)) return;
    closeMenu();
};

function closeMenu(refocus = false) {
    if (!menuFor.value) return;
    menuFor.value = null;
    document.removeEventListener("pointerdown", closeOutside);
    window.removeEventListener("resize", closeMenu);
    if (refocus === true && menuButton) menuButton.focus();
}

// Fixed to the window, so the list's own scroll never clips it; it opens upward when the row is near the bottom.
const toggleMenu = (item, event) => {
    if (menuFor.value === item.id) return closeMenu();
    closeMenu();
    menuButton = event.currentTarget;
    const box = menuButton.getBoundingClientRect();
    const left = Math.max(8, Math.min(box.left, window.innerWidth - MENU_WIDTH - 8));
    menuAt.value = box.bottom + MENU_HEIGHT > window.innerHeight
        ? { left: `${left}px`, bottom: `${window.innerHeight - box.top + 4}px` }
        : { left: `${left}px`, top: `${box.bottom + 4}px` };
    menuFor.value = item.id;
    document.addEventListener("pointerdown", closeOutside);
    window.addEventListener("resize", closeMenu);
    return nextTick(() => menuItems()[0]?.focus());
};

const stepMenu = (by) => {
    const items = menuItems();
    const at = items.indexOf(document.activeElement);
    items[(at + by + items.length) % items.length]?.focus();
};

// The menu's own button takes the focus back, so the delete dialog's Cancel returns to a row that still exists.
const pin = (item) => {
    closeMenu(true);
    emit("pin", item, !item.pinnedAt);
};

const remove = (item) => {
    closeMenu(true);
    emit("delete", item);
};

const editing = ref(null);
const draft = ref("");
const renameBox = ref(null);

const rowButtons = () => (side.value ? [...side.value.querySelectorAll(".ask-side__open")] : []);
const rowOf = (id) => rowButtons().find((button) => button.closest("[data-thread-id]")?.dataset.threadId === id);

const showRow = (button) => {
    if (!button) return;
    button.focus();
    button.scrollIntoView?.({ block: "nearest" });
};

const unfoldFor = (item) => {
    if (item) folds[item.pinnedAt ? "pinned" : "all"] = true;
};

const focusActive = async () => {
    unfoldFor(props.threads.find((thread) => thread.id === props.threadId));
    await nextTick();
    showRow(rowOf(props.threadId) || rowButtons()[0]);
};

const focusLost = () => !document.activeElement || document.activeElement === document.body;

/* Enter or Esc in the rename box takes the box away with the focus, which goes back to its row;
 * a click elsewhere keeps the focus where it landed. */
const endRename = (id) => {
    editing.value = null;
    nextTick(() => {
        if (focusLost()) showRow(rowOf(id));
    });
};

// Up and down walk the thread rows in the order shown, Pinned first; Enter on a row opens it, as a button does.
/* Ctrl+D (⌘D) is the browser's bookmark key, so it is taken only while a thread row has the focus;
 * anywhere else it still bookmarks the page. */
const deleteByKey = (event) => {
    const mod = isMacPlatform() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!mod || event.shiftKey || event.altKey || event.repeat || event.isComposing) return;
    if (String(event.key || "").toLowerCase() !== shortcutKey("ask-delete") || isEditableTarget(event.target)) return;
    const id = event.target.closest?.("[data-thread-id]")?.dataset.threadId;
    const item = props.threads.find((thread) => thread.id === id);
    if (!item) return;
    event.preventDefault();
    remove(item);
};

const stepRow = (by, event) => {
    if (isEditableTarget(event.target)) return;
    const rows = rowButtons();
    if (!rows.length) return;
    event.preventDefault();
    const own = event.target.closest?.("[data-thread-id]")?.querySelector(".ask-side__open");
    const at = rows.indexOf(own);
    if (at >= 0) {
        showRow(rows[Math.min(rows.length - 1, Math.max(0, at + by))]);
        return;
    }
    const after = rows.filter((row) => event.target.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING);
    const before = rows.filter((row) => !after.includes(row));
    showRow(by > 0 ? after[0] || rows[rows.length - 1] : before[before.length - 1] || rows[0]);
};

const startRename = (item) => {
    closeMenu();
    unfoldFor(item);
    editing.value = item.id;
    draft.value = item.title || "";
    nextTick(() => {
        const box = Array.isArray(renameBox.value) ? renameBox.value[0] : renameBox.value;
        box?.focus();
        box?.select();
    });
};

const cancelRename = () => endRename(editing.value);

const saveRename = () => {
    const id = editing.value;
    if (!id) return;
    const item = props.threads.find((thread) => thread.id === id);
    const title = draft.value.replace(/\s+/g, " ").trim();
    endRename(id);
    if (item && title && title !== item.title) emit("rename", item, title);
};

// The row to land on once a thread is gone: the one below it, or above it when it was last.
const neighbourOf = (id) => {
    const ids = rowButtons().map((button) => button.closest("[data-thread-id]")?.dataset.threadId);
    const at = ids.indexOf(id);
    return at < 0 ? "" : ids[at + 1] || ids[at - 1] || "";
};

const focusRow = (id) => {
    if (focusLost()) showRow(rowOf(id));
};

defineExpose({ focusActive, startRename, neighbourOf, focusRow });

onBeforeUnmount(() => closeMenu());

const WIDTH_KEY = "ask.threadsWidth";
const MIN_WIDTH = 180;
const MAX_WIDTH = 480;
const STEP = 16;
// On a phone the drawer takes at most 85% of the screen, as its style says.
const maxWidth = () => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.85)));
const clamp = (value) => Math.min(maxWidth(), Math.max(MIN_WIDTH, Math.round(Number(value) || 0)));
const savedWidth = () => {
    try {
        return Number(localStorage.getItem(WIDTH_KEY)) || 260;
    } catch {
        return 260;
    }
};
const keepWidth = (value) => {
    try {
        localStorage.setItem(WIDTH_KEY, String(value));
    } catch {
        /* storage refused: the next visit starts at the default width */
    }
};

const width = ref(clamp(savedWidth()));
const resizing = ref(false);
let dragFrom = null;

const startResize = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragFrom = { x: event.clientX, width: width.value };
    resizing.value = true;
};

const resize = (event) => {
    if (dragFrom) width.value = clamp(dragFrom.width + event.clientX - dragFrom.x);
};

const endResize = () => {
    if (!dragFrom) return;
    dragFrom = null;
    resizing.value = false;
    keepWidth(width.value);
};

const nudge = (by) => {
    width.value = clamp(width.value + by);
    keepWidth(width.value);
};

const side = ref(null);

// A title's scrollWidth is its full text even while cut with an ellipsis; what a row spends besides its title
// (padding, buttons, scrollbar) is the sidebar's width less the title's shown width.
// A second double-click, once the sidebar already fits the longest title, folds it back to its narrowest.
const fitWidth = () => {
    const titles = side.value ? [...side.value.querySelectorAll(".ask-side__title")] : [];
    if (!titles.length) return;
    const needed = clamp(Math.ceil(Math.max(...titles.map((title) => title.scrollWidth + width.value - title.clientWidth))));
    width.value = width.value >= needed ? MIN_WIDTH : needed;
    keepWidth(width.value);
};

/* The server's Ask thread limits (Modules/AI/askThreads LIMITS), stated beside the history. */
const THREAD_LIMIT = 50;
const TURN_LIMIT = 30;
</script>

<style>
.ask-side { position: relative; flex: none; width: var(--ask-side-w, 260px); min-height: 0; display: flex; flex-direction: column; gap: var(--sp-2); padding: var(--sp-3); border-right: 1px solid var(--hairline); background: var(--surface); box-sizing: border-box; }
.ask-side__head-row { display: flex; align-items: center; gap: 2px; margin: var(--sp-3) 0 var(--sp-1); }
.ask-side__head-row:first-child { margin-top: 0; }
.ask-side__head { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--sp-2); height: 32px; padding: 0 var(--sp-2); border: 0; border-radius: var(--r-input); background: transparent; color: var(--ink); font: 600 14px/1.2 var(--font-ui); text-align: left; cursor: pointer; }
.ask-side__head:hover { background: var(--surface-hover); }
.ask-side__count { color: var(--ink-3, var(--ink-2)); font-size: 12px; font-weight: 500; }
.ask-side__chevron { flex: none; margin-left: auto; color: var(--ink-2); transition: transform .15s ease; }
.ask-side__chevron.is-open { transform: rotate(90deg); }
.ask-side__add { flex: none; height: 32px; padding: 0 var(--sp-2); }
.ask-side__list { flex: 1; min-height: 0; overflow-y: auto; }
.ask-side__empty { padding: var(--sp-2); }
.ask-side__rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.ask-side__row { position: relative; display: flex; align-items: center; border-radius: var(--r-input); }
.ask-side__row:hover { background: var(--surface-hover); }
.ask-side__row.is-active { background: var(--brand-tint); }
.ask-side__open { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--sp-2); padding: var(--sp-2); border: 0; border-radius: var(--r-input); background: transparent; color: var(--ink); font: 400 13px/1.3 var(--font-ui); text-align: left; cursor: pointer; }
.ask-side__title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ask-side__row.is-active .ask-side__title { font-weight: 600; }
.ask-side__more, .ask-side__unpin { flex: none; visibility: hidden; padding: 0 var(--sp-2); }
.ask-side__row:hover :is(.ask-side__more, .ask-side__unpin),
.ask-side__row:focus-within :is(.ask-side__more, .ask-side__unpin),
.ask-side__row.is-menu :is(.ask-side__more, .ask-side__unpin) { visibility: visible; }
.ask-side__row.is-menu { background: var(--surface-hover); }
.ah-input.ask-side__rename { flex: 1; min-width: 0; height: 32px; }
.ask-side__menu { position: fixed; z-index: 1000; width: 200px; box-sizing: border-box; }
.ask-side__danger, .ask-side__danger > svg { color: var(--danger-ink); }
.ask-side__note { padding: 0 var(--sp-2); }
.ask-side__resize { position: absolute; top: 0; right: -3px; bottom: 0; z-index: 2; width: 6px; cursor: col-resize; touch-action: none; }
.ask-side__resize:hover, .ask-side__resize:focus-visible, .ask-side.is-resizing .ask-side__resize { background: var(--brand); outline: none; }
.ask-side.is-resizing { user-select: none; }
@media (hover: none) {
    .ask-side__more, .ask-side__unpin { visibility: visible; }
}
@media (pointer: coarse) {
    .ask-side__resize { right: -12px; width: 24px; }
    .ask-side__resize::after { content: ""; position: absolute; top: 50%; left: 50%; width: 4px; height: 40px; transform: translate(-50%, -50%); border-radius: 2px; background: var(--border); }
    .ask-side__resize:hover, .ask-side.is-resizing .ask-side__resize { background: transparent; }
    .ask-side.is-resizing .ask-side__resize::after { background: var(--brand); }
}
</style>
