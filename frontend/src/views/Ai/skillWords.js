/* A skill in words: a name, what it's for and how to do it, for agents that work on their owner's computer.
 * AlianHub checks the same limits again; these only let the form say so before sending. */
export const WORDS_LIMITS = Object.freeze({ name: 80, description: 1000, instructions: 4000 });
export const WORDS_PARTS = Object.freeze(Object.keys(WORDS_LIMITS));

export const isWordsSkill = (skill) => Boolean(skill) && skill.form === "words";

export const wordsOf = (skill) => ({
    name: (skill && skill.name) || "",
    description: (skill && skill.description) || "",
    instructions: (skill && (skill.instructions || (skill.prompt && skill.prompt.instructions))) || "",
});

export const tidyWords = (values) => ({
    name: String(values.name || "").trim().replace(/\s+/g, " "),
    description: String(values.description || "").trim(),
    instructions: String(values.instructions || "").trim(),
});

export const sameWords = (a, b) => WORDS_PARTS.every((part) => a[part] === b[part]);

export const wordsProblems = (values) => WORDS_PARTS.reduce((found, part) => {
    if (!values[part]) found[part] = { code: "required" };
    else if (values[part].length > WORDS_LIMITS[part]) found[part] = { code: "too_long", max: WORDS_LIMITS[part] };
    return found;
}, {});

/* The first reason AlianHub gave for each part; one it pinned on no part is said under the form. */
export const refusalsByPart = (errors) => (Array.isArray(errors) ? errors : []).reduce((found, error) => {
    if (!error) return found;
    const part = WORDS_PARTS.includes(error.field) ? error.field : "other";
    if (!found[part]) found[part] = { code: error.code || "invalid", max: error.max };
    return found;
}, {});

export const problemText = (t, part, problem) => {
    if (!problem) return "";
    if (problem.code === "required" && part !== "other") return t(`SkillWords.why_required_${part}`);
    if (problem.code === "too_long") return t("SkillWords.why_too_long", { max: (problem.max || WORDS_LIMITS[part] || 0).toLocaleString() });
    if (problem.code === "secret_in_body") return t("SkillWords.why_secret");
    return t("SkillWords.why_invalid");
};

export const waitsForApproval = (saved) => Boolean(saved && ((saved.approval && saved.approval.state === "pending") || saved.pendingChange));
