/* An approval notice names a skill by its key, or an agent and the revision that waits. */
export const approvalRoute = (data, companyId) => {
    const notice = data || {};
    if (notice.kind === "skill") return { name: "AiSkills", params: { cid: companyId }, query: notice.agentId ? { skill: String(notice.agentId) } : {} };
    if (notice.agentId) return { name: "AiAgent", params: { cid: companyId, id: String(notice.agentId) }, query: notice.n ? { rev: String(notice.n) } : {} };
    return null;
};
