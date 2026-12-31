import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import JSZip from 'jszip';
import ToolAppShell from '@/views/Marketplace/ToolApps/shared/ToolAppShell.vue';
import FileDropZone from '@/views/Marketplace/ToolApps/shared/FileDropZone.vue';
import { matchingTools } from '@/views/Marketplace/ToolApps/shared/toolSearch';
import { acceptsFile } from '@/views/Marketplace/ToolApps/shared/fileAccept';
import { zipFiles, formatBytes } from '@/views/Marketplace/ToolApps/shared/download';
import { firstPartyAppOf, isFirstPartyApp, FIRST_PARTY_APP_IDS } from '@/views/Marketplace/firstPartyApps';

const t = (key) => key;
const global = { mocks: { $t: (key, args) => (args ? `${key} ${JSON.stringify(args)}` : key) } };

vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal()), useI18n: () => ({ t: (key) => key }) }));

const Resizer = defineComponent({ emits: ['done'], setup: (_, { emit }) => () => h('button', { class: 'resize-run', onClick: () => emit('done', { files: [] }) }, 'run') });
const TOOLS = [
    { id: 'resize', name: 'Img.resize', desc: 'Img.resize_desc', icon: '↔', category: 'edit', keywords: ['scale'], component: async () => ({ default: Resizer }) },
    { id: 'compress', name: 'Img.compress', desc: 'Img.compress_desc', icon: '📦', category: 'optimize', component: async () => ({ default: Resizer }) },
    { id: 'exif', name: 'Img.exif', desc: 'Img.exif_desc', icon: 'ℹ', category: 'unlisted', component: async () => ({ default: Resizer }) },
];
const CATEGORIES = [{ key: 'optimize', label: 'Img.cat_optimize' }, { key: 'edit', label: 'Img.cat_edit' }];

describe('tool search', () => {
    it('matches every word against name, description, id and keywords', () => {
        expect(matchingTools(TOOLS, 'scale', t).map((tool) => tool.id)).toEqual(['resize']);
        expect(matchingTools(TOOLS, 'IMG compress', t).map((tool) => tool.id)).toEqual(['compress']);
        expect(matchingTools(TOOLS, '  ', t)).toBe(TOOLS);
        expect(matchingTools(TOOLS, 'nothing', t)).toEqual([]);
    });
});

describe('file accept rules', () => {
    it('applies extensions, wildcards and exact types to dropped files', () => {
        expect(acceptsFile('', { name: 'a.bin' })).toBe(true);
        expect(acceptsFile('image/*', { name: 'a.png', type: 'image/png' })).toBe(true);
        expect(acceptsFile('image/*', { name: 'a.pdf', type: 'application/pdf' })).toBe(false);
        expect(acceptsFile('.csv, .tsv', { name: 'DATA.CSV', type: '' })).toBe(true);
        expect(acceptsFile('application/json', { name: 'a', type: 'application/json' })).toBe(true);
    });
});

describe('downloads', () => {
    it('zips files and keeps names that repeat apart', async () => {
        const zip = await JSZip.loadAsync(await zipFiles([{ name: 'a.png', data: 'x' }, { name: 'a.png', data: 'y' }, { name: 'notes', data: 'z' }, { name: 'notes', data: 'w' }]));
        expect(Object.keys(zip.files).sort()).toEqual(['a (2).png', 'a.png', 'notes', 'notes (2)']);
    });

    it('formats sizes', () => {
        expect(formatBytes(512)).toBe('512 B');
        expect(formatBytes(1536)).toBe('1.5 KB');
        expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
        expect(formatBytes(-1)).toBe('');
    });
});

describe('first-party apps', () => {
    it('maps PDF Tools and the four tool apps to their pages', () => {
        expect(FIRST_PARTY_APP_IDS).toEqual(['alianhub-pdf-tools', 'alianhub-image-tools', 'alianhub-developer-tools', 'alianhub-text-tools', 'alianhub-data-tools']);
        expect(firstPartyAppOf('alianhub-image-tools')).toBe(firstPartyAppOf('alianhub-image-tools'));
        expect(isFirstPartyApp('bug-board')).toBe(false);
        expect(isFirstPartyApp('constructor')).toBe(false);
        expect(firstPartyAppOf('bug-board')).toBeNull();
    });
});

describe('ToolAppShell', () => {
    const mountShell = (props = {}) => mount(ToolAppShell, { props: { titleKey: 'Img.title', subtitleKey: 'Img.sub', tools: TOOLS, categories: CATEGORIES, ...props }, global });

    it('groups tools by category in order, with unknown categories last', () => {
        const wrapper = mountShell();
        expect(wrapper.findAll('.tas-cat-title').map((n) => n.text())).toEqual(['Img.cat_optimize', 'Img.cat_edit', 'ToolApps.cat_other']);
        expect(wrapper.findAll('.tas-tool-card')).toHaveLength(3);
    });

    it('filters by search, and says when nothing matches', async () => {
        const wrapper = mountShell();
        await wrapper.find('[data-test="tool-search"]').setValue('scale');
        expect(wrapper.findAll('.tas-tool-card').map((n) => n.attributes('data-test'))).toEqual(['tool-card-resize']);
        await wrapper.find('[data-test="tool-search"]').setValue('zzz');
        expect(wrapper.find('[data-test="tool-search-none"]').exists()).toBe(true);
    });

    it('opens a tool and goes back to the grid', async () => {
        const wrapper = mountShell();
        await wrapper.find('[data-test="tool-card-resize"]').trigger('click');
        await flushPromises();
        expect(wrapper.find('.tas-ws-title').text()).toBe('Img.resize');
        expect(wrapper.find('.resize-run').exists()).toBe(true);
        await wrapper.find('[data-test="tool-back"]').trigger('click');
        expect(wrapper.find('[data-test="tool-card-resize"]').exists()).toBe(true);
    });

    it('shows a note instead of an empty grid before an app has tools', () => {
        const wrapper = mountShell({ tools: [] });
        expect(wrapper.find('[data-test="tool-app-empty"]').exists()).toBe(true);
        expect(wrapper.find('[data-test="tool-search"]').exists()).toBe(false);
    });
});

describe('FileDropZone', () => {
    it('keeps only accepted files, and one unless multiple', async () => {
        const wrapper = mount(FileDropZone, { props: { accept: 'image/*' }, global });
        const files = [new File(['a'], 'a.txt', { type: 'text/plain' }), new File(['b'], 'b.png', { type: 'image/png' }), new File(['c'], 'c.png', { type: 'image/png' })];
        await wrapper.trigger('drop', { dataTransfer: { files } });
        expect(wrapper.emitted('files')[0][0].map((f) => f.name)).toEqual(['b.png']);
        await wrapper.setProps({ multiple: true });
        await wrapper.trigger('drop', { dataTransfer: { files } });
        expect(wrapper.emitted('files')[1][0].map((f) => f.name)).toEqual(['b.png', 'c.png']);
        await wrapper.trigger('drop', { dataTransfer: { files: [files[0]] } });
        expect(wrapper.emitted('files')).toHaveLength(2);
    });
});

describe('tool app styles', () => {
    const root = resolve(__dirname, '../src/views/Marketplace/ToolApps');
    const sources = readdirSync(root, { recursive: true }).map(String).filter((file) => /\.(vue|css)$/.test(file))
        .map((file) => [file, readFileSync(join(root, file), 'utf8')]);
    const growing = new Set(sources.flatMap(([, source]) => [...source.matchAll(/\.ah-input\.([\w-]+) \{[^}]*\bheight: auto;/g)].map((match) => match[1])));
    const areas = sources.flatMap(([file, source]) => [...source.matchAll(/<textarea\b[^>]*?\sclass="([^"]*)"/g)].map((match) => [file, match[1]]));

    it('finds the text areas of all four apps', () => {
        expect(areas.length).toBeGreaterThan(15);
    });

    it.each(areas)('%s lets "%s" take its rows instead of the one-line input height', (file, classes) => {
        expect(classes.split(' ').some((name) => growing.has(name))).toBe(true);
    });

    it('never uses the Marketplace page classes, whose scoped styles do not load on an app page', () => {
        expect(sources.filter(([, source]) => /\bmp-btn\b/.test(source)).map(([file]) => file)).toEqual([]);
    });
});
