/* Which cell the pointer was last over during a drag. A cell that refuses a card, and a row's name, leave it in the last
 * cell it passed over, which nobody chose. Every cell has its key in `data-cell`. */
export function useDropPointer() {
    let over;
    const cellAt = (element) => element?.closest?.("[data-cell]")?.dataset.cell || "";
    return {
        begin: () => { over = undefined; },
        trackPointer: (event) => { over = cellAt(event.target); },
        trackTouch: ({ touches: [touch] }) => { over = cellAt(document.elementFromPoint(touch.clientX, touch.clientY)); },
        missed: (event, key) => Boolean(event.added) && over !== undefined && over !== key,
    };
}
