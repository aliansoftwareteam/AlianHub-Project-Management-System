<template>
    <template v-if="tree.isExpanded(parent._id)">
        <template v-for="sub in tree.childrenOf(parent)" :key="sub._id">
            <TableRow
                :data="sub"
                :depth="depth"
                :parent="parent"
                :selected="tree.isSelected(sub._id)"
                :can-select="tree.canSelect.value"
                :expanded="tree.isExpanded(sub._id)"
                :has-subtasks="tree.hasChildren(sub)"
                :progress="tree.progressFor(sub)"
                @open="tree.open(sub)"
                @select="tree.select"
                @toggle-subtasks="tree.toggle(sub)"
            />
            <TableSubtaskRows v-if="depth < MAX_DEPTH" :parent="sub" :depth="depth + 1" />
        </template>
        <div v-if="tree.leftOf(parent)" role="row" class="tv2__more" :style="{ '--tv2-depth': depth }">
            <div role="cell">
                <LoadMoreSubtasks :left="tree.leftOf(parent)" :load="() => tree.loadMore(parent)" />
            </div>
        </div>
    </template>
</template>

<script setup>
import { inject } from "vue";
import { MAX_DEPTH } from "@taskTreeRules";
import LoadMoreSubtasks from "@/components/atom/LoadMoreSubtasks/LoadMoreSubtasks.vue";
import TableRow from "./TableRow.vue";

defineOptions({ name: "TableSubtaskRows" });

defineProps({
    parent: { type: Object, required: true },
    depth: { type: Number, default: 1 }
});

const tree = inject("tableGroupTree");
</script>
