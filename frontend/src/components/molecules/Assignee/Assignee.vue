<template>
    <div>
        <slot name="trigger" :open="openSidebar">
        <div
            class="d-flex align-items-center"
            :role="rowOpensPicker && !rowIsButton ? 'button' : null"
            :tabindex="rowOpensPicker && !rowIsButton ? 0 : null"
            :aria-label="rowOpensPicker && !rowIsButton ? $t('ProjectDetails.assignee') : null"
            :aria-haspopup="rowOpensPicker && !rowIsButton ? 'dialog' : null"
            @click.stop.prevent="!showAddUser ? addUser ? openSidebar() : '' : ''"
            @keydown.enter.self.prevent="rowOpensPicker && openSidebar()"
            @keydown.space.self.prevent="rowOpensPicker && openSidebar()"
            :id="tourId"
        >
            <component :is="rowIsButton ? 'button' : PlainPeople" v-bind="rowIsButton ? pickerButton : null">
                <UserProfile
                    v-for="user in detailedUsers.filter((x, index) => index < numOfUsers)"
                    :key="user._id"
                    :showDot="showDot"
                    class="cursor-pointer ml--5px"
                    :data="user"
                    :width="imageWidth"
                    :thumbnail="'30x30'"
                />
                <span v-if="showName && detailedUsers.length === 1" class="assignee__name" data-test="assignee-name">{{ detailedUsers[0].title }}</span>
            </component>

            <DropDown :id="'Assignee_'+makeUniqueId(6)" mode="listbox" v-if="detailedUsers.length > numOfUsers">
                <template #button>
                    <div class="d-flex align-items-center justify-content-center profile-image assignee__more text-nowrap font-weight-400 ml--5px position-re" :style="{width: imageWidth, height: imageWidth}">
                        <span aria-hidden="true">+{{detailedUsers.length - numOfUsers}}</span>
                        <span class="ah-sr-only">{{ $t('Common.more_assignees', { count: detailedUsers.length - numOfUsers }, detailedUsers.length - numOfUsers) }}</span>
                    </div>
                </template>
                <template #options>
                    <DropDownOption
                        v-for="(user, index) in detailedUsers.filter((x, index) => index >= numOfUsers).map((x) => ({label: x.title ? x.title : x.name, image: x.image, type: x.type, teamColor: x.teamColor || {}, assigneeUsersArray: x.assigneeUsersArray || []}))"
                        :key="'user'+index"
                    >   
                        <div class="d-flex align-items-center" :title="user.label">
                            <UserProfile decorative
                                :showDot="false"
                                class="cursor-pointer ml--5px"
                                :data="user"
                                :width="imageWidth"
                                :thumbnail="'30x30'"
                            />
                            <span class="ml-10px">{{ user.label }}</span>
                        </div>
                    </DropDownOption>
                </template>
            </DropDown>

            <button
                v-if="addUser && emptyLabel && !detailedUsers.length"
                type="button"
                class="assignee__add-btn assignee__empty"
                aria-haspopup="dialog"
                :aria-label="`${emptyLabel}, ${$t('Members.adduser')}`"
                :title="$t('Members.adduser')"
                @click.stop="openSidebar()"
            >{{ emptyLabel }}</button>
            <button
                v-else-if="addUser && (showAddUser || !detailedUsers.length)"
                type="button"
                class="assignee__add-btn"
                aria-haspopup="dialog"
                :aria-label="(!detailedUsers.length && buttonLabel) || $t('Members.adduser')"
                :title="$t('Members.adduser')"
                @click.stop="openSidebar()"
            >
                <img :src="addUserIcon" alt="" class="cursor-pointer add__user" :style="{marginLeft: (detailedUsers.length ? '5px' : '0px'), width: imageWidth, height: imageWidth}" />
            </button>
            <span v-if="!addUser && !detailedUsers.length" class="font-size-13">N/A</span>
        </div>
        </slot>

        <Sidebar
            themed
            :title="$t('Projects.choose_people')"
            :value="detailedUsers.map((x) => ({value: x.id, label: x.title ,id: x.id, image: x.image, isOnline: x.isOnline,designation:x.designation}))"
            v-model:visible="visible"
            :options="detailedOptions"
            :multi-select="props.multiSelect"
            :enable-search="true"
            :grouped="true"
            :listenKeys="true"
            :showClear="false"
            :zIndex="zIndexAssigne"
            @selected="selectFun"
            @itemClicked="selectFun"
            @removed="$emit('removed', $event)"
        />
    </div>
</template>
<script setup>
// PACKAGES
import { defineComponent, defineProps, defineEmits, ref, computed } from "vue";
import { useCustomComposable, useGetterFunctions } from "@/composable";
import { useStore } from 'vuex';

// COMPONENTS
import UserProfile from "@/components/atom/UserProfile/UserProfile.vue";
import Sidebar from "@/components/molecules/Sidebar/Sidebar.vue"
import DropDown from '@/components/molecules/DropDown/DropDown.vue'
import DropDownOption from '@/components/molecules/DropDownOption/DropDownOption.vue'
import { useI18n } from "vue-i18n";
import { twinNotes } from "@/utils/agentTwins";

// UTILS
const {getUser, getTeam} = useGetterFunctions();
const {makeUniqueId} = useCustomComposable();
const { getters } = useStore();

const addUserIcon = require("@/assets/images/svg/Assign_white.svg")
const {t} = useI18n()

// COMPONENT
defineComponent({
    name: 'Assignee-Component',
    components: {
        UserProfile,
        Sidebar,
        DropDown,
        DropDownOption
    }
})

const emit = defineEmits(["selected", "removed", "agent"])

// PROPS
const props = defineProps({
    showName: {
        type: Boolean,
        default: false
    },
    numOfUsers: {
        type: Number,
        default: 4
    },
    users: {
        type: Array,
        default: () => []
    },
    allowGhost: {
        type: Boolean,
        default: false
    },
    showDot: {
        type: Boolean,
        default: true
    },
    addUser: {
        type: Boolean,
        default: true
    },
    showAddUser: {
        type: Boolean,
        default: false
    },
    options: {
        type: Array,
        default: () => []
    },
    imageWidth: {
        type: String,
        default: "50px"
    },
    zIndexAssigne: {
        type: Number,
        default: 7
    },
    isDisplayTeam: {
        type: Boolean,
        default: true
    },
    multiSelect: {
        type: Boolean,
        default: true 
    },
    tourId: {
        type: String,
        default: ''
    },
    /** Shown in place of the add-person icon while nobody is assigned. */
    emptyLabel: {
        type: String,
        default: ''
    },
    /** When set, the trigger is a real button with this accessible name. */
    buttonLabel: {
        type: String,
        default: ''
    },
    /** Agents the person may start on this task: choosing one starts a run and assigns nobody. */
    agents: {
        type: Array,
        default: () => []
    }
})

const userSortArray = ref([]);
const visible = ref(false);
// Temporary team assign hide
// const isDisplayTeam = ref(props.isDisplayTeam);
const designations = computed(() => {
    return getters['settings/designations'];
});
const companyUsers = computed(() => {
    return getters['settings/companyUsers'].filter(user => (user.isDelete === false || props.allowGhost));
});

const detailedUsers = computed(() => {
        return props.users?.map((x) => {
            let user;
            let team;
            if (x.indexOf('tId_') === -1) {
                user = getUser(x);
                return {
                    id: x,
                    title: user.Employee_Name,
                    image: user?.Employee_profileImageURL || "",
                    isOnline: user.isOnline,
                    type: 'user'
                }
            } else {
                team = getTeam(x.split('tId_')[1]);
                return {
                    id: x,
                    title: team.name,
                    image: "",
                    isOnline: false,
                    type: 'team',
                    teamColor: team.teamColor,
                    assigneeUsersArray: team.assigneeUsersArray
                }
            }
    })?.filter((x) => {
        if (x.type === 'team' || (!getUser(x.id).ghostUser || props.allowGhost)) {
            return true;
        }
        return false;
    });
});
const selectedUser =  computed(() => {
    return props.options.filter(user => props.users.includes(user));
})  
const unselectedUser = computed(() => {
    return props.options.filter(user => !props.users.includes(user));
})

function selectFun(event) {
    if (event?.type === 'agent') {
        visible.value = false;
        emit('agent', event);
        return;
    }
    // The panel closes itself only on a new pick; taking the one person off must close it too.
    if (!props.multiSelect) visible.value = false;
    selectedUser.value.includes(event.id) ? emit('removed', event) : emit('selected', event)
}
// Temporary team assign hide
// const teams = computed(() => {
//     return getters["settings/teams"]
// })
const detailedOptions = computed(() => {
    let res = [
        {
            label: t('Projects.assignee_user'),
            options: []
        },
    ];
    // Temporary team assign hide
    // if(isDisplayTeam.value) {
    //     res.unshift({
    //         label: t('Projects.assignee_teams'),
    //         options: []
    //     })
    // }
    userSortArray.value.forEach((x) => {
        const designationKey = companyUsers.value.filter((y) => y.userId === x.id)?.[0]?.designation;
        const designation = designations.value?.filter((x) => x.key === designationKey)[0]?.name;
        x.designation = designation;
        res.forEach((group) => {
            group.options.push(x);
        })

        // Temporary team assign hide
        // res[isDisplayTeam.value ? 1: 0].options.push(x);
    })
    if (props.agents.length) {
        const noteOf = twinNotes(props.agents.filter((agent) => !agent.connected));
        res.push({
            label: t('TaskPanel.agents_group'),
            options: props.agents.map((agent) => ({
                id: `agent_${agent._id}`,
                value: `agent_${agent._id}`,
                label: agent.connected ? t('TaskPanel.my_ai', { name: agent.name }) : agent.name,
                image: '',
                type: 'agent',
                agentId: agent._id,
                ...(agent.connected ? { connected: true, ownerId: agent.ownerId, shownAs: agent.shownAs } : {}),
                ...(!agent.connected && noteOf(agent) ? { designation: noteOf(agent) } : {}),
                tag: t('TaskPanel.agent_tag'),
                teamColor: { color: '#fff', bgColor: 'var(--agent)' }
            }))
        });
    }
    // Temporary team assign hide
    // if (isDisplayTeam.value) {
    //     res[0].options = teams.value.filter((tf) => unselectedUser.value.indexOf('tId_'+tf._id) !== -1 || selectedUser.value.indexOf('tId_'+tf._id) !== -1).map((tRow) => ({
    //         teamColor: tRow.teamColor,
    //         assigneeUsersArray: tRow.assigneeUsersArray,
    //         id: 'tId_'+tRow._id,
    //         value: 'tId_'+tRow._id,
    //         label: tRow.name,
    //         image: "",
    //         designation: "",
    //         type: 'team'
    //     }))
    // }
    return res;
});

const rowOpensPicker = computed(() => props.addUser && !props.showAddUser && detailedUsers.value.length > 0);
const rowIsButton = computed(() => rowOpensPicker.value && Boolean(props.buttonLabel));
const PlainPeople = (_, { slots }) => slots.default();
/* Holds the people only: "+N" opens a menu of its own, and a button may not contain another. */
const pickerButton = computed(() => ({
    type: 'button',
    class: 'd-flex align-items-center assignee__row-btn',
    'aria-label': props.buttonLabel,
    'aria-haspopup': 'dialog',
    onClick: (event) => { event.stopPropagation(); openSidebar(); }
}));

function openSidebar () {
    visible.value = true;
    let selectedUserArray = [];
    let unselectedUserArray = [];
    selectedUser.value.forEach((x) =>{
        const user = getUser(x);
        // props.allowGhost is used to allow ghost user only in the selection list to make it available for deselection
        if((props.allowGhost || user.Employee_Name !== "Ghost User") && companyUsers.value.some(y => y.userId === x)) {
            selectedUserArray.push({
                id: x,
                value: x,
                label: user.Employee_Name,
                image: user.Employee_profileImageURL,
                type: 'user'
            })
        }
    });
    selectedUserArray.sort((a, b) => a.label?.trim()?.toLowerCase() > b.label?.trim()?.toLowerCase() ? 1 : -1);
    unselectedUser.value.forEach((x) => {
        const user = getUser(x);
        if(user.Employee_Name !== "Ghost User" && companyUsers.value?.filter((x) => x.isDelete === false)?.some(y => y.userId === x)) {
            unselectedUserArray.push({
                id: x,
                value: x,
                label: user.Employee_Name,
                image: user.Employee_profileImageURL,
                type: 'user'
            })
        }
    });
    unselectedUserArray.sort((a, b) => a.label?.trim()?.toLowerCase() > b.label?.trim()?.toLowerCase() ? 1 : -1);
    let finalArray = Array.from(new Set([...selectedUserArray, ...unselectedUserArray]));
    userSortArray.value = finalArray;
}

</script>
<style>
.assignee__name { margin-left: var(--sp-4, 8px); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink); font: 400 var(--row-font, 12.5px) var(--font-ui); }
.share__with-assignee .profile-image{
    font-size: 8px !important;
}
.add__user{
    min-width: 25px;
}
.assignee__add-btn { display: inline-flex; padding: 0; border: 0; background: none; border-radius: 50%; cursor: pointer; }
.profile-image.assignee__more { border: 2px solid var(--brand); background: var(--surface); color: var(--ink); font-size: 12px; }
.assignee__row-btn { margin: 0; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: inherit; cursor: pointer; }
</style>