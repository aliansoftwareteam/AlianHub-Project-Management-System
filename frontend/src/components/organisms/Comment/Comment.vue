<template>
    <div>
        <div v-if="showDay" class="position-re comment-bg-gray my-1 w-100 show__day">
            <span class="position-ab px-1 border-radius-5-px cursor-default show__day-format">{{convertDateFormat(message.createdAt)}}</span>
        </div>
        <div v-if="showUnread" class="d-flex justify-content-center w-100 mt-10px">
            <span class="border-radius-10-px cursor-default text-center unread__message-text comment-bg-lightgreen py-10px">{{showUnread}} {{$t('Comments.unread_message')}}</span>
        </div>
        <div class="message d-flex align-items-center mt-1" :style="{marginTop: (!showMessageTime ? '5px' : '')}" :class="{'right-message': message.sent, 'justify-content-between': !message.sent}">
            <div class="d-flex" :style="{paddingLeft: (!message.sent && !showUser ? '35px' : '')}">
                <span
                    v-if="!message.sent && showUser && agentAuthor"
                    class="ah-avatar ah-avatar--agent message__profile-image message__agent-avatar mr-10px"
                    :title="authorName"
                    aria-hidden="true"
                >◉</span>
                <span
                    v-else-if="!message.sent && showUser && automationAuthor"
                    class="ah-avatar ah-avatar--automation message__profile-image message__agent-avatar mr-10px"
                    :title="authorName"
                    aria-hidden="true"
                >⚙</span>
                <UserProfile decorative
                    v-else-if="!message.sent && showUser"
                    :showDot="false"
                    class="cursor-pointer profile-image message__profile-image mr-10px"
                    :data="{
                        id: message.userId,
                        title: getUser(message.userId).Employee_Name,
                        image: getUser(message.userId).Employee_profileImageURL
                    }"
                    width="30px"
                    :thumbnail="'30x30'"
                />
                <div>
                    <div class="cursor-default mb-5px" :class="{'text-right': message.sent, 'text-left': !message.sent}">
                        <span v-if="showUser" class="comment-font-size-14 comment-font-weight-700 mr-5px comment-color63 show__user">
                            {{!message.sent ? authorName : ''}}
                        </span>
                        <span v-if="showUser && !message.sent && agentAuthor" class="ah-chip ah-chip--agent ah-chip--mono mr-5px">{{ $t('Comments.agent_tag') }}</span>
                        <span v-else-if="showUser && !message.sent && automationAuthor" class="ah-chip ah-chip--automation ah-chip--mono mr-5px">{{ $t('Comments.automation_tag') }}</span>
                        <SimulatedChip v-if="showUser && !message.sent && agentAuthor && message.simulated" class="mr-5px" />
                        <span class="comment-font-size-12 font-weight-300 comment-gray text-lowercase show" v-if="showMessageTime">
                            {{getDateType(new Date(message.createdAt).getTime())}}
                        </span>
                    </div>
                    <div class="d-flex position-re" :class="{'justify-content-end': message.sent}">
                        <span v-if="!message.isDeleted && message.sent && wasEdited(message)" class="comment-font-size-10">({{$t('Comments.edited')}})</span>
                        <div :id="message._id" class="border-radius-10-px p-10px message_id-sent" :class="{'comment-bg-white': !message.sent, 'comment-bg-light-blue': message.sent}" :style="`${message.type !== 'text' || message.type !== 'link' ? 'width: auto;' : ''}`">
                            <template v-if="message.isDeleted">
                                <pre class="comment-red comment-font-italic" v-html="message.userId === userId ? $t('Comments.You_deleted_this_message') : $t('Comments.This_message_is_deleted')"/>
                            </template>
                            <template v-else>
                                <Spinner
                                    :isSpinner="message?.isSending !== undefined && message?.isSending?.length > 0"
                                />
                                <template v-if="message.type === 'image'">
                                    <div class="d-flex flex-column" @click.prevent="previewImageFun()">
                                        <ImageIcon
                                            v-if="message.mediaURL?.includes('http')"
                                            :src="message.mediaURL"
                                            :alt="message.mediaOriginalName"
                                            :extension="message.mediaOriginalName?.split('.').pop()"
                                            class="comment-media comment__image" />
                                        <WasabiImageComp v-else
                                            :data="{url: message.mediaURL,title: message.mediaOriginalName, filename: message.mediaOriginalNamem, extension: message.mediaOriginalName?.split('.').pop()}"
                                            @downloadUrl="handleDownloadUrl" class="comment-media comment__image" />
                                    </div>
                                </template>

                                <template v-else-if="message.type === 'audio'">
                                    <div class="d-flex flex-column">
                                        <WasabiAudioComp :id="`audio_${message._id}`" @downloadUrl="handleDownloadUrl"
                                            :data="message.mediaURL"
                                            @play="pauseOthers(message.type, `audio_${message._id}`)" />
                                    </div>
                                </template>

                                <template v-else-if="message.type === 'video'">
                                    <div class="d-flex flex-column" @click.prevent="previewImageFun()">
                                        <WasabiVideoComp @downloadUrl="handleDownloadUrl" :id="`video_${message._id}`"
                                            :data="message.mediaURL" class="comment-media video_controls"
                                            @play="pauseOthers(message.type, `video_${message._id}`)" />
                                    </div>
                                </template>

                                <template v-else-if="message.type !== 'text' && message.type !== 'link'">
                                    <div class="d-flex flex-column" @click.prevent="previewImageFun()">
                                        <ImageIcon v-if="message.mediaURL?.includes('http')" :src="message.mediaURL" :extension="message.mediaName?.split('.').pop()" :alt="message.mediaName" class="comment-media"/>
                                        <WasabiImageComp
                                            v-else
                                            :data="{url: message.mediaURL, title: message.mediaOriginalName, filename: message.mediaOriginalNamem, extension: message.mediaOriginalName?.split('.').pop()}"
                                            class="comment-media comment__image"
                                            @downloadUrl="(eve) => {downloadurl(eve)}"
                                        />
                                    </div>
                                </template>

                                <template v-else>
                                    <template v-if="message.hasReply">
                                        <div>
                                            <div @click="$emit('highlight', message.reply)" class="d-flex align-items-center border-radius-10-px cursor-pointer p-10px mb-5px message_replay" :class="{'comment-bg-light-gray': !message.sent, 'comment-bg-fresh-air' : message.sent}">
                                                <span
                                                    v-if="replyAgentAuthor"
                                                    class="ah-avatar ah-avatar--agent message__profile-image message__agent-avatar mr-10px"
                                                    aria-hidden="true"
                                                >◉</span>
                                                <span
                                                    v-else-if="replyAutomationAuthor"
                                                    class="ah-avatar ah-avatar--automation message__profile-image message__agent-avatar mr-10px"
                                                    aria-hidden="true"
                                                >⚙</span>
                                                <UserProfile decorative
                                                    v-else
                                                    :showDot="false"
                                                    class="profile-image message__profile-image mr-10px"
                                                    :data="{
                                                        id: message.reply_userId,
                                                        title: getUser(message.reply_userId).Employee_Name,
                                                        image: getUser(message.reply_userId).Employee_profileImageURL
                                                    }"
                                                    width="30px"
                                                    :thumbnail="'30x30'"
                                                />
                                                <strong class="text-nowrap mr-5px">{{ replyAuthorName }}: </strong>
                                                <pre
                                                    class="text-ellipsis text-nowrap white__space-nowrap"
                                                    :title="['link', 'text'].includes(message.reply_type) ? commentPlainText(message?.reply_message) : message?.reply_mediaOriginalName"
                                                    v-html="commentHtml(['link', 'text'].includes(message.reply_type) ? message?.reply_message : message?.reply_mediaOriginalName, { links: true })"
                                                />
                                            </div>
                                            <pre
                                                :class="{'para-overflow': message.overflow && !showMore, 'message__agent-body': agentAuthor}"
                                                v-html="bodyHtml"
                                            />
                                            <div v-if="message.overflow" class="text-center cursor-pointer border-top mt-10px pt-5px text-center" @click="showMore = !showMore">
                                                <span>{{$t('Permissions.Read')}} {{showMore ? $t('Comments.less') : $t('Comments.more')}}</span>
                                            </div>
                                        </div>
                                    </template>
                                    <template v-else>
                                        <pre
                                            :class="{'para-overflow': message.overflow && !showMore, 'message__agent-body': agentAuthor}"
                                            v-html="bodyHtml"
                                        />
                                        <div v-if="message.overflow" class="text-center cursor-pointer border-top mt-10px pt-5px text-center" @click="showMore = !showMore">
                                            <span>{{$t('Permissions.Read')}} {{showMore ? $t('Comments.less') : $t('Comments.more')}}</span>
                                        </div>
                                    </template>
                                </template>
                            </template>
                        </div>
                        <span v-if="!message.isDeleted && !message.sent && wasEdited(message)" class="comment-font-size-10">({{$t('Comments.edited')}})</span>
                        <ReactionBar
                            v-if="!message.isDeleted"
                            :reactions="localReactions"
                            compact
                            class="mt-5px"
                            @toggle="(emoji) => toggleCommentReaction(emoji)"
                        />
                    </div>
                    <slot name="thread" />
                </div>
            </div>
            <DropDown mode="menu" themed v-if="showOptions && !message?.isDeleted" class="align-self-start"  :bodyClass="{'comments__message--dropdown' : true}">
                <template #button>
                    <img :src="verticalDots" :alt="$t('Comments.message_actions')" class="cursor-pointer ml-10px" :class="[showMessageTime ? 'mt-30px' : 'mt-10px']">
                </template>
                <template #options>
                    <template v-if="!message.isDeleted">
                        <DropDownOption v-if="message.sent && (message.type === 'text' || message.type === 'link') && new Date(message.createdAt).setSeconds(0, 0) > (new Date().setSeconds(0, 0) - 360000)" @click="$emit('edit', JSON.parse(JSON.stringify(message)))">
                            {{$t('Comments.edit')}}
                        </DropDownOption>
                        <DropDownOption v-if="!mainChat && (message.type === 'text' || message.type === 'link')" @click="$emit('createTask', message)">
                            {{$t('Comments.create_task')}}
                        </DropDownOption>
                        <DropDownOption v-if="!mainChat && (message.type === 'text' || message.type === 'link')" @click="$emit('addCheckList', message)">
                            {{ $t('Comments.add_to_checklist') }}
                        </DropDownOption>
                        <DropDownOption v-if="message.type === 'text' || message.type === 'link'" @click="$emit('copy', message)">
                            {{$t('Comments.copy_message')  }}
                        </DropDownOption>
                        <DropDownOption v-if="message.sent || message.userId === userId" @click="$emit('delete', message)">
                            {{$t('Projects.delete')}}
                        </DropDownOption>
                        <DropDownOption @click="$emit('reply', message)">
                            {{$t('Comments.reply')}}
                        </DropDownOption>
                        <DropDownOption v-if="mainChat" @click="$emit('pin', message)">
                            {{!message?.pinnedMessage ? $t('Projects.pin') : $t('Projects.unpin')}} {{$t('Comments.message')}}
                        </DropDownOption>
                    </template>
                    <DropDownOption id="mark_as_unread" @click="showUnread ? '' : $emit('markUnread', message)">
                        {{$t('Comments.mark_unread')}}
                    </DropDownOption>
                </template>
            </DropDown>
            <span v-else class="cursor-pointer ml-15px"></span>
        </div>
    </div>
</template>

<script setup>
// PACKAGES
import { computed, defineComponent, defineProps, inject, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useConvertDate, useGetterFunctions } from '@/composable';
import { useVisiblePages } from '@/composable/useVisiblePages';
import { useProvenanceActors } from '@/components/molecules/Provenance/useProvenanceActors';
import { commentHtml, commentPlainText } from '@/utils/commentHtml';
import { wasEdited } from '@/utils/commentEdited';
import { agentAuthorOf, agentReplyHtml, automationAuthorOf, pageRefIds } from '@/utils/agentComment';

// COMPONENTS
import SimulatedChip from "@/components/atom/SimulatedChip/SimulatedChip.vue"
import WasabiImageComp from "@/components/atom/WasabiIamgeCompp/WasabiIamgeCompp.vue"
import WasabiAudioComp from "@/components/atom/wasabiComps/wasabAudio.vue"
import WasabiVideoComp from "@/components/atom/wasabiComps/wasabVideo.vue"
import DropDown from '@/components/molecules/DropDown/DropDown.vue'
import DropDownOption from '@/components/molecules/DropDownOption/DropDownOption.vue'
import ImageIcon from "@/components/atom/ImageIcon/ImageIcon.vue"
import UserProfile from "@/components/atom/UserProfile/UserProfile.vue"
import Spinner from "@/components/atom/SpinnerComp/SpinnerComp.vue"
import { useProjects } from '@/composable/projects';
import ReactionBar from '@/components/atom/ReactionBar/ReactionBar.vue';
import { apiRequest } from '@/services';

import { storageHelper } from "@/composable/commonFunction";
const { handleStorageImageRequest } = storageHelper();

const {getDateType} = useProjects();

// UTILS
const {convertDateFormat} = useConvertDate();
const {getUser} = useGetterFunctions();
const userId = inject("$userId");
const companyId = inject("$companyId");
// IMAGES
const verticalDots = require("@/assets/images/svg/Forma.svg");

const emit = defineEmits(['createTask', 'copy', 'reply', 'edit', 'delete', 'markUnread', 'addCheckList', 'highlight', 'pin', 'previewImage',"downloadUrl"])

defineComponent({
    name: "Comment-Component",
    components: {
        DropDown,
        DropDownOption,
        ImageIcon,
        Spinner
    }
})

// PROPS
const props = defineProps({
    mainChat: {
        type: Boolean,
        default: false
    },
    message: {
        type: Object,
        default: () => ({})
    },
    showDay: {
        type: Boolean,
        default: false
    },
    showOptions: {
        type: Boolean,
        default: true
    },
    showUser: {
        type: Boolean,
        default: false
    },
    showMessageTime: {
        type: Boolean,
        default: false
    },
    showUnread: {
        type: Number,
        default: 0
    }
})

const showMore = ref(false);

const { t } = useI18n();
const visiblePages = useVisiblePages();
const { ensureAgents, agentName } = useProvenanceActors();

const agentAuthor = computed(() => agentAuthorOf(props.message));
const replyAgentAuthor = computed(() => agentAuthorOf({ userId: props.message?.reply_userId }));

const agentLabel = (author, row) => {
    if (author.assistant) return t('Comments.ai_assistant');
    return author.name || agentName(row) || t('Comments.an_agent');
};

const automationAuthor = computed(() => automationAuthorOf(props.message));
const replyAutomationAuthor = computed(() => automationAuthorOf({ userId: props.message?.reply_userId }));
const automationLabel = (author) => author.name || t('Comments.an_automation');

const authorName = computed(() => {
    if (agentAuthor.value) return agentLabel(agentAuthor.value, props.message);
    if (automationAuthor.value) return automationLabel(automationAuthor.value);
    return getUser(props.message.userId).Employee_Name;
});

const replyAuthorName = computed(() => {
    if (replyAgentAuthor.value) return agentLabel(replyAgentAuthor.value, {});
    if (replyAutomationAuthor.value) return automationLabel(replyAutomationAuthor.value);
    return getUser(props.message.reply_userId).Employee_Name;
});

const pageHref = (id) => `${window.location.origin}/${encodeURIComponent(String(companyId?.value || ''))}/pages/${id}`;

const bodyHtml = computed(() => {
    if (!agentAuthor.value || props.message.type !== 'text') return commentHtml(props.message.message, { links: props.message.type === 'link' });
    return agentReplyHtml(props.message.message, {
        pageOf: visiblePages.pageOf,
        pageHref,
        pageLabel: t('Comments.cited_page'),
        hiddenPageLabel: t('Comments.cited_page_hidden'),
    });
});

// Reactions render from a local copy so we never mutate the prop directly;
// socket-driven prop updates (other users reacting) re-sync it via the watch.
const localReactions = ref([...(props.message?.reactions || [])]);
watch(() => props.message?.reactions, (value) => {
    localReactions.value = [...(value || [])];
});

function toggleCommentReaction(emoji) {
    const user = getUser(userId.value);
    apiRequest('post', '/api/v2/reactions', {
        targetType: 'comment',
        targetId: props.message._id,
        emoji,
        isProjectComment: props.message.project === true,
        userData: { id: user.id, Employee_Name: user.Employee_Name },
    }).then((response) => {
        if (response.data?.status) {
            localReactions.value = response.data.data.reactions || [];
        }
    }).catch((error) => {
        console.error('ERROR in toggle comment reaction: ', error);
    });
}

// function openFileInWindow(url) {
//     window.open(url, "_blank")
// }

const downloadValue = ref("");
function downloadurl (e) {
    downloadValue.value = e;
}

function pauseOthers(type, id) {
    let items = Array.from(document.getElementsByTagName(`${type}`))

    items.forEach((item) => {
        if(!item.id || item.id !== id) {
            item.pause();
        }
    })
}

function previewImageFun() {
    let previewData = {
        title: props.message.mediaOriginalName,
        filename: props.message.mediaOriginalName,
        extension: props.message.mediaOriginalName?.split(".").pop(),
        type: props.message.type,   
        url: downloadValue.value ? downloadValue.value : props.message.mediaURL,
        downloadUrl: downloadValue.value ? downloadValue.value : props.message.mediaURL,
    }
    emit('previewImage', previewData);
}


async function processUrl(message) {
    if (message.type !== "video" || message.type !== "audio" || message.type !== "image") {
        let properUrl = message.downloadURL || message.mediaURL;

        // AHE-3834 — text/link messages carry no media URL. Without this guard
        // `properUrl.includes` threw (undefined) or, when mediaURL was an empty
        // string, fired a pointless storage request for every text message.
        if (!properUrl) return;

        if (!properUrl.includes("http")) {

            try {
                const fetchedUrl = await handleStorageImageRequest({
                    companyId: companyId.value,
                    data:  { url: properUrl },
                    isCache: true,
                });
                if (fetchedUrl) {
                    properUrl = fetchedUrl.url;
                } else {
                    console.error("getStorageImage returned an invalid response:", fetchedUrl);
                }
            } catch (error) {
                console.error(`Error fetching URL for ${message.mediaOriginalName}:`, error);
                return;
            }
        }

        handleDownloadUrl(properUrl);
    }
}

function handleDownloadUrl(url) {
    emit("downloadUrl", {url,id: props.message._id});
}

onMounted(async () => {
    if (agentAuthor.value && pageRefIds(props.message.message).length) visiblePages.ensure();
    if (agentAuthor.value && !agentAuthor.value.name && props.message.agentId) ensureAgents();
    await processUrl(props.message);
});
</script>

<style scoped>
@import './style.css';
/* Agent replies are rendered markdown, so the block elements set the spacing, not the source newlines. */
.message pre.message__agent-body {
    white-space: normal;
}
.message__agent-body :deep(p),
.message__agent-body :deep(ul),
.message__agent-body :deep(ol) {
    margin: 0 0 6px;
}
.message__agent-body :deep(ul),
.message__agent-body :deep(ol) {
    padding-left: 20px;
}
.message__agent-body :deep(li[data-checked="false"]) {
    list-style-type: "\2610\00a0";
}
.message__agent-body :deep(li[data-checked="true"]) {
    list-style-type: "\2611\00a0";
}
.message__agent-body :deep(.comment-cite--hidden) {
    font-style: italic;
    opacity: 0.7;
}
@media(min-width:1300px){
    .message_replay{
    max-width: 460px;
}
}
@media(min-width:1440px){
    .message_replay{
    max-width: 590px;
}
}
@media(min-width:1640px){
    .message_replay{
    max-width: 840px;
}
}


</style>

<style scoped>
.comment-gray {
    color: var(--ink-2);
}
.comment-red {
    color: var(--danger-ink);
}
.comment-color63 {
    color: var(--ink);
}
.comment-bg-white {
    background-color: var(--surface);
}
.comment-bg-light-blue {
    background-color: var(--brand-tint);
}
.comment-bg-fresh-air {
    background-color: var(--brand-tint);
}
.comment-bg-gray {
    background-color: var(--fill);
}
.comment-bg-light-gray {
    background-color: var(--surface-2);
}
.comment-bg-lightgreen {
    background-color: var(--ok-bg);
}
.comment-font-italic {
    font-style: italic;
}
.comment-font-weight-700 {
    font-weight: 700 !important;
}
.comment-font-size-10 {
    font-size: 10px;
}
.comment-font-size-12 {
    font-size: 12px;
}
.comment-font-size-14 {
    font-size: 14px;
}
</style>
