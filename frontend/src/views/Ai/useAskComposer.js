import { computed, nextTick, reactive, ref, unref, watch } from "vue";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import { connectorsOn } from "@/config/connectorsOn";
import { MAX_CONTEXT, connectorResults, connectorsOf, contextPayload, filterSkills, groupMentions, mentionAt, mentionItems, recentMentions, rememberMention, slashQuery, withNamedChips } from "./askComposer";

const SEARCH_DELAY_MS = 180;
export const MENU_ID = "ask-menu";

/* The `/` skill and `@` context menus of the Ask box. `question` is the box's model and `box` its element;
 * `skills` is the list the Skills popover shows; `companyId` and `projectId` shape the `@` suggestions.
 * `label` names a connector by its provider id; `onConnect` is called with an app the asker picked but has not connected;
 * `needSkills` is called when `/` opens the skill list, so a list that failed to load is asked for again. */
export function useAskComposer({ question, box, skills, companyId = "", projectId = "", label = (id) => id, onConnect = () => {}, needSkills = () => {} }) {
    const skill = ref(null);
    const chips = ref([]);
    const connectors = ref([]);
    const menu = reactive({ kind: "", items: [], groups: [], active: 0, mention: null, searching: false });
    let dismissed = [];
    let timer = null;
    let searchSeq = 0;

    const loadConnectors = async () => {
        try {
            if (!(await connectorsOn())) {
                connectors.value = [];
                return;
            }
            const res = await apiRequest("get", env.CONNECTORS);
            connectors.value = res?.data?.status ? connectorsOf(res.data.data, label) : [];
        } catch {
            connectors.value = [];
        }
    };

    const syncNamed = (text) => {
        const next = withNamedChips(chips.value, text, connectors.value, dismissed);
        const same = next.length === chips.value.length && next.every((chip, i) => chip === chips.value[i]);
        if (!same) chips.value = next;
    };

    // A picked skill stays only while its name is in the question, the way a name picked with @ does.
    const syncSkill = (text) => {
        const name = skill.value && String(skill.value.name || "").toLowerCase();
        if (name && !String(text || "").toLowerCase().includes(name)) skill.value = null;
    };

    const activeId = computed(() => (menu.kind && menu.items.length ? `${MENU_ID}-${menu.active}` : ""));

    const close = () => {
        clearTimeout(timer);
        searchSeq += 1;
        Object.assign(menu, { kind: "", items: [], groups: [], active: 0, mention: null, searching: false });
    };

    const show = (kind, items) => Object.assign(menu, { kind, items, groups: [], active: 0, searching: false });

    const showMentions = (found, query, searching) => {
        const apps = connectorResults(connectors.value, query, chips.value);
        const grouped = groupMentions(found, { first: recentMentions(unref(companyId)), taken: chips.value, query, apps });
        const active = menu.kind === "mention" && menu.active < grouped.items.length ? menu.active : 0;
        Object.assign(menu, { kind: "mention", items: grouped.items, groups: grouped.groups, active, searching });
    };

    /* A bare `@` shows apps and recent picks at once and the server's suggestions after; a word searches. */
    const search = (query) => {
        clearTimeout(timer);
        const seq = ++searchSeq;
        showMentions([], query, true);
        timer = setTimeout(async () => {
            let found = [];
            try {
                const params = new URLSearchParams({ q: query });
                const scoped = unref(projectId);
                if (scoped) params.set("projectId", scoped);
                const res = await apiRequest("get", `${env.AI_ASK_MENTIONS}?${params.toString()}`);
                found = res?.data?.status ? mentionItems(res.data.data) : [];
            } catch {
                found = [];
            }
            if (seq !== searchSeq || menu.kind !== "mention") return;
            showMentions(found, query, false);
        }, query ? SEARCH_DELAY_MS : 0);
    };

    const onInput = () => {
        const el = unref(box);
        const text = el && typeof el.value === "string" ? el.value : unref(question);
        const mention = mentionAt(text, el && Number.isInteger(el.selectionStart) ? el.selectionStart : String(text || "").length);
        // The `@word` still being typed is the menu's to answer, not a name that adds a chip on its own.
        syncNamed(mention ? text.slice(0, mention.start) + text.slice(mention.end) : text);
        syncSkill(text);
        const slash = slashQuery(text);
        if (slash !== null) {
            needSkills();
            show("skill", filterSkills(unref(skills), slash));
            return;
        }
        if (mention && chips.value.length < MAX_CONTEXT) {
            menu.mention = mention;
            search(mention.query);
            return;
        }
        close();
    };

    // Skills that arrive while the list is open fill it in, rather than leave it saying there are none.
    watch(() => unref(skills), () => {
        if (menu.kind !== "skill") return;
        const query = slashQuery(unref(question));
        if (query !== null) show("skill", filterSkills(unref(skills), query));
    });

    const focusAt = (caret) => nextTick(() => {
        const el = unref(box);
        if (!el) return;
        el.focus();
        if (Number.isInteger(caret) && typeof el.setSelectionRange === "function") el.setSelectionRange(caret, caret);
    });

    /* A skill from `/` or from the + menu: its name leads the question, highlighted, and what was already typed
     * (other than the `/word` that opened the list) follows it. */
    const chooseSkill = ({ key, name }) => {
        skill.value = { key, name };
        const current = String(unref(question) || "");
        const rest = slashQuery(current) !== null ? "" : current.trim();
        const named = `${name} `;
        question.value = `${named}${rest}`;
        close();
        focusAt(named.length);
    };

    /* The picked name takes the `@word`'s place so the question still reads as a sentence; the chip carries the id. */
    const pick = (item) => {
        if (!item) return;
        if (menu.kind === "skill") {
            chooseSkill({ key: item.id, name: item.title });
            return;
        }
        const at = menu.mention;
        const text = String(unref(question) || "");
        if (item.kind === "connector" && !item.connected) {
            if (at) question.value = text.slice(0, at.start) + text.slice(at.end);
            close();
            onConnect(item);
            return;
        }
        const same = (chip) => chip.kind === item.kind && chip.id === item.id;
        // A pick from `@` writes its name into the text, so the chip lasts as long as that name does.
        const picked = { kind: item.kind, id: item.id, title: item.title, ...(at ? { picked: true } : {}) };
        chips.value = chips.value.some(same)
            ? chips.value.map((chip) => (same(chip) ? picked : chip))
            : [...chips.value, picked];
        rememberMention(unref(companyId), item);
        // Two spaces, so the name's highlight has room and two names picked in a row keep a gap; they are one space when sent.
        const named = at ? `${item.title}  ` : "";
        if (at) question.value = text.slice(0, at.start) + named + text.slice(at.end).replace(/^\s+/, "");
        close();
        focusAt(at ? at.start + named.length : text.length);
    };

    const move = (step) => {
        if (!menu.items.length) return;
        menu.active = (menu.active + step + menu.items.length) % menu.items.length;
    };

    /* True when the key belonged to the open menu, so the box must not also act on it. */
    const onKeydown = (event) => {
        if (!menu.kind || event.isComposing) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            move(event.key === "ArrowDown" ? 1 : -1);
            return true;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
            return true;
        }
        if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && menu.items.length) {
            event.preventDefault();
            pick(menu.items[menu.active]);
            return true;
        }
        if (event.key === "Enter" && menu.kind === "mention") close();
        return false;
    };

    const removeChip = (chip) => {
        chips.value = chips.value.filter((c) => !(c.kind === chip.kind && c.id === chip.id));
        if (chip.kind === "connector") dismissed = [...dismissed, chip.id];
        focusAt();
    };

    const clearSkill = () => {
        skill.value = null;
        focusAt();
    };

    const body = () => ({
        ...(skill.value ? { skill: skill.value.key } : {}),
        ...(chips.value.length ? { context: contextPayload(chips.value) } : {})
    });

    const reset = () => {
        skill.value = null;
        chips.value = [];
        dismissed = [];
        close();
    };

    return { skill, chips, connectors, menu, activeId, loadConnectors, onInput, onKeydown, pick, chooseSkill, needSkills, close, removeChip, clearSkill, body, reset, hover: (i) => { menu.active = i; } };
}
