const matches = (query) => typeof window.matchMedia !== "function" || window.matchMedia(query).matches;

/* Hover opens a list only for a mouse on a wide screen that can hover (a computer or laptop); a phone, a tablet or a
 * narrow window shows the mobile layout, where every list opens and closes with a tap. */
export const byMouse = (event) => Boolean(event) && event.pointerType === "mouse"
    && matches("(hover: hover)") && matches("(min-width: 768px)");
