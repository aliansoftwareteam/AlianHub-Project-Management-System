<template>
    <div class="ddf__root">
        <draggable v-model="itemData" tag="ul" class="status_ul" @update:modelValue="$emit('update:modelValue',$event)" @change="updateItem(itemData,$event)" :item-key="makeUniqueId(5)" :group="group.name ? group.name : ''" :move="checkMove" :handle="props.from === 'task_type' ? '.drag-handle' : '.drag-image-wrapper'">
            <template #item="{ element, index }">
                <li class=" d-flex align-items-center justify-content-between position-re" :class="{ 'ddf__task-type': props.from === 'task_type' }">
                    <span class="taskInnerData"  v-if="!element.isEditable">
                        <div class="d-flex align-items-center  position-re">
                            <span v-if="props.from === 'task_type'" class="drag-handle" :title="$t('Projects.form_drag_to_reorder')">
                                <img :src="dragDots" class="drag-handle__img" alt="drag" />
                            </span>
                            <span v-else class="drag-image-wrapper position-ab" :title="$t('Projects.form_drag_to_reorder')">
                                <img :src="dragIcon" class="dragImage position-re" :style="[{verticalAlign: 'middle'}]" />
                            </span>
                        <template v-if="!element.isEditable && !isChangeColor" >
                            <TaskTypeIcon
                                :taskType="element"
                                @click="$emit('click:uploadImage'),$emit('click:ImageItem',element)"
                                class="ignore-drag project__setting-ignoredrag border-radius-2-px mr-5px cursor-pointer"
                            />
                        </template>
                        <input v-if="!element.isAddNewStatus && element.textColor" :id="`ActiveTaskStatus${index}`" type="color" v-model.trim="element.textColor" @input="element.bgColor = element.textColor+'35',emit('changeColor')" class="ignore-drag border-radius-2-px mr-8px border-0 d-inline-block p-0 cursor-pointer bg-transparent change__colorignore-drag" disabled>
                        {{ element.name }}
                        </div>    
                    </span> 
                    <input v-if="element.isEditable" class="form-control edit-input" type="text" v-model.trim="element.name" @keypress.enter.prevent="$emit('enter:updateFieldValue', element,categoryTytpe),$emit('disbaleButton',false)" @input="$emit('resetTaskTypeErr')"/>
                    <img :src="saveData" class="cursor-pointer"  v-if="element.isEditable" @click="$emit('click:updateFieldValue', element,categoryTytpe),$emit('disbaleButton',false)">
                    <img :src="deletered" class="cursor-pointer ml-10px" v-if="element.isEditable" @click="element.isEditable = false, element.name = taskTypeName,$emit('disbaleButton',false),$emit('resetTaskTypeErr')">
                    <select
                        v-if="props.from === 'task_type'"
                        class="ah-input ddf__status-shape"
                        :aria-label="$t('Projects.list_status_shape_for', { name: element.name })"
                        :value="element.statusShape === 'diamond' ? 'diamond' : 'circle'"
                        @change="$emit('change:statusShape', element.key, $event.target.value)"
                    >
                        <option value="circle">{{ $t('Projects.status_shape_circle') }}</option>
                        <option value="diamond">{{ $t('Projects.status_shape_diamond') }}</option>
                    </select>
                    <span class="taskInnerData task-dropdown" v-if="props.from === 'task_type' && itemData.length > 1">
                        <DropDown mode="menu" id="" class="status_change_dropdown" :bodyClass="{'taskstatus-dropdown' : true}" v-if="isDeletable && element.default ? false : true">
                            <template #button="{ triggerAttrs }">
                                <button type="button" class="btn-white border cursor-pointer dot-btn" v-bind="triggerAttrs">
                                    <img :src="dotcolor" :alt="$t('Templates.item_actions', { name: element.name })">
                                </button>
                            </template>
                            <template #options>
                                <DropDownOption  @click="$emit('input:deleteFieldValue',element,openSidebar)" class="mobile-delete-status">
                                    <img :src="deleteIcon" class="mr-10px"> {{$t("Templates.remove")}}
                                </DropDownOption>
                            </template>
                        </DropDown>
                    </span>
                    <span class="taskInnerData task-dropdown" v-if="!element.isEditable && element.default ? false : true && props.from !== 'task_type'">
                        <DropDown mode="menu" class="status_change_dropdown" :bodyClass="{'taskstatus-dropdown' : true}" v-if="isDeletable && element.default ? false : true">
                            <template #button="{ triggerAttrs }">
                                <button type="button" class="btn-white border cursor-pointer dot-btn" v-bind="triggerAttrs">
                                    <img :src="dotcolor" :alt="$t('Templates.item_actions', { name: element.name })">
                                </button>
                            </template>
                            <template #options>
                                <DropDownOption  @click="$emit('input:deleteFieldValue',element,openSidebar)" class="mobile-delete-status">
                                    <img :src="deleteIcon" class="mr-10px"> {{$t("Templates.remove")}}
                                </DropDownOption>
                            </template>
                        </DropDown>
                    </span>
                </li>
            </template>
        </draggable>
    </div>
</template>
<script setup>
import { ref,defineProps, defineEmits, watch, defineComponent,inject } from 'vue';
import draggable from 'vuedraggable';
import DropDown from '@/components/molecules/DropDown/DropDown.vue';
import { useCustomComposable } from "@/composable";
import TaskTypeIcon from "@/components/atom/TaskTypeIcon/TaskTypeIcon.vue";
const {makeUniqueId} = useCustomComposable();
import DropDownOption from '@/components/molecules/DropDownOption/DropDownOption.vue';
    const emit = defineEmits(["onSelect","resetTaskTypeErr","renameUpdate","disbaleButton","DraggableOption","update:modelValue","click:ImageItem","click:uploadImage", "enter:updateFieldValue", "click:updateFieldValue", "input:deleteFieldValue","changeColor","change:statusShape"]);
    defineComponent({
        name: "drag-drop-field",
        components: {
            DropDown,
            DropDownOption,
        }
    })
    const props = defineProps({
        modelValue : {
            type: Array
        },
        isChangeColor: {
            type: Boolean
        },
        isDeletable : {
            type: Boolean
        },
        group:{
            type: Object
        },
        categoryTytpe : {
            type : String
        },
        addTaskType:{
            type: Boolean
        },
        isTemplate: {
            type:Boolean
        },
        from:{
            type: String,
            default:''
        },
        useDataArray : {
            type: Array
        },
        projectData:{
            type: Object,
            default: () => ({})
        }
    })
    const taskTypeName = ref('')
    const itemData = ref(props.modelValue);
    const visible = ref(false);
    const clientWidth = inject("$clientWidth");
    const dragIcon = require("@/assets/images/svg/Swip.svg");
    const dragDots = require("@/assets/images/svg/drag_dots.svg");
    const saveData = require("@/assets/images/svg/right_tick_green.svg");
    const deletered = require("@/assets/images/svg/deletered.svg");
    const dotcolor = require("@/assets/images/svg/three_dot.svg");
    const deleteIcon = require("@/assets/images/svg/redDelete_Icon.svg");


    watch(() => props.modelValue, (newVal, oldVal) => {
        if(newVal !== oldVal) {
            itemData.value = newVal;
        }
    })
    watch([() => props.addTaskType,()=>props.isTemplate],(val)=>{
        if(val[0] === true || val[1] === true){
            itemData.value?.filter((x)=>{
                if(x.isEditable){
                    x.isEditable = false;
                }
            })
        }
    })
    function updateItem(itemData , event) {
        emit("change:DraggableOption",itemData, event, props.categoryTytpe);
    }
    watch(clientWidth, () => {
        if(clientWidth.value < 767) {
            if(visible.value) {
                visible.value = false;
            }
        }
    })

    function checkMove (e) {
       return !(e.draggedContext.element.default);
    }
</script>
<style scoped>
.taskStatusRight ul {
    padding: 0;
    margin: 0;
}
.taskStatusRight h4
{
    margin: 0;
}
.taskStatusRight ul li{
    list-style: none;
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 0px 11px 0px 23px;
    margin-bottom: 10px;
    cursor: grab !important;
}
.taskStatusRight ul li 
.taskStatusSection {
    margin-top: 2px;
}
.taskStatusRight ul li .taskInnerData {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px !important;
    line-height: 19px !important;
}

button.dot-btn {
    padding: 0;
    border: 0;
    display: flex;
    align-items: center;
}
div#expand_subtask .drop-down-menu {
    right: 15px;
}
.status_change_dropdown .drop-down-options.black .justify-content-between {
    justify-content: flex-start;
}
input.form-control.edit-input {
    margin: 1px 8px 1px 0px;
    background-color: var(--fill);
    border: 0;
}
.project__setting-ignoredrag{
    width: 15px;
    height: 15px; 
    object-fit: cover;
}
.change__colorignore-drag{
    width: 16px !important;
    height: 16px !important;
}
/* Six-dot grip is the only drag handle for task-type cards. touch-action:none lets a
   touch on the grip start the drag; the rest of the card keeps default touch-action so
   mobile users can scroll the list by dragging the card body. */
.drag-handle {
    display: inline-flex;
    align-items: center;
    flex: none;
    vertical-align: middle;
    cursor: grab;
    touch-action: none;
    margin-right: 8px;
}
.drag-handle:active { cursor: grabbing; }
.drag-handle__img { width: 9px; height: 16px; display: block; }
/* Status cards drag by their icon only (handle=.drag-image-wrapper). touch-action:none lets a
   touch on the icon start the drag; the rest of the card keeps default touch-action so mobile
   users can still scroll the list by dragging the card body. */
.drag-image-wrapper {
    cursor: grab;
    touch-action: none;
}
.drag-image-wrapper:active { cursor: grabbing; }
.ddf__task-type > .taskInnerData:first-child { min-width: 0; }
.ddf__status-shape {
    flex: none;
    width: auto;
    height: 24px;
    margin-inline-start: auto;
    margin-inline-end: var(--sp-3);
    padding-inline: var(--sp-2);
}
/* grip sits at the card start — drop the left indent that made room for the old
   absolute drag icon. */
.taskyou_need_right ul.status_ul li { padding-left: 8px; }
@media(max-width: 767px){
    input.form-control.edit-input {margin: 0px 8px 0px 0px;}
}
</style>
