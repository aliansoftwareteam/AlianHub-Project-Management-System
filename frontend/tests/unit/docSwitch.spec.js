import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, shallowMount } from '@vue/test-utils';
import { reactive } from 'vue';

const { api, route } = vi.hoisted(() => ({ api: { apiRequest: vi.fn() }, route: { params: { cid: 'c1', pageId: 'a' }, query: {} } }));
const live = reactive(route);
vi.mock('@/services', () => api);
vi.mock('vue-router', () => ({ useRoute: () => live, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'projectData/allProjects': { data: [{ _id: 'p1' }] }, 'settings/companyUserDetail': { roleType: 3 } }, commit: vi.fn(), dispatch: vi.fn(() => Promise.resolve()) }) }));
vi.mock('@/composable', () => ({ useGetterFunctions: () => ({ getUser: () => ({}) }), useCustomComposable: () => ({ checkPermission: () => true }) }));
vi.mock('@/composable/aiAvailability', () => ({ canUseAi: () => true }));

import PageDocument from '@/components/molecules/Pages/PageDocument.vue';
import { readUnsaved, unsavedKeyOf } from '@/components/molecules/Pages/docAutosave';
import PageEditorView from '@/views/Pages/PageEditorView.vue';

let wrapper;
let replies;
let writes;
const doc = (id, over = {}) => ({ data: { status: true, data: { _id: id, title: `Doc ${id}`, content: { html: `<p>${id}</p>` }, visibility: 'project', ProjectID: 'p1', ...over } } });
const shownTitle = () => (wrapper.find('.pd__title').exists() ? wrapper.find('.pd__title').element.value : '');
const answer = async (id, reply) => { replies[id].resolve(reply); await flushPromises(); };

beforeEach(async () => {
    replies = {};
    writes = [];
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.apiRequest.mockReset().mockImplementation((method, url, body) => {
        return new Promise((resolve, reject) => {
            if (method === 'get') replies[url.split('/').pop()] = { resolve, reject };
            else writes.push({ url, body, resolve });
        });
    });
    wrapper = shallowMount(PageDocument, { props: { pageId: 'a' } });
    await answer('a', doc('a'));
});
afterEach(() => { wrapper?.unmount(); vi.restoreAllMocks(); });

describe('opening another doc in the same view', () => {
    it('closes the first doc at once and shows the second when it arrives', async () => {
        expect(shownTitle()).toBe('Doc a');
        await wrapper.setProps({ pageId: 'b' });
        expect(shownTitle()).toBe('');
        await answer('b', doc('b'));
        expect(shownTitle()).toBe('Doc b');
    });

    it('says the doc could not be opened instead of leaving the first one there', async () => {
        await wrapper.setProps({ pageId: 'b' });
        replies.b.reject(new Error('429'));
        await flushPromises();
        expect(shownTitle()).toBe('');
        expect(wrapper.find('.pd__missing').exists()).toBe(true);
    });

    it('ignores an answer, or a failure, for a doc already left', async () => {
        await wrapper.setProps({ pageId: 'b' });
        await wrapper.setProps({ pageId: 'c' });
        await answer('c', doc('c'));
        await answer('b', doc('b'));
        expect(shownTitle()).toBe('Doc c');

        await wrapper.setProps({ pageId: 'd' });
        await wrapper.setProps({ pageId: 'e' });
        await answer('e', doc('e'));
        replies.d.reject(new Error('gone'));
        await flushPromises();
        expect(shownTitle()).toBe('Doc e');
    });

    it('still saves what was typed in the first doc, to the first doc', async () => {
        await wrapper.find('.pd__title').setValue('Renamed a');
        await wrapper.setProps({ pageId: 'b' });
        await flushPromises();
        expect(writes).toHaveLength(1);
        expect(writes[0].url).toMatch(/\/a$/);
        expect(writes[0].body).toMatchObject({ title: 'Renamed a' });
    });

    it('tells the doc tree about a new title that is saved after its doc was left', async () => {
        await wrapper.find('.pd__title').setValue('Renamed a');
        await wrapper.setProps({ pageId: 'b' });
        await flushPromises();
        writes[0].resolve(doc('a', { title: 'Renamed a' }));
        await flushPromises();
        expect(wrapper.emitted('saved')).toEqual([[expect.objectContaining({ _id: 'a', title: 'Renamed a' })]]);
        expect(shownTitle()).toBe('');
    });

    it('never sends text written against an older doc as if it were current, and still asks on the next opening', async () => {
        localStorage.setItem(unsavedKeyOf('b'), JSON.stringify({ title: 'Doc b', html: '<p>mine</p>', blocks: { blocks: [] }, base: 'older' }));
        await wrapper.setProps({ pageId: 'b' });
        await answer('b', doc('b', { editedAt: 'newer' }));
        expect(wrapper.find('.pd__banner').exists()).toBe(true);

        await wrapper.setProps({ pageId: 'c' });
        await flushPromises();
        expect(writes.map(({ body }) => body.baseEditedAt)).not.toContain('newer');
        expect(readUnsaved('b')).toMatchObject({ html: '<p>mine</p>', base: 'older' });

        await wrapper.setProps({ pageId: 'b' });
        await answer('b', doc('b', { editedAt: 'newer' }));
        expect(wrapper.find('.pd__banner').exists()).toBe(true);
    });

    it.each([
        ['a property', (view) => view.find('.pd__props .ah-check').setValue(false)],
        ['a review', (view) => view.find('.pd__review .ah-btn').trigger('click')],
    ])('keeps the second doc when %s of the first is saved late', async (_name, change) => {
        await wrapper.setProps({ pageId: 'b' });
        await answer('b', doc('b', { isWiki: true, reviewState: 'verified' }));
        await change(wrapper);
        await wrapper.setProps({ pageId: 'c' });
        await answer('c', doc('c'));
        writes[0].resolve(doc('b', { isWiki: true }));
        await flushPromises();
        expect(wrapper.emitted('saved')).toEqual([[expect.objectContaining({ _id: 'b' })]]);

        await wrapper.find('.pd__title').setValue('Renamed c');
        await wrapper.find('.pd').trigger('focusout', { relatedTarget: null });
        await flushPromises();
        expect(writes).toHaveLength(2);
        expect(writes[1].url).toMatch(/\/c$/);
    });
});

describe('the header above the doc', () => {
    it('drops the name of the doc that was left', async () => {
        wrapper.unmount();
        wrapper = shallowMount(PageEditorView);
        wrapper.findComponent(PageDocument).vm.$emit('loaded', { _id: 'a', title: 'Doc a' });
        await flushPromises();
        expect(wrapper.find('.pev__crumb-title').text()).toBe('Doc a');
        live.params = { cid: 'c1', pageId: 'b' };
        await flushPromises();
        expect(wrapper.find('.pev__crumb-title').text()).not.toBe('Doc a');
        wrapper.findComponent(PageDocument).vm.$emit('saved', { _id: 'a', title: 'Renamed a' });
        await flushPromises();
        expect(wrapper.find('.pev__crumb-title').text()).not.toBe('Renamed a');
        wrapper.findComponent(PageDocument).vm.$emit('loaded', { _id: 'b', title: 'Doc b' });
        await flushPromises();
        expect(wrapper.find('.pev__crumb-title').text()).toBe('Doc b');
        live.params = { cid: 'c1', pageId: 'a' };
    });
});
