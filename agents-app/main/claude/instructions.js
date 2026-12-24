const text = (value) => (typeof value === 'string' ? value.trim() : '');

/* Who the agent is in AlianHub, as every pass of a job carries it: its description, its role's playbook and its skills. */
const aboutLines = (about) => {
  if (!about || typeof about !== 'object') return [];
  const parts = [];
  if (text(about.description)) parts.push(['What you are for, as your owner wrote it in AlianHub:', text(about.description)]);
  const role = about.role && typeof about.role === 'object' ? about.role : null;
  if (role && text(role.playbook)) parts.push([`Your role: ${text(role.name) || 'the one set in AlianHub'}. Work the way its playbook says:`, text(role.playbook)]);
  const skills = (Array.isArray(about.skills) ? about.skills : []).filter((skill) => skill && text(skill.name));
  if (skills.length) {
    parts.push(['Your skills. Use the one that fits the work in front of you.']);
    skills.forEach((skill) => parts.push([
      `Skill "${text(skill.name)}"${text(skill.description) ? `: ${text(skill.description)}` : ''}`,
      ...(text(skill.instructions) ? [text(skill.instructions)] : []),
    ]));
  }
  if (parts.length && about.cut === true) parts.push(['Some of this was cut short to fit. Where a text stops mid-way, go by what is there.']);
  return parts.flatMap((part, i) => (i ? ['', ...part] : part));
};

const lessonLines = (lessons) => {
  const texts = (Array.isArray(lessons) ? lessons : []).map((lesson) => text(typeof lesson === 'string' ? lesson : lesson && lesson.text)).filter(Boolean);
  return texts.length ? ['The person taught these rules for this project. Follow every one of them:', ...texts.map((rule) => `- ${rule}`)] : [];
};

/* The workspace's master rules, as AlianHub words them, open every agent's instructions. */
const rulesFirst = (rules) => (text(rules) ? [text(rules), ''] : []);

/* Added to Claude Code's own system prompt for the agent that leads the job. */
const leadInstructions = (about, rules = '') => [...rulesFirst(rules), ...aboutLines(about)].join('\n').trim();

module.exports = { aboutLines, lessonLines, rulesFirst, leadInstructions };
