import { nextTick, watch } from "vue";

const SLACK_PX = 120;

const scrollerOf = (el) => {
    for (let node = el.parentElement; node; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
    }
    return document.scrollingElement;
};

/* A new turn always scrolls into view; a growing answer only while the reader is still at the end. */
export function useStickToEnd(end, turns) {
    let count = 0;
    watch(() => turns.value.map((turn) => `${turn.key}:${turn.status}:${(turn.answer || "").length}`).join(), async () => {
        const el = end.value;
        const added = turns.value.length > count;
        count = turns.value.length;
        if (!el || !count) return;
        if (!added && el.getBoundingClientRect().top > window.innerHeight + SLACK_PX) return;
        await nextTick();
        const scroller = end.value && scrollerOf(end.value);
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });
}
