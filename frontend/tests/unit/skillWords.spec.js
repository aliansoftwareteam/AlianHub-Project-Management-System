/* Task 141: a skill in words, written in AlianHub's skill library for agents that work on their owner's computer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import en from '@/locales/en';
import { WORDS_LIMITS, problemText, refusalsByPart, tidyWords, waitsForApproval, wordsProblems } from '@/views/Ai/skillWords';
import { approvalRoute } from '@/views/Inbox/approvalRoute';

const { api, access, route, toast, library } = vi.hoisted(() => ({
    api: {},
    access: { canManage: true },
    route: { query: {} },
    toast: { success: () => {}, error: () => {} },
    library: { list: [] },
}));

vi.mock('@/services', () => ({ apiRequest: vi.fn(), apiRequestWithoutCompnay: vi.fn(() => Promise.resolve(null)) }));
vi.mock('vue-router', async () => {
    const { reactive } = await import('vue');
    const live = reactive(route);
    return { useRoute: () => live };
});
vi.mock('vue-toast-notification', () => ({ useToast: () => toast }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/views/Ai/AiSidebar.vue', () => ({ default: { name: 'AiSidebar', render: () => null } }));
vi.mock('@/views/Ai/agentAccess', async () => {
    const { computed } = await import('vue');
    return { useAgentAccess: () => ({ canManage: computed(() => access.canManage), canWriteSkills: computed(() => true), userId: computed(() => 'u1') }) };
});
vi.mock('@/views/Ai/useAgents', async () => {
    const { ref } = await import('vue');
    const skillManifest = ref([]);
    return {
        reasonOf: (error) => error.message,
        useAgents: () => ({
            registryManifest: ref({ actions: [], never: [] }),
            skillManifest,
            loadRegistry: async () => {},
            loadSkills: async (...args) => { api.loadSkills(...args); skillManifest.value = library.list.map((skill) => ({ ...skill })); return skillManifest.value; },
            loadCatalogues: async () => ({}),
            loadSkill: (...args) => api.loadSkill(...args),
            createSkill: (...args) => api.createSkill(...args),
            updateSkill: (...args) => api.updateSkill(...args),
            retireSkill: async () => ({}),
            dryRunSkill: async () => ({}),
            answerSkill: async () => ({}),
        }),
    };
});

import SkillLibrary from '@/views/Ai/SkillLibrary.vue';

const words = (key, name, more = {}) => ({
    key, name, description: `${name}, in short.`, source: 'data', form: 'words', instructions: `Do ${name}.`,
    enabled: true, approval: null, createdBy: 'u1', emits: [], risk: 'low', requires: null, ...more,
});
const LIBRARY = () => [
    words('plan-the-week', 'Plan the week', { description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week.\nSay which ones are late.' }),
    { key: 'brand-voice', name: 'Brand voice', description: 'Writes in the brand’s voice.', source: 'data', form: 'full', emits: [], risk: 'low', requires: null, enabled: true, createdBy: 'u1' },
    words('old-way', 'Old way', { enabled: false, approval: { state: 'declined', reason: 'Too vague' } }),
    words('qa-review', 'QA review', { enabled: false, approval: { state: 'pending' } }),
    { key: 'triage', name: 'Triage', description: 'Sorts new tasks.', source: 'code', form: 'full', emits: [], risk: 'low', requires: null, enabled: true },
];
const NEW_SKILL = { name: '  Weekly   recap ', description: ' Use on Fridays. ', instructions: ' Sum up the week in five lines. ' };

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
const { t } = i18n().global;

let wrapper;
const openLibrary = async () => {
    const plugin = i18n();
    wrapper = mount(SkillLibrary, {
        global: {
            plugins: [plugin],
            mocks: { $t: plugin.global.t },
            provide: { $companyId: { value: 'c1' } },
            stubs: { teleport: true, EmptyState: true, SkillEditor: true, SkillDryRunPanel: true, RunTaskPicker: true },
        },
    });
    await flushPromises();
    return wrapper;
};
const card = (key) => wrapper.find(`#skill-card-${key}`);
const button = (text, within = wrapper) => within.findAll('button').find((b) => b.text() === text);
const fill = async (values) => {
    for (const [part, value] of Object.entries(values)) await wrapper.find(`#skw-${part}`).setValue(value);
};
const save = async () => { await wrapper.find('form.sk-words').trigger('submit'); await flushPromises(); };

beforeEach(() => {
    library.list = LIBRARY();
    access.canManage = true;
    route.query = {};
    api.loadSkills = vi.fn();
    api.loadSkill = vi.fn(async (key) => ({ key }));
    api.createSkill = vi.fn(async (body) => ({ key: 'weekly-recap', name: body.name, approval: null }));
    api.updateSkill = vi.fn(async (key, body) => ({ key, name: body.name, approval: null }));
    toast.success = vi.fn();
    toast.error = vi.fn();
});
afterEach(() => { wrapper?.unmount(); wrapper = null; });

describe('the rules of a skill in words', () => {
    it('checks the three parts as AlianHub does', () => {
        expect(tidyWords(NEW_SKILL)).toEqual({ name: 'Weekly recap', description: 'Use on Fridays.', instructions: 'Sum up the week in five lines.' });
        expect(wordsProblems({ name: '', description: 'x'.repeat(WORDS_LIMITS.description + 1), instructions: 'ok' })).toEqual({ name: { code: 'required' }, description: { code: 'too_long', max: 1000 } });
        expect(refusalsByPart([{ field: 'instructions', code: 'secret_in_body' }, { field: 'instructions', code: 'required' }, { field: 'form', code: 'invalid' }, null]))
            .toEqual({ instructions: { code: 'secret_in_body', max: undefined }, other: { code: 'invalid', max: undefined } });
        expect(problemText(t, 'instructions', { code: 'too_long', max: 4000 })).toBe('Up to 4,000 characters.');
        expect(problemText(t, 'other', { code: 'required' })).toBe(en.SkillWords.why_invalid);
        expect([{ approval: { state: 'pending' } }, { pendingChange: { requestedBy: 'u2' } }, { approval: { state: 'approved' } }, null].map(waitsForApproval)).toEqual([true, true, false, false]);
    });

    it('leads an Inbox approval for a skill to that skill in the library', () => {
        expect(approvalRoute({ kind: 'skill', agentId: 'plan-the-week' }, 'c1')).toEqual({ name: 'AiSkills', params: { cid: 'c1' }, query: { skill: 'plan-the-week' } });
        expect(approvalRoute({ kind: 'edit', agentId: 'a1', n: 3 }, 'c1')).toEqual({ name: 'AiAgent', params: { cid: 'c1', id: 'a1' }, query: { rev: '3' } });
        expect(approvalRoute({ kind: 'agent' }, 'c1')).toBeNull();
    });
});

describe('a skill in words in the library', () => {
    it('is tagged as running on the PC, shows how to do it and offers no dry run', async () => {
        await openLibrary();
        expect(card('plan-the-week').find('[data-test="skill-words"]').text()).toBe('Words · runs on the PC');
        expect(card('plan-the-week').find('[data-test="skill-how"]').text()).toContain('List the tasks due this week.');
        expect(card('plan-the-week').find('[data-test="skill-how"]').attributes('open')).toBeUndefined();
        expect(button(en.Ai.skill_dry_run, card('plan-the-week'))).toBeUndefined();
        expect(card('brand-voice').find('[data-test="skill-words"]').exists()).toBe(false);
        expect(button(en.Ai.skill_dry_run, card('brand-voice'))).toBeDefined();
    });

    it('opens how to do it on a skill that waits, and says why one was declined', async () => {
        await openLibrary();
        expect(card('qa-review').find('[data-test="skill-how"]').attributes('open')).toBeDefined();
        expect(card('old-way').find('[data-test="skill-declined-reason"]').text()).toBe('Declined: “Too vague”');
    });

    it('brings the skill a link names into view', async () => {
        route.query = { skill: 'plan-the-week' };
        await openLibrary();
        expect(card('plan-the-week').classes()).toContain('sk-lib__card--picked');
        expect(card('plan-the-week').find('[data-test="skill-how"]').attributes('open')).toBeDefined();
        expect(card('brand-voice').classes()).not.toContain('sk-lib__card--picked');
    });
});

describe('New skill', () => {
    it('asks which kind to write: in words for agents on a PC, or full for AlianHub\'s own runs', async () => {
        await openLibrary();
        await button(en.Ai.skill_new).trigger('click');
        expect(wrapper.find('#sk-kind-title').text()).toBe(en.SkillWords.kind_title);
        expect(wrapper.find('[data-test="kind-words"]').text()).toContain(en.SkillWords.kind_words_about);
        expect(wrapper.find('[data-test="kind-full"]').text()).toContain(en.SkillWords.kind_full_about);

        await wrapper.find('[data-test="kind-words"]').trigger('click');
        expect(wrapper.find('#sk-kind-title').exists()).toBe(false);
        expect(wrapper.find('#skw-title').text()).toBe('New skill in words');
        expect(wrapper.find('skill-editor-stub').exists()).toBe(false);

        await button(en.Ai.cancel, wrapper.find('form.sk-words')).trigger('click');
        await button(en.Ai.skill_new).trigger('click');
        await wrapper.find('[data-test="kind-full"]').trigger('click');
        expect(wrapper.find('skill-editor-stub').exists()).toBe(true);
        expect(wrapper.find('#skw-title').exists()).toBe(false);
    });

    it('saves a skill in words through AlianHub, tidied, and an owner\'s is on at once', async () => {
        await openLibrary();
        await button(en.Ai.skill_new).trigger('click');
        await wrapper.find('[data-test="kind-words"]').trigger('click');
        expect(wrapper.find('[data-test="skw-waits"]').exists()).toBe(false);
        await fill(NEW_SKILL);
        expect(wrapper.find('#skw-name-count').text()).toBe('68 characters left');
        await save();
        expect(api.createSkill).toHaveBeenCalledWith({ form: 'words', name: 'Weekly recap', description: 'Use on Fridays.', instructions: 'Sum up the week in five lines.' });
        expect(toast.success).toHaveBeenCalledWith(en.SkillWords.saved, expect.anything());
        expect(wrapper.find('form.sk-words').exists()).toBe(false);
        expect(api.loadSkills).toHaveBeenCalledTimes(2);
    });

    it('tells anyone else that an owner or admin approves it first', async () => {
        access.canManage = false;
        api.createSkill = vi.fn(async () => ({ key: 'weekly-recap', name: 'Weekly recap', approval: { state: 'pending' } }));
        await openLibrary();
        await button(en.Ai.skill_new).trigger('click');
        await wrapper.find('[data-test="kind-words"]').trigger('click');
        expect(wrapper.find('[data-test="skw-waits"]').text()).toBe(en.SkillWords.waits_new);
        await fill(NEW_SKILL);
        await save();
        expect(toast.success).toHaveBeenCalledWith(en.SkillWords.saved_waits, expect.anything());
    });

    it('checks each part before sending, next to the part', async () => {
        await openLibrary();
        await button(en.Ai.skill_new).trigger('click');
        await wrapper.find('[data-test="kind-words"]').trigger('click');
        await fill({ name: ' ', description: 'Use on Fridays.', instructions: 'x'.repeat(4001) });
        expect(wrapper.find('#skw-instructions-count').text()).toBe('1 character too many');
        await save();
        expect(api.createSkill).not.toHaveBeenCalled();
        expect(wrapper.find('[data-test="skw-why-name"]').text()).toBe(en.SkillWords.why_required_name);
        expect(wrapper.find('[data-test="skw-why-instructions"]').text()).toBe('Up to 4,000 characters.');
        expect(wrapper.find('[data-test="skw-why-description"]').exists()).toBe(false);
        expect(wrapper.find('#skw-name').attributes('aria-invalid')).toBe('true');
        expect(wrapper.find('#skw-name').attributes('aria-describedby')).toBe('skw-name-hint skw-name-why skw-name-count');
        expect(wrapper.find('[data-test="skw-error"]').text()).toBe(en.SkillWords.fix);

        await wrapper.find('#skw-name').setValue('Weekly recap');
        expect(wrapper.find('[data-test="skw-why-name"]').exists()).toBe(false);
        expect(wrapper.find('#skw-name').attributes('aria-invalid')).toBe('false');
    });

    it('shows AlianHub\'s reason next to the part it refused', async () => {
        api.createSkill = vi.fn(async () => { throw Object.assign(new Error('Could not save this skill.'), { errors: [{ field: 'instructions', code: 'secret_in_body', message: 'looks like a key' }] }); });
        await openLibrary();
        await button(en.Ai.skill_new).trigger('click');
        await wrapper.find('[data-test="kind-words"]').trigger('click');
        await fill(NEW_SKILL);
        await save();
        expect(wrapper.find('[data-test="skw-why-instructions"]').text()).toBe(en.SkillWords.why_secret);
        expect(wrapper.find('[data-test="skw-error"]').text()).toBe(en.SkillWords.fix);
        expect(wrapper.find('form.sk-words').exists()).toBe(true);
    });
});

describe('changing a skill in words', () => {
    it('opens the short editor with its three parts, not the full one', async () => {
        await openLibrary();
        await wrapper.find('[data-test="skill-edit-plan-the-week"]').trigger('click');
        expect(wrapper.find('#skw-title').text()).toBe('Change Plan the week');
        expect(wrapper.find('#skw-name').element.value).toBe('Plan the week');
        expect(wrapper.find('#skw-instructions').element.value).toBe('List the tasks due this week.\nSay which ones are late.');
        expect(api.loadSkill).not.toHaveBeenCalled();
        expect(wrapper.find('skill-editor-stub').exists()).toBe(false);

        await save();
        expect(wrapper.find('[data-test="skw-error"]').text()).toBe(en.SkillWords.nothing_changed);
        expect(api.updateSkill).not.toHaveBeenCalled();

        await wrapper.find('#skw-instructions').setValue('List the tasks due this week, the oldest first.');
        await save();
        expect(api.updateSkill).toHaveBeenCalledWith('plan-the-week', { name: 'Plan the week', description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week, the oldest first.' });
    });

    it('says a member\'s change waits, and a full skill still opens the full editor', async () => {
        access.canManage = false;
        await openLibrary();
        await wrapper.find('[data-test="skill-edit-plan-the-week"]').trigger('click');
        expect(wrapper.find('[data-test="skw-waits"]').text()).toBe(en.SkillWords.waits_change);
        await button(en.Ai.cancel, wrapper.find('form.sk-words')).trigger('click');
        await wrapper.find('[data-test="skill-edit-old-way"]').trigger('click');
        expect(wrapper.find('[data-test="skw-waits"]').text()).toBe(en.SkillWords.waits_again);
        await button(en.Ai.cancel, wrapper.find('form.sk-words')).trigger('click');

        await wrapper.find('[data-test="skill-edit-brand-voice"]').trigger('click');
        await flushPromises();
        expect(api.loadSkill).toHaveBeenCalledWith('brand-voice');
        expect(wrapper.find('skill-editor-stub').exists()).toBe(true);
    });
});
