<template>
    <div class="imt-tool">
        <SegmentedChoice v-model="direction" :options="directions" test="b64-direction" />
        <template v-if="direction === 'encode'">
            <ImagePicker v-if="!encoded" :error="encodeError" @files="(files) => encode(files[0])" />
            <template v-else>
                <FileBar :file="encoded.file" @clear="encoded = null" />
                <p class="imt-stats">{{ $t('ImageTools.base64_length', { size: formatBytes(encoded.dataUrl.length) }) }}</p>
                <p v-if="encoded.dataUrl.length > LARGE" class="imt-note">{{ $t('ImageTools.base64_large') }}</p>
                <OutputBox :value="encoded.dataUrl" :label="$t('ImageTools.data_url')" :filename="`${baseName(encoded.file.name)}.txt`" :rows="5" />
                <OutputBox :value="encoded.base64" :label="$t('ImageTools.base64_only')" :rows="4" />
                <OutputBox :value="encoded.html" :label="$t('ImageTools.html_tag')" :rows="3" />
                <OutputBox :value="encoded.css" :label="$t('ImageTools.css_rule')" :rows="3" />
            </template>
        </template>
        <template v-else>
            <label class="imt-field">
                <span class="imt-label">{{ $t('ImageTools.paste_base64') }}</span>
                <textarea v-model="input" class="ah-input imt-text imt-mono" rows="8" :placeholder="$t('ImageTools.paste_base64_placeholder')" data-test="b64-input"></textarea>
            </label>
            <p v-if="decodeError" class="imt-error" role="alert" data-test="b64-error">{{ $t(`ImageTools.b64_${decodeError}`) }}</p>
            <div v-if="decoded" class="imt-split">
                <div class="imt-panel">
                    <p class="imt-stats">
                        <span>{{ $t('ImageTools.meta_type') }}: <strong>{{ decoded.mime }}</strong></span>
                        <span>{{ $t('ImageTools.meta_size') }}: <strong>{{ formatBytes(decoded.bytes.length) }}</strong></span>
                        <span v-if="decoded.width">{{ $t('ImageTools.dimensions', { width: decoded.width, height: decoded.height }) }}</span>
                    </p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" @click="download">{{ $t('ToolApps.download') }}</button>
                    </div>
                </div>
                <div class="imt-stage">
                    <img :src="decodedSrc" :alt="$t('ImageTools.preview')" @load="onDecodedLoad" />
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox, formatBytes } from '../../shared';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import SegmentedChoice from '../components/SegmentedChoice.vue';
import { useObjectUrl } from '../lib/useImage';
import { readBytes, ImageToolError } from '../lib/canvas';
import { bytesToBase64, parseImageText, toDataUrl } from '../lib/base64';
import { baseName, extFor, sniffMime } from '../lib/formats';

const LARGE = 2 * 1024 * 1024;
const MAX_INPUT = 20 * 1024 * 1024;
const emit = defineEmits(['done']);
const { t } = useI18n();
const { url: decodedSrc, set: setDecoded } = useObjectUrl();

const directions = computed(() => [{ value: 'encode', label: t('ImageTools.image_to_base64') }, { value: 'decode', label: t('ImageTools.base64_to_image') }]);
const direction = ref('encode');
const encoded = shallowRef(null);
const encodeError = shallowRef(null);
const input = ref('');
const decoded = shallowRef(null);
const decodeError = ref('');

async function encode(file) {
    encodeError.value = null;
    if (file.size > MAX_INPUT) { encodeError.value = new ImageToolError('file_too_big'); return; }
    const bytes = await readBytes(file);
    const mime = sniffMime(bytes) || file.type;
    if (!mime.startsWith('image/')) { encodeError.value = new ImageToolError('unreadable'); return; }
    const base64 = bytesToBase64(bytes);
    const dataUrl = toDataUrl(mime, base64);
    encoded.value = { file, base64, dataUrl, html: `<img src="${dataUrl}" alt="">`, css: `background-image: url("${dataUrl}");` };
}

watch(input, (text) => {
    decoded.value = null;
    decodeError.value = '';
    setDecoded(null);
    if (!text.trim()) return;
    if (text.length > MAX_INPUT * 1.4) { decodeError.value = 'too_long'; return; }
    try {
        const { mime, bytes } = parseImageText(text);
        decoded.value = { mime, bytes, width: 0, height: 0 };
        setDecoded(new Blob([bytes], { type: mime }));
    } catch (e) {
        decodeError.value = ['bad_base64', 'not_base64', 'not_image'].includes(e.message) ? e.message : 'bad_base64';
    }
});

function onDecodedLoad(event) {
    decoded.value = { ...decoded.value, width: event.target.naturalWidth, height: event.target.naturalHeight };
}

function download() {
    const { mime, bytes } = decoded.value;
    emit('done', { data: new Blob([bytes], { type: mime }), filename: `image.${extFor(mime)}`, type: mime });
}
</script>

<style scoped>
.ah-input.imt-mono { font-family: var(--font-mono); font-size: 12px; }
</style>
