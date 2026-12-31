import markdownit from "markdown-it";
import { decodeCommentText } from "./commentHtml";
import { escapeHtml } from "./notificationHtml";
import { richHtml } from "./richHtml";

// Replies stored by the @Alian mention prototype (feat/alian-mentions) carry this synthetic userId and no actorType.
export const LEGACY_ASSISTANT_ID = "alian";

const PAGE_REF = /\[page:([0-9a-f]{24})\]/gi;
const MENTION = /@\[([\w ]+?)\]\(\w{4,30}\)/g;
// Private-use characters hold each citation's place through markdown, which would otherwise read [page:id] as link syntax.
const SLOT_CHARS = /[]/g;
const SLOT = /(\d+)/g;

const CHECK_BOX = /^\[([ xX])\] /;

/* markdown-it has no task lists: "- [ ] step" and "- [x] step" lose the brackets, and the item says which it was. */
const checklists = (md) => md.core.ruler.after("inline", "checklists", ({ tokens }) => {
    tokens.forEach((token, at) => {
        const item = tokens[at - 2];
        if (token.type !== "inline" || !item || item.type !== "list_item_open") return;
        const [text] = token.children;
        const box = text && text.type === "text" ? CHECK_BOX.exec(text.content) : null;
        if (!box) return;
        item.attrSet("data-checked", String(box[1] !== " "));
        text.content = text.content.slice(box[0].length);
    });
});

const markdown = markdownit({ html: false, linkify: false, breaks: true }).disable("image").use(checklists);

export const agentAuthorOf = (row) => {
    if (!row) return null;
    if (row.actorType === "agent" || row.isAgent === true) return { name: String(row.agentName || ""), assistant: false };
    if (String(row.userId || "") === LEGACY_ASSISTANT_ID) return { name: "", assistant: true };
    return null;
};

const AUTOMATION_USER = /^automation(:|$)/;

export const automationAuthorOf = (row) => {
    if (!row) return null;
    if (row.actorType === "automation" || AUTOMATION_USER.test(String(row.userId || ""))) return { name: String(row.automationName || "") };
    return null;
};

export const pageRefIds = (value) => [...new Set(
    [...decodeCommentText(value).matchAll(PAGE_REF)].map((match) => match[1].toLowerCase())
)];

const citationHtml = (id, { pageOf, pageHref, pageLabel, hiddenPageLabel }) => {
    const page = id ? pageOf(id) : null;
    if (!page) return `<span class="comment-cite comment-cite--hidden">${escapeHtml(hiddenPageLabel)}</span>`;
    return `<a class="comment-cite" href="${escapeHtml(pageHref(id))}" target="_blank">${escapeHtml(page.title || pageLabel)}</a>`;
};

export const agentReplyHtml = (value, { pageOf = () => null, pageHref = () => "", pageLabel = "page", hiddenPageLabel = "page" } = {}) => {
    const cited = [];
    const text = decodeCommentText(value)
        .replace(SLOT_CHARS, "")
        .replace(MENTION, "@$1")
        .replace(PAGE_REF, (whole, id) => `${cited.push(id.toLowerCase()) - 1}`);
    const html = markdown.render(text)
        .replace(SLOT, (whole, n) => citationHtml(cited[Number(n)], { pageOf, pageHref, pageLabel, hiddenPageLabel }));
    return richHtml(html);
};
