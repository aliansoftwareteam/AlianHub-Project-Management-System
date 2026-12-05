import { ref } from "vue";

const GAP = 8;
const WIDTH = 240;

/* Where the description card of one skill row goes: beside the list, level with the row. The lists scroll, so the card
 * is placed in the window itself (it is drawn on the page body) and put on the left of the list when the right side has
 * no room. A row scrolled out of its list, or a skill with no description, shows no card. */
export function useSkillTip() {
    const tip = ref(null);

    const hide = () => {
        tip.value = null;
    };

    const show = (row, list, text) => {
        if (!row || !text) {
            hide();
            return;
        }
        const at = row.getBoundingClientRect();
        const edge = (list || row).getBoundingClientRect();
        if (list && (at.bottom < edge.top || at.top > edge.bottom)) {
            hide();
            return;
        }
        const top = Math.min(Math.max(8, at.top), window.innerHeight - 8 - 48);
        const onRight = edge.right + GAP + WIDTH <= window.innerWidth;
        tip.value = onRight ? { text, top, left: edge.right + GAP } : { text, top, right: window.innerWidth - edge.left + GAP };
    };

    return { tip, show, hide };
}
