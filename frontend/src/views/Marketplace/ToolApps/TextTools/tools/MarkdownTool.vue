<template>
    <div class="tt-body">
        <div class="ah-tabs" role="tablist">
            <button type="button" role="tab" class="ah-tab" :class="{ 'is-active': mode === 'md' }" :aria-selected="mode === 'md'" data-test="md-mode-md" @click="mode = 'md'">{{ $t('TextTools.md_to_html') }}</button>
            <button type="button" role="tab" class="ah-tab" :class="{ 'is-active': mode === 'html' }" :aria-selected="mode === 'html'" data-test="md-mode-html" @click="mode = 'html'">{{ $t('TextTools.html_to_md') }}</button>
        </div>

        <template v-if="mode === 'md'">
            <div class="tt-grid-2">
                <TextInput v-model="markdown" :label="$t('TextTools.md_source')" :placeholder="$t('TextTools.md_placeholder')" :rows="16" test-id="md-input" />
                <div class="tt-field">
                    <div class="tt-field-bar"><span class="tt-label">{{ $t('TextTools.md_preview') }}</span></div>
                    <!-- eslint-disable-next-line vue/no-v-html -- markdownToHtml runs DOMPurify on markdown-it output that has raw HTML off. -->
                    <div class="ttm-preview" data-test="md-preview" @click="openLink" v-html="html"></div>
                </div>
            </div>
            <OutputBox :value="html" :label="$t('TextTools.md_html_out')" filename="document.html" mime="text/html" />
        </template>

        <template v-else>
            <TextInput v-model="source" :label="$t('TextTools.html_source')" :placeholder="$t('TextTools.html_placeholder')" :rows="12" test-id="html-input" />
            <OutputBox :value="converted" :label="$t('TextTools.md_source')" filename="document.md" mime="text/markdown" />
        </template>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { OutputBox } from '../../shared';
import TextInput from '../TextInput.vue';
import { markdownToHtml, htmlToMarkdown } from '../lib/markdown';

const mode = ref('md');
const markdown = ref('');
const source = ref('');
const html = computed(() => (markdown.value ? markdownToHtml(markdown.value) : ''));
const converted = computed(() => (source.value ? htmlToMarkdown(source.value) : ''));

function openLink(event) {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    event.preventDefault();
    window.open(link.href, '_blank', 'noopener');
}
</script>

<style scoped>
.ttm-preview { min-height: 280px; max-height: 60vh; overflow: auto; padding: 12px 16px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink); font-size: 14px; line-height: 1.6; }
.ttm-preview :deep(h1), .ttm-preview :deep(h2), .ttm-preview :deep(h3) { margin: 0.8em 0 0.4em; line-height: 1.25; }
.ttm-preview :deep(p) { margin: 0 0 0.8em; }
.ttm-preview :deep(code) { font-family: var(--font-mono); font-size: 12px; background: var(--fill); padding: 1px 4px; border-radius: 3px; }
.ttm-preview :deep(pre) { background: var(--surface-2); border: 1px solid var(--hairline); padding: 10px; border-radius: 6px; overflow: auto; }
.ttm-preview :deep(pre code) { background: none; padding: 0; }
.ttm-preview :deep(blockquote) { margin: 0 0 0.8em; padding-left: 12px; border-left: 3px solid var(--border); color: var(--ink-2); }
.ttm-preview :deep(table) { border-collapse: collapse; margin-bottom: 0.8em; }
.ttm-preview :deep(th), .ttm-preview :deep(td) { border: 1px solid var(--border); padding: 4px 8px; }
.ttm-preview :deep(a) { color: var(--brand); }
.ttm-preview :deep(img) { max-width: 100%; }
</style>
