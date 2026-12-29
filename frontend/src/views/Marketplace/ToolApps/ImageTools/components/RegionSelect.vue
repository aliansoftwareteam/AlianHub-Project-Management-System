<template>
    <div
        ref="box"
        class="irs"
        :class="{ 'irs--single': !multiple }"
        data-test="region-select"
        @pointerdown="startDraw"
    >
        <img :src="src" class="irs-img" draggable="false" :alt="$t('ImageTools.preview')" />
        <div
            v-for="(rect, i) in modelValue"
            :key="i"
            class="irs-rect"
            :class="{ 'irs-rect--circle': circle }"
            :style="placeOf(rect)"
            @pointerdown.stop="startMove(i, $event)"
        >
            <span class="irs-handle" @pointerdown.stop="startResize(i, $event)"></span>
            <button
                v-if="multiple"
                type="button"
                class="irs-remove"
                :aria-label="$t('ImageTools.remove_area')"
                :title="$t('ImageTools.remove_area')"
                @pointerdown.stop
                @click="remove(i)"
            >×</button>
        </div>
    </div>
</template>

<script setup>
import { ref, onBeforeUnmount } from 'vue';
import { clampRect } from '../lib/geometry';

const props = defineProps({
    src: { type: String, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    modelValue: { type: Array, default: () => [] },
    multiple: { type: Boolean, default: false },
    ratio: { type: Number, default: 0 },
    circle: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue']);

const box = ref(null);
let drag = null;

const placeOf = (rect) => ({
    left: `${(rect.x / props.width) * 100}%`,
    top: `${(rect.y / props.height) * 100}%`,
    width: `${(rect.w / props.width) * 100}%`,
    height: `${(rect.h / props.height) * 100}%`,
});

function pointOf(event) {
    const bounds = box.value.getBoundingClientRect();
    return {
        x: Math.min(props.width, Math.max(0, ((event.clientX - bounds.left) / bounds.width) * props.width)),
        y: Math.min(props.height, Math.max(0, ((event.clientY - bounds.top) / bounds.height) * props.height)),
    };
}

function fromCorner(anchor, point) {
    let w = Math.abs(point.x - anchor.x);
    let h = Math.abs(point.y - anchor.y);
    if (props.ratio) {
        if (w / h > props.ratio) w = h * props.ratio; else h = w / props.ratio;
        w = Math.min(w, point.x >= anchor.x ? props.width - anchor.x : anchor.x);
        h = Math.min(h, point.y >= anchor.y ? props.height - anchor.y : anchor.y);
        if (w / h > props.ratio) w = h * props.ratio; else h = w / props.ratio;
    }
    return { x: point.x >= anchor.x ? anchor.x : anchor.x - w, y: point.y >= anchor.y ? anchor.y : anchor.y - h, w, h };
}

function update(index, rect) {
    const next = props.modelValue.slice();
    next[index] = rect;
    emit('update:modelValue', next);
}

function begin(event, state) {
    drag = { ...state, before: props.modelValue.slice() };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    event.preventDefault();
}

function startDraw(event) {
    if (event.button !== 0) return;
    const anchor = pointOf(event);
    const rect = { x: anchor.x, y: anchor.y, w: 0, h: 0 };
    const next = props.multiple ? [...props.modelValue, rect] : [rect];
    emit('update:modelValue', next);
    begin(event, { kind: 'draw', index: next.length - 1, anchor });
}

function startMove(index, event) {
    begin(event, { kind: 'move', index, start: pointOf(event), origin: { ...props.modelValue[index] } });
}

function startResize(index, event) {
    const rect = props.modelValue[index];
    begin(event, { kind: 'draw', index, anchor: { x: rect.x, y: rect.y } });
}

function onMove(event) {
    if (!drag) return;
    const point = pointOf(event);
    if (drag.kind === 'move') {
        const { origin, start } = drag;
        update(drag.index, clampRect({ ...origin, x: origin.x + point.x - start.x, y: origin.y + point.y - start.y }, props.width, props.height));
    } else {
        update(drag.index, fromCorner(drag.anchor, point));
    }
}

function onUp() {
    if (!drag) return;
    const rect = props.modelValue[drag.index];
    const tooSmall = !rect || rect.w < 3 || rect.h < 3;
    if (tooSmall && drag.kind === 'draw') emit('update:modelValue', props.multiple ? props.modelValue.filter((_, i) => i !== drag.index) : drag.before);
    else if (rect) update(drag.index, clampRect(rect, props.width, props.height));
    stop();
}

function remove(index) {
    emit('update:modelValue', props.modelValue.filter((_, i) => i !== index));
}

function stop() {
    drag = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
}

onBeforeUnmount(stop);
</script>

<style scoped>
.irs { position: relative; display: inline-block; max-width: 100%; touch-action: none; user-select: none; cursor: crosshair; overflow: hidden; line-height: 0; }
.irs-img { display: block; max-width: 100%; max-height: 60vh; pointer-events: none; }
.irs-rect { position: absolute; border: 2px dashed var(--brand); background: var(--brand-tint); cursor: move; box-sizing: border-box; }
.irs--single .irs-rect { background: none; box-shadow: 0 0 0 9999px var(--scrim); }
.irs-rect--circle { border-radius: 50%; }
.irs-handle { position: absolute; right: -7px; bottom: -7px; width: 14px; height: 14px; border-radius: 3px; background: var(--brand); border: 2px solid var(--surface); cursor: nwse-resize; }
.irs-remove {
    position: absolute; top: -10px; right: -10px; width: 20px; height: 20px; border-radius: 50%;
    border: none; background: var(--danger); color: var(--on-danger); font-size: 14px; line-height: 20px; cursor: pointer; padding: 0;
}
</style>
