<template>
    <span v-if="lane.person" class="ah-avatar ah-avatar--sm" aria-hidden="true">
        <AvatarImage :src="lane.image">{{ lane.name.charAt(0).toUpperCase() }}</AvatarImage>
    </span>
    <span v-else-if="lane.color" class="kanban-lane__dot" :style="{ background: lane.color }" aria-hidden="true"></span>
    <template v-else-if="lane.icon">
        <img v-if="isBundledPriorityImage(lane.icon)" :src="companyPrioritiesIcons(lane.value)?.statusImage" alt="" class="kanban-lane__icon" />
        <WasabiImage v-else class="kanban-lane__icon" :data="{ url: lane.icon }" />
    </template>
</template>

<script setup>
import AvatarImage from "@/components/atom/AvatarImage/AvatarImage.vue";
import "@/views/Projects/Kanban/kanban-lanes.css";
import WasabiImage from "@/components/atom/WasabiIamgeCompp/WasabiIamgeCompp.vue";
import { companyPrioritiesIcons, isBundledPriorityImage } from "@/composable/commonFunction";

defineProps({ lane: { type: Object, required: true } });
</script>
