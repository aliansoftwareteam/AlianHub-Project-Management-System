const { escapeRegex } = require('../../../utils/escapeRegex');
const { stripTags, TASK_TOKEN_PATTERN } = require('./pageContent');

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_BYTES = 512 * 1024; // generous guard for one page body

const isObjectIdString = (id) => OBJECT_ID_PATTERN.test(String(id || ''));

/* Validate create/update input. Returns { valid, reason }. */
const validatePageInput = ({ companyId, title, projectId }) => {
    if (!companyId) {
        return { valid: false, reason: 'companyId is required.' };
    }
    if (!title || !String(title).trim() || String(title).length > MAX_TITLE_LENGTH) {
        return { valid: false, reason: `A title up to ${MAX_TITLE_LENGTH} characters is required.` };
    }
    if (projectId !== undefined && projectId !== null && projectId !== '' && !isObjectIdString(projectId)) {
        return { valid: false, reason: 'projectId must be a valid id when provided.' };
    }
    return { valid: true, reason: '' };
};

/* Guard against absurd payloads before they hit the database. */
const contentTooLarge = (content) => {
    try {
        return Buffer.byteLength(JSON.stringify(content || {}), 'utf8') > MAX_CONTENT_BYTES;
    } catch (e) {
        return true;
    }
};

/* Plain-text body for search/preview: strip tags, collapse whitespace. */
const htmlToRawText = (html, max = 5000) => String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

// A list item is stored with its html escaped once more: `&lt;b&gt;` for a tag, `&amp;amp;` for `&`.
const ESCAPED_TAG = '&lt;\\/?(?:a|b|i|u|s|em|strong|mark|code|span|br|sub|sup|del|strike)(?:\\s[^<>&]*(?:&(?!lt;|gt;)[^<>&]*)*)?\\/?&gt;';
// `}}` ends a linked task only right after its key. Read as markup in a long run of braces, it would hold MongoDB for minutes.
const MARKUP = `<[^<>]*>|${ESCAPED_TAG}|\\{\\{task:[a-f\\d]{24}\\||(?<=[^\\s}])\\}\\}`;
const HTML_CODES = '(?:amp|lt|gt|nbsp|quot|#39);';
// MongoDB's `\s` holds none of these, though the query is split on them.
const UNICODE_SPACE = '[\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]';
// A phrase may run over markup, as from bold words to plain ones or from one table cell to the next.
const BETWEEN_WORDS = `(?:\\s|${UNICODE_SPACE}|&(?:amp;)?nbsp;|${MARKUP})+`;
const INSIDE_WORD = `(?:${MARKUP})*`;

const asStored = (text) => escapeRegex(text)
    .replace(/&/g, '&(?:amp;){1,2}')
    .replace(/</g, '&(?:amp;)?lt;')
    .replace(/>/g, '&(?:amp;)?gt;')
    .replace(/"/g, '(?:"|&(?:amp;)?quot;)')
    .replace(/'/g, "(?:'|&(?:amp;)?#39;)");

// MongoDB 6.1 to 8.2 refuse a longer pattern; only their latest patch releases take twice as much.
const MONGO_REGEX_MAX_BYTES = 16384;

/* The words of a query as one pattern; a word is also split where letters meet punctuation, as formatting often ends there. */
const phraseOf = (query, asWritten, insideWord, betweenWords) => String(query || '').trim().split(/\s+/)
    .map((word) => word.split(/\b/).map(asWritten).join(insideWord))
    .join(betweenWords);

const pageTitleMatch = (query) => ({ title: { $regex: escapeRegex(String(query || '').trim()), $options: 'i' } });

/* Reads the whole body, which `rawText` does not hold: that is cut at 5,000 characters. `(*SKIP)(*F)` makes MongoDB pass
 * over markup and html codes, so `strong`, `amp` or a letter pair in a pasted picture is not found inside them.
 * A long query of letters and signs in turn is read without looking for formatting inside its words, to stay in the limit. */
const pageTextMatch = (query) => {
    const reading = (insideWord) => `(?!${ESCAPED_TAG})${phraseOf(query, asStored, insideWord, BETWEEN_WORDS)}|(?:${MARKUP}|&(?:amp;)?${HTML_CODES})(*SKIP)(*F)`;
    const whole = reading(INSIDE_WORD);
    return { 'content.html': { $regex: Buffer.byteLength(whole) > MONGO_REGEX_MAX_BYTES ? reading('') : whole, $options: 'i' } };
};

const EXCERPT_AROUND = 60;

const readable = (html) => stripTags(String(html || '')
    .replace(TASK_TOKEN_PATTERN, ' $2 ')
    .replace(new RegExp(ESCAPED_TAG, 'gi'), ' ')
    .replace(new RegExp(`&amp;(?=${HTML_CODES})`, 'g'), '&'))
    .replace(/&#39;/g, "'");

/* The words around the first match in a body, for a result whose title does not say why it was found. */
const excerptOf = (html, query) => {
    const text = readable(html);
    const found = new RegExp(phraseOf(query, escapeRegex, ' ?', ' '), 'i').exec(text);
    if (!found) return '';
    const from = Math.max(0, found.index - EXCERPT_AROUND);
    const to = found.index + found[0].length + EXCERPT_AROUND;
    const around = text.slice(from, to).replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, '').trim();
    return `${from > 0 ? '…' : ''}${around}${to < text.length ? '…' : ''}`;
};

/* The privacy half of the rule alone: a private page is its author's. Whoever it is shared with by name
 * reaches it through pageReachFilter, pageReachedBy or canUsePage, never through this. */
const pageVisibleTo = (page, uid) => Boolean(page)
    && (String(page.visibility || '') !== 'private' || String(page.createdBy || '') === String(uid || ''));

const pageVisibilityFilter = (uid) => ({ $or: [{ visibility: { $ne: 'private' } }, { createdBy: String(uid || '') }] });

const MAX_PAGE_SHARES = 50;
const SHARE_ROLES = Object.freeze(['viewer', 'editor']);

const sharesOf = (page) => (page && Array.isArray(page.sharedWith) ? page.sharedWith : []).filter((entry) => entry && entry.userId);

const shareFor = (page, uid) => (uid ? sharesOf(page).find((entry) => String(entry.userId) === String(uid)) || null : null);

const sharedWithFilter = (uid) => ({ sharedWith: { $elemMatch: { userId: String(uid || '') } } });

/* A reader learns that a doc is shared with them, and in which role; who else it is shared with is the
 * managers' to see, through the shares routes. Changes and returns the plain row it is given. */
const hideShares = (row, uid) => {
    const mine = shareFor(row, uid);
    row.sharedWithMe = mine ? String(mine.role) : '';
    delete row.sharedWith;
    delete row.sharesTold;
    return row;
};

/* Who reaches a page, as a query: a page shared with the reader by name, or else the private-doc rule and
 * where the page is filed. A page under no project is the company's, and `companyWide` says whether this
 * reader takes those. `named: false` leaves out the pages reached only by name; `namedProjectIds` keeps
 * those to some projects, for a reader that must not leave them. `projectIds` and `namedProjectIds` go
 * into the query as given, so the caller casts them the way its own query needs. `sharedAsIds` is for a
 * copy that keeps the named people as bare user ids.
 * pageReachedBy is the same rule over a loaded row: change both together. */
const pageReachFilter = ({
    uid, projectIds = [], companyWide = true, projectField = 'ProjectID', exceptProjectIds = [],
    named = true, namedProjectIds = null, sharedAsIds = false,
}) => {
    const inProjects = { [projectField]: { $in: projectIds } };
    const filed = [
        pageVisibilityFilter(uid),
        companyWide ? { $or: [inProjects, { [projectField]: { $in: [null, undefined] } }] } : inProjects,
        ...(exceptProjectIds.length ? [{ [projectField]: { $nin: exceptProjectIds } }] : []),
    ];
    if (!named || !uid) return { $and: filed };
    const namedTo = sharedAsIds ? { sharedWith: String(uid) } : sharedWithFilter(uid);
    const shared = namedProjectIds ? { $and: [namedTo, { [projectField]: { $in: namedProjectIds } }] } : namedTo;
    return { $and: [{ $or: [{ $and: filed }, shared] }] };
};

const pageReachedBy = (page, { uid, inProject = () => false, companyWide = true, named = true, namedProjectIds = null }) => {
    if (!page) return false;
    if (pageVisibleTo(page, uid) && (page.ProjectID ? Boolean(inProject(page.ProjectID)) : companyWide)) return true;
    if (!named || !shareFor(page, uid)) return false;
    return !namedProjectIds || (Boolean(page.ProjectID) && namedProjectIds.map(String).includes(String(page.ProjectID)));
};

/* Whoever can read a doc may comment on it; a doc in the trash is read-only. */
const pageTakesComments = (page) => Boolean(page) && Number(page.deletedStatusKey || 0) === 0;

/* Once private, a page is readable by its author alone, so nobody else may make it private. */
const canMakePrivate = (page, uid) => Boolean(page) && Boolean(uid) && String(page.createdBy || '') === String(uid);

const REVIEW_INTERVAL_MONTHS = 3;
const STALE_AFTER_MONTHS = 6;
const REVIEW_STATES = ['none', 'verified', 'due', 'stale'];

const addMonths = (date, months) => {
    const next = new Date(date);
    next.setMonth(next.getMonth() + months);
    return next;
};

const parseDate = (value) => {
    if (value === undefined || value === null || value === '') return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

const nextReviewDate = (from = new Date(), months = REVIEW_INTERVAL_MONTHS) => addMonths(from, months);

/* 'none' for plain docs. A wiki page is 'verified' until its review date, 'due' after
 * it, and 'stale' once it has gone unreviewed for the full stale window. */
const reviewState = (page, now = new Date()) => {
    if (!page || !page.isWiki) return 'none';
    const due = parseDate(page.reviewDate);
    if (!due) return page.reviewedAt ? 'verified' : 'due';
    if (due > now) return 'verified';
    const staleAt = addMonths(due, STALE_AFTER_MONTHS - REVIEW_INTERVAL_MONTHS);
    return now >= staleAt ? 'stale' : 'due';
};

module.exports = {
    MAX_TITLE_LENGTH,
    MAX_CONTENT_BYTES,
    REVIEW_INTERVAL_MONTHS,
    STALE_AFTER_MONTHS,
    REVIEW_STATES,
    isObjectIdString,
    validatePageInput,
    contentTooLarge,
    htmlToRawText,
    pageTitleMatch,
    pageTextMatch,
    excerptOf,
    pageVisibleTo,
    pageVisibilityFilter,
    MAX_PAGE_SHARES,
    SHARE_ROLES,
    sharesOf,
    shareFor,
    sharedWithFilter,
    hideShares,
    pageReachFilter,
    pageReachedBy,
    pageTakesComments,
    canMakePrivate,
    parseDate,
    nextReviewDate,
    reviewState,
};
