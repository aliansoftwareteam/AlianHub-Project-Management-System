<template>
    <div class="d-flex flex-row h-100 overflow-hidden project__components" v-if="(isRuleData === false ? rulePermission !== null : true) && checkPermission('project.project_list',projectData.isGlobalPermission) !== null">
        <template v-if="!loadingProjects && !isRuleData">
            <template v-if="projects?.length && projectData && !isFilterHasData">
                <template v-if="isRuleData === false ? checkPermission('task.task_list',projectData.isGlobalPermission) !== null && !projectData.isRestrict : !projectData.isRestrict">
                    <ProjectTreePanel />
                    <div class="section-right projects-bg-white position-re">
                        <ProjectHeader
                            ref="projectHeader"
                            :project="projectData"
                            :projects="projects"
                            :sprint="headerSprint"
                            :folders="headerFolders"
                            :agentSummary="agentSummary"
                            :agentsAtWork="agentWorkCountIn(projectData?._id)"
                            :agentsPaused="projectData?.agentLimits?.paused === true"
                            @show-agent-work="setAgentWorking(true)"
                            :showAiAssist="canAiAssist"
                            :showAddTask="canAddTask"
                            @select-project="selectProject({ _id: $event }, true)"
                            @ai-assist="openAiTaskCreator()"
                            @add-task="addTaskRequest++"
                        >
                            <template #title>
                                    <FavouriteStar type="project" :id="projectData?._id || ''" :name="projectData?.ProjectName || ''" />
                                    <div v-if="clientWidth > 767">
                                        <span v-if="projectData?.projectIcon && projectData?.projectIcon.type === 'color'" class="ah-letter-tile d-flex align-items-center justify-content-center ml-9px" :class="{'inital-box' : clientWidth > 767 , 'project-firtsleeter-box' : clientWidth <=767}" :style="[{'background-color': projectData?.projectIcon.data}]">{{ projectData?.ProjectName.charAt(0).toUpperCase()}}</span>
                                        <template v-else-if="projectData?.projectIcon && projectData?.projectIcon?.type === 'image'">
                                            <WasabiImage thumbnail="60x60" class="profile-sm-square mobile-projectlist-icon" v-if="!projectData.projectIcon.data.includes('http')" :data="{url: projectData.projectIcon.data, filename: projectData.projectIcon.data.split('/').pop(), extension: projectData.projectIcon.data.split('/').pop().split('.').pop()}"/>
                                            <img v-else class="profile-sm-square mobile-projectlist-icon" :src="projectData.projectIcon.data" alt=""/>
                                        </template>
                                    </div>
                                    <div class="list-text-wrapper">
                                        <div v-if="editProject" class="position-re project-titlerename-input ml-10px mr-5px" :class="{'list-type-error': projectName.error }">
                                            <input
                                                type="text"
                                                class="projects-form-control project__name-input"
                                                v-model.trim="projectName.value"
                                                :placeholder="$t('errorPage.project_name')"
                                                :maxLength="250"
                                                :minLength="3"
                                                :isOutline="false"
                                                :isDirectFocus="true"
                                                @blur="editProject = false"
                                                :style="{borderColor: !projectName.error.length ? 'var(--border)' : 'var(--danger)'}"
                                                @keypress.enter="projectName.value !== projectData?.ProjectName ? updateProjectName() : editProject = false"
                                                @keyup="checkErrors({'field':projectName,
                                                'name':projectName.name,
                                                'validations':projectName.rules,
                                                'type':projectName.type,
                                                'event':$event.event})"
                                            />
                                            <div class="projects-red position-ab z-index-1 projects-font-size-11 text-nowrap project__name-error">{{ projectName.error }}</div>
                                        </div>

                                        <div v-if="clientWidth <= 767" class="d-flex align-items-center">
                                            <div>
                                                <span v-if="projectData?.projectIcon && projectData?.projectIcon.type === 'color'" class="ah-letter-tile d-flex align-items-center justify-content-center ml-9px" :class="{'inital-box' : clientWidth > 767 , 'project-firtsleeter-box' : clientWidth <=767}" :style="[{'background-color': projectData?.projectIcon.data}]">{{ projectData?.ProjectName.charAt(0).toUpperCase()}}</span>
                                                <template v-else-if="projectData?.projectIcon && projectData?.projectIcon?.type === 'image'">
                                                    <WasabiImage thumbnail="60x60" class="vertical-middle profile-sm-square mobile-projectlist-icon" v-if="!projectData.projectIcon.data.includes('http')" :data="{url: projectData.projectIcon.data, filename: projectData.projectIcon.data.split('/').pop(), extension: projectData.projectIcon.data.split('/').pop().split('.').pop()}"/>
                                                    <img v-else class="vertical-middle profile-sm-square mobile-projectlist-icon" :src="projectData.projectIcon.data" alt=""/>
                                                </template>
                                            </div>
                                            <DropDown mode="listbox" themed id="project_avail_views" maxHeight="90vh" :title="$t('Projects.all_views')" :bodyClass="{'viewlist-mobile-dropdown' : true}">
                                                <template #button>
                                                    <div
                                                        class="d-flex align-items-center text-nowrap border-top-radius-10-px cursor-pointer h-100"
                                                        :ref="projectView"
                                                    >
                                                        <img :src="publicIcon" v-if="!projectData.isPrivateSpace" class="pr-10px vertical-middle" alt="public-folder"/>
                                                        <span class="projects-font-size-14 text-ellipsis d-inline-block project__requirement">
                                                            <span v-if="activeTab !== 'EmbedView' && projectComponentsIcons(activeTab)?.icon" class="ah-mask-icon phone-view__icon mr-5px" :style="maskOf(projectComponentsIcons(activeTab).icon)" aria-hidden="true"></span>
                                                            <img v-else-if="activeTab === 'EmbedView' && icons[selectedEmbedView?.type]" :src="icons[selectedEmbedView.type]" alt="" class="mr-5px">
                                                            {{activeTab !== 'EmbedView' ? (shownView?.title || viewLabel(shownView?.name)) : embedViewName || "N/A"}}
                                                        </span>
                                                        <img :src="listDropIcon" alt="" :style="[{marginLeft : clientWidth <=375 ? '2px' : '10px'}]"/>
                                                    </div>
                                                </template>
                                                <template #options>
                                                    <DropDownOption
                                                        v-for="view in phoneViews"
                                                        :key="viewKeyOf(view)"
                                                        :selected="isPhoneViewActive(view)"
                                                        @click="$refs[projectView].click(),handleView(view),!view?.keyName ? openEmbedView(view) : ''"
                                                    >
                                                        <div class="d-flex align-items-center justify-content-between w-100">
                                                            <div class="viewlistIcon d-flex align-items-center">
                                                                <span class="d-flex align-items-center justify-content-center border-radius-6-px mr-20px view__activeproject-name">
                                                                    <span v-if="projectComponentsIcons(view?.keyName)?.icon" class="ah-mask-icon" :style="maskOf(projectComponentsIcons(view.keyName).icon)" aria-hidden="true"></span>
                                                                    <img v-else-if="icons?.[view?.type]" :src="icons[view.type]" alt="" class="mr-0">
                                                                </span>
                                                                <span class="projects-font-size-16 projects-font-weight-500 text-ellipsis d-inline-block mw-66" @click="handleViewName(view.name)">{{ view.title || viewLabel(view.name) }}</span>
                                                                <span v-if="view.isPrivate" class="phone-view__mark" role="img" :aria-label="$t('Projects.private_view')" :title="$t('Projects.private_view')">
                                                                    <ShellIcon name="lock" :size="13" />
                                                                </span>
                                                            </div>
                                                            <span v-if="view.setAsDefault" class="mobile-defaultview-text projects-font-size-12 projects-font-weight-400">
                                                                <ShellIcon name="home" :size="12" />
                                                                {{ $t('Projects.default_view') }}
                                                            </span>
                                                            <ShellIcon v-if="isPhoneViewActive(view)" name="check" :size="14" class="ml-20px activeTab-tick" />
                                                        </div>
                                                    </DropDownOption>
                                                    <DropDownOption class="position-sti border d-flex justify-content-center addview__dropdown" @click="$refs[projectView].click(), $refs.bottomModals.openAllViews()">
                                                        <div class="addview__label projects-font-size-18 projects-font-weight-700">
                                                            + {{ $t('Projects.add_view') }}
                                                        </div>
                                                    </DropDownOption>
                                                </template>
                                            </DropDown>
                                        </div>
                                    </div>
                                    <div class="key-wapper" v-if="clientWidth > 767">
                                        <span class="text-ellipsis border-left projects-font-size-13 text-uppercase key-text pl-11px pr-10px projects-GunPowder" :title="projectData.ProjectCode">
                                            {{ projectData?.ProjectCode }}
                                        </span>
                                    </div>
                                    <img :src="publicFolder" class="vertical-middle" alt="public-folder" v-if="clientWidth > 767 && !projectData.isPrivateSpace"/>
                            </template>
                            <template #views>
                                <div class="project-views-row" id="projectview_driver">
                                    <template v-if="clientWidth > 765">
                                        <div class="d-flex view_list_scroll h-100">
                                            <div class="ph2__tablist" role="group" :aria-label="$t('Projects.views_tablist')">
                                                <ViewsList
                                                    v-for="view in viewsListArray"
                                                    :key="viewKeyOf(view)"
                                                    :item="view"
                                                    :active="isActiveView(view)"
                                                    :isDeleteDisabled="viewsListArray.length == 1"
                                                    :commentCount="view.keyName === 'Comments' ? myCounts?.[`project_${projectData._id}_comments`] || 0 : 0"
                                                    @click="selectView(view)"
                                                />
                                            </div>
                                            <div class="project__requirementcomponent-wrapper" v-if="projectData?.ProjectRequiredComponent && (embedViews).length">
                                                <DropDown mode="listbox" :bodyClass="{'dropdown-width':true}" @isVisible="(val)=> !val? (renameValue = {name:'',id:''}) :''">
                                                    <template #button>
                                                        <div class="d-flex p9x-13px" ref="project_tabs_components" :class="{'projects-bg-light-gray':activeTab == 'EmbedView'}">
                                                            <img :src="!selectedEmbedView ? icons[embedViews[0].type] : icons[selectedEmbedView.type]" alt="" class="list_make_as_defaultimg">
                                                            <span class="projects-font-size-14 text-ellipsis projects-gray81 mw-50 ml-10px">{{!selectedEmbedView ? embedViews[0].name : selectedEmbedView.name}}</span>
                                                            <div class="view-count">
                                                                {{ (embedViews).length }}
                                                                <img :src="whiteDownArrow" alt="" class="ml-2px">
                                                            </div>
                                                        </div>
                                                    </template>
                                                    <template #options>
                                                        <template v-for="(element, index) in (embedViews)" :key="index">
                                                            <div class="cursor-pointer d-flex embed-option justify-content-between" role="option" tabindex="-1" :aria-selected="String(activeTab === 'EmbedView' && selectedEmbedView?.id === element.id)" @click="openEmbedView(element),$refs['project_tabs_components'].click()">
                                                                <div class="align-items-center d-flex" v-if="element.id != renameValue.id">
                                                                    <img class="embed_view_dropdown mr-10-px" :src="icons[element.type]" alt="">
                                                                    <span class="d-block text-ellipsis embeded__element-name" :title="element.name">{{ element.name }}</span>
                                                                </div>
                                                                <div v-if="element.id == renameValue.id" @click.stop="">
                                                                    <InputText v-model="renameValue.name" :inputId="renameValue.id" :isDirectFocus="true"></InputText>
                                                                </div>
                                                                <div v-if="element.id != renameValue.id" class="d-flex align-items-center p5x-0px" @click.stop="">
                                                                    <img :src="require('@/assets/images/svg/active-pin.svg')" v-if="element?.isPin && element.isPin" class="ml-10px active__pin-img">
                                                                    <span class="projects-notification-tick blinking position-sti ml-7px" v-if="element?.isPrivate"></span>
                                                                    <DropDown mode="menu" :id="`${Uid}_${index}`">
                                                                        <template #button>
                                                                            <img :src="threedots" :ref="Uid" :alt="$t('Projects.embed_view_actions')" class="vertical-middle"/>
                                                                        </template>
                                                                        <template #options>
                                                                            <div>
                                                                                <ul class="p-0 m-0 justify-content-start cursor-pointer" role="none">
                                                                                    <li class="embed-edit-options" role="menuitem" tabindex="-1" @click.stop="renameValue = {name:element.name,id:element.id}">
                                                                                        <img :src="renameImage" alt="" class="inner-tagedit-list-item embed__options"/>
                                                                                        <span>{{ $t('Projects.rename') }}</span>
                                                                                    </li>
                                                                                    <li class="embed-edit-options" role="menuitem" tabindex="-1" @click="copyToClipboard(element.id)">
                                                                                        <img :src="copy" alt="" class="inner-tagedit-list-item embed__options">
                                                                                        <span>{{ $t('Projects.copy_link') }}</span>
                                                                                    </li>
                                                                                    <li class="embed-edit-options cursor-pointer" role="menuitem" tabindex="-1" @click.stop="openDelete = {flag:true,data:element},$refs[Uid][index].click(),$refs.project_tabs_components.click()">
                                                                                        <img :src="deleteImage" alt="" class="inner-tagedit-list-item embed__options"/>
                                                                                        <span class="projects-red">{{ $t('Projects.delete') }}</span>
                                                                                    </li>
                                                                                </ul>
                                                                            </div>
                                                                        </template>
                                                                    </DropDown>
                                                                </div>
                                                                <div v-if="element.id == renameValue.id" class="d-flex align-items-center p5x-0px ml-5px">
                                                                    <img :src="saveImage" class="save__cancel-img" @click.stop="() => { editViewName(element)}">
                                                                    <img :src="cancelImage" class="save__cancel-img ml-5px" @click.stop="renameValue = {name:'',id:''}">
                                                                </div>
                                                            </div>
                                                        </template>
                                                    </template>
                                                </DropDown>

                                                <ConfirmationSidebar
                                                    v-model="openDelete.flag"
                                                    :title="$t('Projects.deleteview')"
                                                    :message="`${$t('Filters.are_you_sure')} ${escapeHtml(openDelete.data.name)} ${$t('Projects.view')}?`"
                                                    acceptButtonClass="btn-danger"
                                                    @confirm="() => deleteEmbedView()"
                                                    :acceptButton="$t('Projects.delete')"
                                                >
                                                    <template #body>
                                                        <div></div>
                                                    </template>
                                                </ConfirmationSidebar>
                                            </div>
                                        </div>
                                        <div class="d-flex align-items-center text-nowrap border-top-radius-10-px cursor-pointer view-list-wrapper h-100">
                                            <AddViewMenu v-if="checkPermission('project.view_list',projectData.isGlobalPermission) === true" :projectData="projectData" :activeView="activeTab" tourId="projectviewlist_driver" @added="selectView"/>
                                        </div>
                                    </template>
                                </div>
                            </template>
                            <template #actions>
                            <NewInProjectMenu ref="newInProject" :projectData="projectData" />
                            <ProjectActionsBar
                                :projectData="projectData"
                                :clientWidth="clientWidth"
                                :users="users"
                                :teams="teams"
                                @openSidebar="open"
                                @openWatcher="openProjectWatcher = true"
                                @changeAssignee="(type, $event) => changeAssignee(type, $event)"
                                @openPermissionSidebar="openPermissionSidebar"
                                @startEditName="projectName.value = projectData?.ProjectName; editProject = true"
                                @openColorAvatar="showColorAvatar = true; assignAvatarData({id: projectData._id, name: projectData.ProjectName, icon: projectData?.projectIcon})"
                                @archiveProject="(val) => { showSidebar = true; archive = val }"
                            />
                            </template>
                        </ProjectHeader>
                        <div v-if="showLoader" class="d-flex projects-box-shadow-6 position-fi z-index-10 right-22px bottom-22px projects-bg-white p-10px border-radius-5-px align-items-center">
                            <div class="progress-container d-flex align-items-center position-re">
                                <div class="progress-circle" :style="circleStyle">
                                    <span class="progress-text">{{ currentProgress }}%</span>
                                </div>
                            </div>
                            <div>
                                <span>{{ $t('importTaskButton.import_processing') }}</span>
                            </div>
                        </div>
                        <div :class="['list-view-body', bodyOnTokens ? 'list-view-body--detail' : 'bg-light-gray', (clientWidth <= 767 && activeTab === 'ProjectDetail') ? 'overflow-auto' : '',
                                {
                                'd-flex': activeTab !== 'ProjectListView' &&
                                            activeTab !== 'Calendar' &&
                                            activeTab !== 'ProjectKanban' &&
                                            activeTab !== 'TableView' &&
                                            activeTab !== 'Reports' &&
                                            activeTab !== 'GanttView' &&
                                            activeTab !== 'RecurringTasks' &&
                                            activeTab !== 'TimelineView' &&
                                            activeTab !== 'MindMapView' &&
                                            activeTab !== 'WhiteboardView' &&
                                            activeTab !== 'CanvasView' &&
                                            activeTab !== 'MapView' &&
                                            activeTab !== 'ProjectDashboard' &&
                                            activeTab !== 'DocsView' &&
                                            activeTab !== 'FormsView' &&
                                            activeTab !== 'EpicsView' &&
                                            activeTab !== 'BacklogView' &&
                                            (clientWidth > 767 || activeTab !== 'ProjectDetail')
                                },
                                {'board-veiw-main-parent': activeTab === 'ProjectKanban'}
                            ]"
                        >
                            <ProjectFiltersToolbar
                                :data-density="toolbarDensity"
                                :activeTab="activeTab"
                                :projectData="projectData"
                                :clientWidth="clientWidth"
                                :showArchived="showArchived"
                                :showArchivedProjects="showArchivedProjects"
                                v-model:taskSearch="taskSearch"
                                v-model:taskNameSearch="taskNameSearch"
                                v-model:taskKeySearch="taskKeySearch"
                                v-model:taskDescriptionSearch="taskDescriptionSearch"
                                :filterUsers="filterUsers"
                                :doneBy="doneBy"
                                :agentWorking="agentWorking"
                                :flaggedOnly="flaggedOnly"
                                v-model:userSidebar="userSidebar"
                                v-model:collapsed="collapsed"
                                :groupBy="shownGroupBy"
                                @update:groupBy="(value) => groupBy = value"
                                :groupByOptions="groupByOptions"
                                :users="users"
                                :teams="teams"
                                :userId="userId"
                                :calendartoggle="calendartoggle"
                                :calendarDate="calendarDate"
                                :calenderSelectDate="calenderSelectDate"
                                :rangeObject="rangeObject"
                                @applyFilter="applyFilter"
                                @clearFilter="clearFilter"
                                @search="searchMongoDB"
                                @toggleSearch="toggleSearch"
                                @manageFilterUsers="manageFilterUsers"
                                @update:doneBy="setDoneBy"
                                @update:agentWorking="setAgentWorking"
                                @update:flaggedOnly="setFlaggedOnly"
                                @changeAssignee="(type, $event) => changeAssignee(type, $event)"
                                @openAi="openAiSidebar = true"
                                @openAiAssist="openAiTaskCreator()"
                                @update:showArchived="(v) => showArchived = v"
                                @openCalendar="calendartoggle = true; rangeObjectFRun(calendarDate ? new Date(calenderSelectDate) : new Date())"
                                @handleStartEndDate="handleStartEndDate"
                                @prevMonth="prevMonth"
                                @nextMonth="nextMonth"
                                @defaultMonth="defaultMonth"
                                @openEpics="openEpicsTab"
                            />
                            <SavedViewBar
                                v-if="viewDirty"
                                :canSaveShared="canSaveSharedView"
                                :isPrivate="Boolean(activeView?.isPrivate)"
                                :saving="viewSaving"
                                @save="settleView(saveView, 'SavedViews.saved')"
                                @saveForMe="settleView(saveViewForMe, 'SavedViews.saved')"
                                @saveAsNew="(choice) => settleView(() => saveViewAsNew(choice), 'SavedViews.created')"
                                @reset="resetView"
                            />
                            <!-- AI Assist (AHE-3777): project-level AI task generation, opened from the toolbar. -->
                            <AiTaskCreator v-if="projectData && projectData._id" v-model="showAiTaskCreator" :projectId="String(projectData._id)" :sprints="aiSprints" :activeSprintId="aiActiveSprintId" @done="onAiTasksCreated" />
                            <ArchivedLists v-if="showArchived && archivedLists.length" :project="projectData" :lists="archivedLists" />
                            <FolderGoneState v-if="folderGone" :project="projectData" @open="openProjectOfGoneFolder" />
                            <FolderEmptyState
                                v-else-if="folderWithNoLists"
                                :project="projectData"
                                :folders="projectData.sprintsfolders"
                                :folder="folderWithNoLists"
                                @create="newInProject?.start('sprint')"
                            />
                            <EmptyState
                                v-else-if="searchFailed"
                                role="alert"
                                :title="$t('Projects.search_failed_title')"
                                :message="$t('Projects.search_failed_msg')"
                                :actionLabel="$t('Projects.search_try_again')"
                                @action="searchMongoDB"
                            />
                            <component
                                v-else-if="(clientWidth <= 767 && isVisible == true && isRuleData == false) || (clientWidth > 767 && isRuleData == false)"
                                class="epics-panel-view"
                                :class="[{'showProjectDetailRight':activeTab !== 'ProjectListView' && activeTab !== 'Calendar' && activeTab != 'EmbedViewItem' && activeTab !== 'Workload' && activeTab !== 'ProjectKanban' && activeTab !== 'TableView' && activeTab !== 'Reports' && activeTab !== 'GanttView' && activeTab !== 'RecurringTasks' && activeTab !== 'TimelineView' && activeTab !== 'MindMapView' && activeTab !== 'WhiteboardView' && activeTab !== 'CanvasView' && activeTab !== 'MapView' && activeTab !== 'ProjectDashboard' && activeTab !== 'DocsView' && activeTab !== 'FormsView' && activeTab !== 'EpicsView' && activeTab !== 'BacklogView'}]"
                                :is="getView(activeTab)"
                                :data="selectedEmbedView"
                                :sprints="sprints"
                                :projectData="projectData"
                                :grouped="shownGroupBy"
                                :billingPeriod="billingPer"
                                :startDate="projectStartDate"
                                :userIds="projectData?.isPrivateSpace ? (projectData?.AssigneeUserId || []) : users?.map((x) => x._id)"
                                :watchers="Object.keys(projectData?.watchers || {})"
                                :checklistArray="projectData?.checklistArray"
                                @openSeeAllProject="open('filesLinks')"
                                :isvisible="isVisibleProjectDetial"
                                :calendarDate="calenderSelectDate"
                                :calendarDateChange="calendarDateChange"
                                :creator="{uid: projectData?.projectCreatedBy, date: projectData?.createdAt}"
                                @rightSideBarEmit="handleEmitProjectRightSide"
                                @description="handleDescription"
                                :activeTab="activeTab"
                                :sprintLoading="sprintLoading"
                                :commentType="'project'"
                            />
                            <EpicsPanelHost
                                :shown="isEpicsPanelShown"
                                :projectData="projectData"
                                :chosen="chosenPanelEpic"
                                :phone="clientWidth <= 767"
                                @choose="filterByPanelEpic"
                                @close="toggleEpicsPanel"
                            />
                            <ProjectDetailRightSide v-if="activeTab !== 'ProjectListView' && clientWidth > 767 && activeTab !== 'Calendar' && activeTab != 'EmbedView' && activeTab !== 'Workload' && activeTab !== 'ProjectKanban' && activeTab !== 'TableView' && activeTab !== 'Reports' && activeTab !== 'GanttView' && activeTab !== 'RecurringTasks' && activeTab !== 'TimelineView' && activeTab !== 'MindMapView' && activeTab !== 'WhiteboardView' && activeTab !== 'CanvasView' && activeTab !== 'ProjectDashboard' && activeTab !== 'DocsView' && activeTab !== 'FormsView' && activeTab !== 'EpicsView' && activeTab !== 'BacklogView'" :projectData="projectData" @rightSideBarEmit="handleEmitProjectRightSide" @description="handleDescription"/>
                        </div>
                        <div class="position-ab z-index-1 p-5px border-radius-5-px text-center p0x-15px archived_wrapper" v-if="projectData?.deletedStatusKey === 2">
                            <div>
                                <div>
                                    <img src="@/assets/images/Frame.png" alt="fram_img"/>
                                    <h3 class="projects-font-size-22 projects-font-weight-700 text-center projects-line-height-33 projects-black">
                                        {{ $t('Projects.archived_notice') }}
                                    </h3>
                                </div>
                            </div>
                        </div>
                    </div>

                    <ProjectSidebars
                        :filterUsers="filterUsers"
                        :assigneeFilterOptions="assigneeFilterOptions"
                        v-model:userSidebar="userSidebar"
                        v-model:isSidebar="isSidebar"
                        :sidebarTitle="sidebarTitle"
                        v-model:showColorAvatar="showColorAvatar"
                        :savingAvatar="savingAvatar"
                        :formData="formData"
                        :projectData="projectData"
                        :clientWidth="clientWidth"
                        @manageFilterUsers="manageFilterUsers"
                        @clearFilterUsers="filterUsers = []; manageFilterUsers()"
                        @resetFormData="resetFormData"
                        @saveAvatar="saveProjectAvatar"
                        @updateFormData="(v) => formData.projectProfileField = v"
                        @updateImage="updateImageValue"
                    />
                </template>
                <template v-else>
                    <template v-if="projectData?.isRestrict === true">
                        <div class="section-right projects-bg-white" :class="[{'position-re': projectData?.isRestrict === true}]">
                            <UpgradYourPlanComponent
                                v-if="projectData?.isRestrict === true"
                                :buttonText="$t('Upgrades.upgrade_your_plan')"
                                :lastTitle="$t('Upgrades.to_unlcok_project')"
                                :secondTitle="$t('Upgrades.unlimited')"
                                :firstTitle="$t('Upgrades.upgrade_to')"
                                :message="$t('Upgrades.the_feature_not_available')"
                            />
                        </div>
                    </template>
                    <AppState v-else kind="forbidden" />
                </template>
            </template>
            <template v-else>
                <ProjectEmptyState
                    :showArchivedProjects="showArchivedProjects"
                    :canCreate="checkPermission('project.project_list',projectData.isGlobalPermission) === true && checkPermission('project.project_create',projectData.isGlobalPermission) === true"
                    :isFilterHasData="isFilterHasData"
                    :currentCompany="currentCompany"
                    @createProject="openSidebar"
                    @createAiProject="openAiCreator"
                    @hideArchive="handleUnarchived"
                />
            </template>
        </template>

        <ProjectBottomModals
            ref="bottomModals"
            :clientWidth="clientWidth"
            :projectAddView="projectAddView"
            :projectData="projectData"
            :users="users"
            v-model:openProjectWatcher="openProjectWatcher"
            v-model:showSidebar="showSidebar"
            :archive="archive"
            :showSpinner="showSpinner"
            :isActiveCreateSidebar="isActiveCreateSidebar"
            :isAdvanceFilterApplied="isAdvanceFilterApplied"
            :isActiveAiCreator="isActiveAiCreator"
            v-model:permissionSidebar="permissionSidebar"
            :showDriverSidebar="showDriverSidebar"
            :openAiSidebar="openAiSidebar"
            @confirmArchive="updateProject()"
            @closeCreateSidebar="closeSidebar"
            @closeAiCreator="isActiveAiCreator = false"
            @aiProjectCreated="onAiProjectCreated"
            @tourModalAccept="currentVideoUrl == 0 ? updateTourStatusInUser('isProjectAndNavbarTour') : ''"
            @tourModalClose="closeModal"
            @closeAiSidebar="openAiSidebar = false"
            @viewAdded="selectView"
        />
    </div>
    <AppState v-else kind="forbidden" />
</template>

<script setup>
import AppState from '@/components/molecules/AppState/AppState.vue';
// PACKAGES
import { computed, defineComponent, inject, onMounted, provide, ref, watch, onUnmounted, nextTick } from 'vue';
import { escapeHtml } from '@/utils/notificationHtml';
import isEqual from 'lodash/isEqual';
import { inList } from '@/store/ProjectData/listMembership';
import { useStore } from 'vuex';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useCustomComposable, useGetterFunctions } from '@/composable';
import { useValidation } from '@/composable/Validation';
import { projectComponentsIcons, buildFilterQuery } from '@/composable/commonFunction';
import { useToast } from 'vue-toast-notification';
import { canUseAi } from '@/composable/aiAvailability';

// COMPONENTS
import ConfirmationSidebar from '@/components/molecules/ConfirmationSidebar/ConfirmationSidebar.vue';
import WasabiImage from '@/components/atom/WasabiIamgeCompp/WasabiIamgeCompp.vue';
import AddViewMenu from '@/components/molecules/ProjectViews/AddViewMenu.vue';
import UpgradYourPlanComponent from '@/components/atom/UpgradYourPlanComponent/UpgradYourPlanComponent.vue';
import ProjectDetailRightSide from '@/components/organisms/ProjectDetailRightSide/ProjectDetailRightSide.vue';
import DropDown from '@/components/molecules/DropDown/DropDown.vue';
import DropDownOption from '@/components/molecules/DropDownOption/DropDownOption.vue';
import { openTask, overlayState } from '@/components/organisms/TaskDetailOverlay/useTaskOverlay';
import ViewsList from '@/components/atom/ViewsList/ViewsList.vue';
import { isCompletedSprint } from '@/views/Projects/composables/taskDepth';
import InputText from '@/components/atom/InputText/InputText.vue';

// VIEWS (async-loaded so each tab pulls its own chunk on demand)
import { defineAsyncComponent } from 'vue';
const ProjectListView = defineAsyncComponent(() => import(/* webpackChunkName: "project-list-view" */ './ListView/ListView.vue'));
const Comments = defineAsyncComponent(() => import(/* webpackChunkName: "project-comments" */ '@/views/Projects/Comments/Comments.vue'));
const ActivityLog = defineAsyncComponent(() => import(/* webpackChunkName: "project-activity-log" */ '@/views/Projects/ActivityLog/ActivityLog.vue'));
const WorkloadView = defineAsyncComponent(() => import(/* webpackChunkName: "project-workload" */ '@/views/Projects/WorkloadView/WorkloadView.vue'));
const BoardView = defineAsyncComponent(() => import(/* webpackChunkName: "project-kanban" */ '@/views/Projects/Kanban/BoardView.vue'));
const ProjectDetail = defineAsyncComponent(() => import(/* webpackChunkName: "project-detail" */ '@/views/Projects/ProjectDetail/ProjectDetail.vue'));
const TableViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-table-view" */ '@/views/Projects/TableView/TableView.vue'));
const EmbedViewItem = defineAsyncComponent(() => import(/* webpackChunkName: "embed-view" */ '@/components/molecules/EmbedView/EmbedViewItem.vue'));
const ReportsView = defineAsyncComponent(() => import(/* webpackChunkName: "project-reports" */ '@/views/Projects/Reports/ReportsView.vue'));
const GanttViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-gantt" */ '@/views/Projects/GanttView/GanttView.vue'));
const RecurringTasksComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-recurring" */ '@/views/Projects/RecurringTasks/RecurringTasksManager.vue'));
const TimelineViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-timeline" */ '@/views/Projects/TimelineView/TimelineView.vue'));
const MindMapViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-mindmap" */ '@/views/Projects/MindMapView/MindMapView.vue'));
const WhiteboardViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-whiteboard" */ '@/views/Projects/WhiteboardView/WhiteboardView.vue'));
const CanvasViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-canvas" */ '@/views/Projects/CanvasView/CanvasView.vue'));
const MapViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-map" */ '@/views/Projects/MapView/MapView.vue'));
const DashboardViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-dashboard" */ './DashboardView/DashboardView.vue'));
const DocsViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-docs" */ '@/views/Projects/DocsView/DocsView.vue'));
/* The tabs whose body is the theme canvas; every other tab keeps the legacy light grey until its view is converted. */
const TOKEN_BODY_TABS = ['ProjectDetail', 'Comments', 'ActivityLog', 'EpicsView', 'BacklogView'];
const FormsViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-forms" */ '@/views/Projects/FormsView/FormsView.vue'));
const EpicsViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-epics" */ '@/views/Projects/EpicsView/EpicsView.vue'));
const BacklogViewComp = defineAsyncComponent(() => import(/* webpackChunkName: "project-backlog" */ '@/views/Projects/BacklogView/BacklogView.vue'));
import EpicsPanelHost from '@/components/molecules/Epics/EpicsPanelHost.vue';
import NotFound from '../NotFound.vue';

// EXTRACTED PIECES
import ProjectActionsBar from './components/ProjectActionsBar.vue';
import ProjectHeader from './components/ProjectHeader.vue';
import ProjectTreePanel from './components/ProjectTreePanel.vue';
import FavouriteStar from '@/components/atom/FavouriteStar/FavouriteStar.vue';
import NewInProjectMenu from './components/NewInProjectMenu.vue';
import ProjectFiltersToolbar from './components/ProjectFiltersToolbar.vue';
import { agentWorkCountIn } from './composables/agentWork';
import SavedViewBar from './components/SavedViewBar.vue';
import { useProjectAgents } from './Kanban/useProjectAgents';
import AiTaskCreator from '@/components/organisms/AiTaskCreator/AiTaskCreator.vue';
import ProjectSidebars from './components/ProjectSidebars.vue';
import ProjectBottomModals from './components/ProjectBottomModals.vue';
import ProjectEmptyState from './components/ProjectEmptyState.vue';
import FolderEmptyState from './components/FolderEmptyState.vue';
import ArchivedLists from './components/ArchivedLists.vue';
import FolderGoneState from './components/FolderGoneState.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import { useProjectCalendar } from './composables/useProjectCalendar';
import { useProjectRules } from './composables/useProjectRules';
import { archivedListsIn, folderIsGone, folderSprintList, folderWithoutLists, headerLocation, movedListRoute, projectSprintList } from './folderSprints';
import { folderPathLabel, isLiveFolder } from '@/utils/folderTree';
import { useProjectNameEdit } from './composables/useProjectNameEdit';
import { useProjectAssignee } from './composables/useProjectAssignee';
import { useEmbedViews } from './composables/useEmbedViews';
import { useProjectLifecycle } from './composables/useProjectLifecycle';
import { useProjectAvatar } from './composables/useProjectAvatar';
import { useProjectSearch } from './composables/useProjectSearch';
import { useProjectTree } from './composables/useProjectTree';
import { useStoredProjectViews } from './liveProjects';
import { splitProjectViews } from './composables/projectViewBar';
import { useSavedViews } from './composables/useSavedViews';
import { viewKeyOf } from './composables/savedViewSettings';
import { maskOf } from '@/utils/iconMask';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import { provideViewSettings } from './composables/viewSettingsContext';
import { VIEW_FILTER_ROWS } from './composables/taskFilterSignal';
import { provideProjectEpics } from '@/components/molecules/Epics/projectEpics';
import { PANEL_TABS, chosenEpic, panelKey, readPanelOpen, withEpicFilter, writePanelOpen } from '@/components/molecules/Epics/epicsPanel';
import { EPIC_FILTER_OPTION } from './composables/epicFilter';
import { epicFilterRow } from './EpicsView/epicDetail';
import { useGroupByOptions } from './composables/groupByOptions';
import { provideBoardLanes } from './composables/boardLaneState';

import { useProjectsHelper } from './helper';
import { isOwnerOrAdmin } from "@/utils/roles";

// UTILS
const { checkErrors } = useValidation();
const { t, te } = useI18n();
// Short display label for a view tab: the ViewList i18n value drops the "View"
// suffix (e.g. "Map View" → "Map"); fall back to the raw name for custom/embed views.
const viewLabel = (name) => (name && te(`ViewList.${name}`)) ? t(`ViewList.${name}`) : (name || 'N/A');
const { projects, filteredProjects, dispatchProjects } = useProjectsHelper();
const showArchivedProjects = ref(false);
const isAdvanceFilterApplied = ref(false);
const isFilterHasData = ref(false);
provide('showArchivedProjects', showArchivedProjects);

const currentVideoUrl = ref(0);
const openAiSidebar = ref(false);
const showDriverSidebar = ref(false);
const showAiTaskCreator = ref(false);
// Sprints for the "Plan with AI" tasks-only picker: [{ id, name }].
//
// A project keeps its sprints in two places — `sprintsObj` holds the ones at the
// root, and each folder in `sprintsfolders` has its own `sprintsObj`. Reading
// only the first meant every sprint inside a folder was missing from the picker,
// so a project that organises its sprints into folders offered almost nothing to
// choose from.
//
// Folder sprints are labelled "Folder / Sprint": two folders can easily hold a
// sprint of the same name, and without the prefix they'd be indistinguishable.
//
// Built into a REF when the modal opens — deliberately not a computed.
//
// As a computed consumed by the template it joined this view's render effect, and
// walking `sprintsfolders` registered a reactive dependency on every folder and
// every sprint nested inside one. Clicking a sprint mutates that state
// (expansion / selection), which then invalidated the render effect and cascaded
// into the project-list watchers further down: the list re-filtered and the
// selection fell back to the first project. The original version read only root
// `sprintsObj`, so it never observed folder state and the problem did not exist.
//
// A ref filled on open owns no reactive dependencies, so nothing here can feed
// back into rendering.
const aiSprints = ref([]);

const buildAiSprints = () => {
    const project = projectData.value;
    if (!project) return [];

    const isLive = (x) => x && (x.deletedStatusKey === 0 || x.deletedStatusKey === undefined);
    const out = [];
    const seen = new Set();
    const push = (sprint, prefix) => {
        if (!isLive(sprint) || !sprint.id) return;
        const id = String(sprint.id);
        if (seen.has(id)) return;   // never offer the same sprint twice
        seen.add(id);
        const name = sprint.name || 'Sprint';
        out.push({ id, name: prefix ? `${prefix} / ${name}` : name });
    };

    // Root-level sprints first, so the common case stays at the top.
    Object.values(project.sprintsObj || {}).forEach((s) => push(s, ''));

    const folders = project.sprintsfolders || {};
    Object.values(folders).forEach((folder) => {
        if (!isLiveFolder(folders, folder)) return;
        const folderPath = folderPathLabel(folders, folder) || 'Folder';
        Object.values(folder.sprintsObj || {}).forEach((s) => push(s, folderPath));
    });

    return out;
};

/**
 * Fill the list, then open. Order matters: AiTaskCreator's own open-watcher calls
 * reset(), which seeds its selection from `props.sprints[0]` — so the list has to
 * be there before the flag flips, rather than racing two watchers on the same
 * tick. Building it here also means the project's sprint maps are read at exactly
 * one moment, never during rendering.
 */
const openAiTaskCreator = () => {
    aiSprints.value = buildAiSprints();
    showAiTaskCreator.value = true;
};

// Active default = the sprint being viewed (route param), else the first.
const aiActiveSprintId = computed(() => {
    const rid = route.params && route.params.sprintId;
    if (rid && aiSprints.value.some((s) => s.id === String(rid))) return String(rid);
    return aiSprints.value.length ? aiSprints.value[0].id : '';
});
const skipWatcher = ref(false);
const socket = inject('$socket');

defineComponent({
    name: 'Projects-Page',
});

// Reactive Variables to show the progress of the tasks being imported
const progress = ref(0);
const showLoader = ref(false);

provide('progress', progress);
provide('showLoader', showLoader);

const currentProgress = ref(0);

const circleStyle = computed(() => ({
    background: `conic-gradient(var(--ok) 0% ${currentProgress.value}%, var(--track) ${currentProgress.value}% 100%)`,
}));

watch(progress, (newVal) => {
    animateProgress(newVal);
});

function animateProgress(target) {
    const step = () => {
        if (currentProgress.value < target) {
            currentProgress.value++;
            requestAnimationFrame(step);
        } else if (currentProgress.value === 100) {
            setTimeout(() => {
                currentProgress.value = 0;
                progress.value = 0;
                showLoader.value = false;
            }, 1200);
        }
    };
    requestAnimationFrame(step);
}

const { getters, commit, dispatch } = useStore();

const companyUserDetail = computed(() => getters['settings/companyUserDetail']);
const myCounts = computed(() => getters['users/myCounts']?.data || {});

const userId = inject('$userId');
const isVisible = ref(true);
const isVisibleProjectDetial = ref(true);
// `visible` was a separate ref in the original (initialized false) and
// mutated by clientWidth watcher / onMounted / open('searchIcon') /
// handleUnarchived. Kept separate from `isVisible` to preserve original
// behavior (the template binds isVisible, not visible).
const visible = ref(false);
const openProjectWatcher = ref(false);

const isActiveCreateSidebar = ref(false);
const permissionSidebar = ref(false);
const projectSearchText = ref('');

const filterFavorites = ref(localStorage.getItem('favoriteFilter') == 'true');
const clientWidth = inject('$clientWidth');
const route = useRoute();
const router = useRouter();

const companyId = inject('$companyId');
const { checkPermission, makeUniqueId } = useCustomComposable();
const { getUser } = useGetterFunctions();

// IMAGES
const listDropIcon = require('@/assets/images/svg/list_view_dropicon.svg');
const publicIcon = require('@/assets/images/svg/public_folder.svg');
const publicFolder = require('@/assets/images/public_folder.png');
const whiteDownArrow = require('@/assets/images/svg/embed_drop_arrow.svg');
const deleteImage = require('@/assets/images/svg/delete-red.svg');
const renameImage = require('@/assets/images/svg/rename.svg');
const saveImage = require('@/assets/images/save.png');
const cancelImage = require('@/assets/images/svg/deletered.svg');
const threedots = require('@/assets/images/svg/tagdots.svg');
const copy = require('@/assets/images/svg/copy-link.svg');

const projectData = ref({});
const showArchived = ref(false);
const assigneeFilterOptions = ref([]);

// COMPOSABLES
const { calendartoggle, rangeObject, calendarDate, calenderSelectDate, prevMonth, nextMonth, defaultMonth, handleStartEndDate, rangeObjectFRun, calendarDateChange } = useProjectCalendar();
const { isRuleData, rulePermission, getProjectRule } = useProjectRules();
const { editProject, projectName, updateProjectName } = useProjectNameEdit(projectData);
const { changeAssignee } = useProjectAssignee(projectData);
const { archive, showSidebar, showSpinner, updateProject } = useProjectLifecycle(projectData);
const { showColorAvatar, savingAvatar, formData, resetFormData, assignAvatarData, updateImageValue, saveProjectAvatar } = useProjectAvatar(projectData);
const projectSearch = useProjectSearch(projectData, showArchived, { buildFilterQuery });
const { taskSearch, taskNameSearch, taskKeySearch, taskDescriptionSearch, filterUsers, filterRows, searchTask, searchFailed, collapsed, groupBy, laneBy, userSidebar, clearAllFilters, toggleSearch, searchMongoDB, manageFilterUsers, applyFilter, clearFilter, doneBy, setDoneBy, agentWorking, setAgentWorking, flaggedOnly, setFlaggedOnly } = projectSearch;
const { sprintLoading, loadSprintFolderData, selectProject } = useProjectTree(projectData);
useStoredProjectViews(projectData);

const Uid = ref('embed' + makeUniqueId(6));
const renameValue = ref('');
const openDelete = ref({ flag: false, data: '' });
const selectedEmbedView = ref('');
const embedViewName = ref('');
const activeTab = ref('ProjectListView');
const embedViews = ref([]);
const projectView = ref(`projectView${makeUniqueId(6)}`);
const projectAddView = ref(`projectAddView${makeUniqueId(6)}`);
const companyUserData = computed(() => getters['settings/companyUsers']);
const companyUser = ref('');
const viewsListArray = ref([]);
const loadingProjects = ref(false);

const { copyToClipboard, editViewName, deleteEmbedView } = useEmbedViews(projectData, embedViews, companyUser, renameValue, openDelete, selectedEmbedView);
// openEmbedView lives in the parent because it mutates activeTab/selectedEmbedView refs owned here
const openEmbedView = (item) => {
    embedViewName.value = item?.name;
    activeTab.value = 'EmbedView';
    router.replace({ query: { tab: 'EmbedView', eid: item.id } });
    selectedEmbedView.value = item;
};

provide('taskCollapsed', collapsed);
provide('searchedTask', searchTask);
provide('clearTaskFilters', clearAllFilters);
provide('refreshTaskSearch', searchMongoDB);
provide('showArchived', showArchived);
provide('selectedProject', projectData);
provide('isSupport', ref(false));
provide(VIEW_FILTER_ROWS, filterRows);

const toast = useToast();
const canSaveSharedView = computed(() => ['project.view_list', 'project.project_details'].some((key) => checkPermission(key, projectData.value?.isGlobalPermission) === true));

const selectView = (view) => {
    activeTab.value = view.keyName;
    router.replace({ query: { tab: view.keyName, view: viewKeyOf(view) } });
};

/* The Epics tab opens from the More menu even in a project that has not added it to its tab bar. */
const openEpicsTab = (epicId, { edit = false } = {}) => {
    const added = viewsListArray.value.find((view) => view.keyName === 'EpicsView');
    const epic = typeof epicId === 'string' && epicId ? epicId : '';
    activeTab.value = 'EpicsView';
    return router.push({ query: { tab: 'EpicsView', ...(added ? { view: viewKeyOf(added) } : {}), ...(epic ? { epic } : {}), ...(epic && edit === true ? { edit: '1' } : {}) } });
};
provide('openEpicsTab', openEpicsTab);

/* Opening a view applies its saved settings once the route and the render have settled, so the epic filter is put on after both. */
const openEpicInList = async (epicId) => {
    const list = viewsListArray.value.find((view) => view.keyName === 'ProjectListView');
    activeTab.value = 'ProjectListView';
    await router.push({ query: { tab: 'ProjectListView', ...(list ? { view: viewKeyOf(list) } : {}) } });
    await nextTick();
    projectSearch.applyViewState({ ...projectSearch.viewState(), filters: [epicFilterRow(epicId, EPIC_FILTER_OPTION)] });
};
provide('openEpicInList', openEpicInList);
provideProjectEpics(() => projectData.value?._id);

const epicsPanelKey = computed(() => panelKey(userId?.value, projectData.value?._id));
const epicsPanelOpen = ref(false);
watch(epicsPanelKey, (key) => { epicsPanelOpen.value = readPanelOpen(window.localStorage, key); }, { immediate: true });
const epicsPanelShown = computed(() => epicsPanelOpen.value && PANEL_TABS.includes(activeTab.value) && !showArchived.value);
const isEpicsPanelShown = () => epicsPanelShown.value;
function toggleEpicsPanel() {
    epicsPanelOpen.value = !epicsPanelOpen.value;
    writePanelOpen(window.localStorage, epicsPanelKey.value, epicsPanelOpen.value);
}
provide('epicsPanel', { open: epicsPanelOpen, available: computed(() => PANEL_TABS.includes(activeTab.value)), toggle: toggleEpicsPanel });
const chosenPanelEpic = computed(() => chosenEpic(filterRows.value));
const filterByPanelEpic = (value) => projectSearch.applyViewState({ ...projectSearch.viewState(), filters: withEpicFilter(filterRows.value, value) });

const savedViews = useSavedViews({
    project: projectData,
    activeTab,
    views: viewsListArray,
    requestedViewKey: computed(() => route.query.view),
    companyUser,
    search: projectSearch,
    canSaveShared: canSaveSharedView,
    onSelect: selectView,
});
provideViewSettings(savedViews);
const DENSITY_TABS = ['ProjectListView', 'TableView'];
const toolbarDensity = computed(() => (DENSITY_TABS.includes(activeTab.value) ? savedViews.density.value : undefined));
const { activeView, dirty: viewDirty, saving: viewSaving, save: saveView, saveForMe: saveViewForMe, saveAsNew: saveViewAsNew, reset: resetView } = savedViews;

const isActiveView = (view) => (activeView.value ? viewKeyOf(view) === viewKeyOf(activeView.value) : activeTab.value === view.keyName);

/* The phone's view switcher lists what the desktop tab bar and its embed menu list, private views included. */
const phoneViews = computed(() => [...viewsListArray.value, ...embedViews.value]);
const isPhoneViewActive = (view) => (activeTab.value === 'EmbedView' ? !view?.keyName && view.name === embedViewName.value : Boolean(view?.keyName) && isActiveView(view));
// The More menu opens Epics in a project that never added the view, so there is no tab to name it.
const shownView = computed(() => activeView.value
    || viewsListArray.value.find((view) => view.keyName === activeTab.value)
    || (activeTab.value === 'EpicsView' ? { name: 'Epics' } : undefined));

const settleView = (task, message) => task()
    .then(() => toast.success(t(message), { position: 'top-right' }))
    .catch((error) => {
        console.error('ERROR in saving the view: ', error);
        toast.error(t('SavedViews.failed'), { position: 'top-right' });
    });

const icons = ref({
    Anything_url: require('@/assets/images/svg/anything.svg'),
    Anything_html: require('@/assets/images/svg/anything.svg'),
    Docs: require('@/assets/images/svg/Googledocs.svg'),
    Sheets: require('@/assets/images/svg/googlesheets.svg'),
    Youtube: require('@/assets/images/svg/Youtube.svg'),
    Figma: require('@/assets/images/svg/figma.svg'),
});
const BUILT_IN_GROUP_ICONS = {
    status: require('@/assets/images/groupbySattus.png'),
    assignee: require('@/assets/images/svg/person.svg'),
    priority: require('@/assets/images/groupbyFlag.png'),
    due_date: require('@/assets/images/calendar_month.png'),
};
const CUSTOM_GROUP_ICONS = {
    dropdown: require('@/assets/images/svg/CustomFieldsIcons/CustomFieldDropdownGrey.svg'),
    checkbox: require('@/assets/images/svg/CustomFieldsIcons/CustomFieldCheckboxGrey.svg'),
    date: require('@/assets/images/svg/CustomFieldsIcons/CustomFieldDateGrey.svg'),
    people: require('@/assets/images/svg/person.svg'),
    rating: require('@/assets/images/svg/blankStar.svg'),
    number: require('@/assets/images/svg/CustomFieldsIcons/CustomFieldNumberGrey.svg'),
    money: require('@/assets/images/svg/CustomFieldsIcons/CustomFieldMoneyGrey.svg'),
    progress: require('@/assets/images/svg/CustomFieldsIcons/CustomFieldNumberGrey.svg'),
    voting: require('@/assets/images/svg/CustomFieldsIcons/CustomFieldNumberGrey.svg'),
    relationship: require('@/assets/images/svg/CustomFieldsIcons/CustomFieldDropdownGrey.svg'),
};
const groupChoices = useGroupByOptions(projectData);
const EPIC_GROUP_ICON = require('@/assets/images/svg/component-inactive-icons/comp_epics_inactive.svg');
const groupByOptions = computed(() => groupChoices.options.value.map((option) => ({ ...option, image: option.epic ? EPIC_GROUP_ICON : BUILT_IN_GROUP_ICONS[option.label] || CUSTOM_GROUP_ICONS[option.fieldType] })));
const shownGroupBy = computed(() => groupChoices.shown(groupBy.value));
provideBoardLanes({ laneBy, groupBy: () => shownGroupBy.value, userId: () => userId?.value, projectId: () => projectData.value?._id });

const projectDetailPermission = computed(() => checkPermission('project.project_details', projectData.value.isGlobalPermission, { gettersVal: getters }));

watch(projectData, (newVal, oldVal) => {
    if (newVal._id != oldVal._id) {
        const data = newVal;
        getProjectRule(data);
        selectedEmbedView.value = !(route?.query?.eid) ? '' : embedViews.value.filter((item) => item.id == route.query.eid)[0];
        if (!showArchivedProjects.value) {
            showArchived.value = false;
        }
    }
    getChange();
});

watch(() => companyUserData, () => {
    getChange();
}, { deep: true });

watch(route, (newVal) => {
    if (newVal.query.tab === 'comment') {
        activeTab.value = `Comments`;
    }
    if (newVal.query.tab === 'ProjectDetail' && newVal.query.section === 'github') {
        activeTab.value = 'ProjectDetail';
    }
    // Quick Create opens a new epic by route alone, possibly on the project already open.
    if (newVal.query.tab === 'EpicsView' && newVal.query.epic && activeTab.value !== 'EpicsView' && viewsListArray.value.some((view) => view.keyName === 'EpicsView')) {
        activeTab.value = 'EpicsView';
    }
});

watch(() => projectDetailPermission.value, () => {
    getChange();
});

watch(activeTab, (newVal, oldVal) => {
    if (newVal !== oldVal) {
        document.getElementById(activeTab.value)?.scrollIntoView();
    }
});

watch([() => embedViews.value, () => projectData.value, () => route], ([newEmbedView, newProject, newRoute], [, oldProject]) => {
    if (newRoute.query.tab === 'EmbedView') {
        if (!newEmbedView.length && isEqual(newProject._id, oldProject._id)) {
            activeTab.value = 'ProjectListView';
            router.replace({ query: { tab: 'ProjectListView' } });
        } else if (newEmbedView.length) {
            if (newEmbedView[0].id === route.query.eid) {
                selectedEmbedView.value = newEmbedView[0];
            } else {
                selectedEmbedView.value = newEmbedView.find((item) => item.id === route.query.eid) || newEmbedView[0];
            }

            nextTick(() => {
                loadingProjects.value = false;
            });
        }
    }
});

watch(clientWidth, () => {
    if (clientWidth.value < 765) {
        if (visible.value) {
            visible.value = false;
        }
    }
});

const isActiveAiCreator = ref(false);
const currentCompany = computed(() => getters['settings/selectedCompany']);
const openSidebar = () => {
    isActiveCreateSidebar.value = true;
};
function closeSidebar(value) {
    isActiveCreateSidebar.value = value;
}
const openAiCreator = () => {
    isActiveAiCreator.value = true;
};
// AI Assist creates the sprints + tasks server-side; there is no sprint socket,
// so the live refresh is a forced re-fetch. getSprintData caches per project and
// would otherwise skip the GET, so the AI sprints only showed after a full
// reload (empty store). We pass forceRefresh=true to bypass that guard, rebuild
// the project's sprint tree, and give projectData a fresh reference so the list
// watcher re-runs. We retry briefly until the expected new sprints arrive
// (totals.sprints from the 'done' event); each rendered sprint loads its tasks.
async function onAiTasksCreated(totals) {
    const proj = projectData.value;
    if (!proj || !proj._id) return;
    const pid = String(proj._id);
    const sprintCount = () => {
        const p = getters['projectData/projects']?.data?.find((x) => x._id === pid);
        return p && p.sprintsObj ? Object.keys(p.sprintsObj).length : 0;
    };
    const expectedNew = (totals && Number(totals.sprints)) || 0;
    const target = sprintCount() + expectedNew;
    let prev = -1;
    for (let attempt = 0; attempt < 10; attempt++) {
        await loadSprintFolderData(pid, true, true);
        const fresh = getters['projectData/projects']?.data?.find((p) => p._id === pid);
        if (fresh) projectData.value = { ...fresh };
        const now = sprintCount();
        // Stop once the expected new sprints have arrived; if totals is missing,
        // stop when the count stops growing across two consecutive fetches.
        if (expectedNew ? now >= target : (attempt > 0 && now === prev)) break;
        prev = now;
        await new Promise((r) => setTimeout(r, 600));
    }
}

async function onAiProjectCreated({ projectId }) {
    if (!projectId) {
        isActiveAiCreator.value = false;
        return;
    }
    try {
        // Refresh the projects list so the newly AI-created project is in
        // the Vuex store. We `await` here because the next step needs to
        // find it; without the await we'd race the store update and almost
        // always miss the new project.
        await dispatch('projectData/setProjects', { roleType: 'currentUser' });

        const projectsData = (getters['projectData/projects'] && getters['projectData/projects'].data) || [];
        const newProject = projectsData.find((p) => String(p._id) === String(projectId));

        // A plain router.push skips the Vuex commit, and the panel would show
        // "No Data Found" until the project is selected by hand.
        if (newProject) {
            selectProject(newProject, true);
        } else {
            const cid = (currentCompany.value && currentCompany.value._id) || route.params.cid;
            router.push({
                name: 'Project',
                params: { cid, id: projectId },
                query: { tab: 'ProjectListView' },
            });
        }
    } catch (_e) { /* ignore */ }
    isActiveAiCreator.value = false;
}

const getChange = () => {
    companyUser.value = (companyUserData.value.filter((item) => userId.value == item.userId))[0];
    const userTabs = (companyUser.value?.ProjectRequiredComponent)
        ? (Object.entries(companyUser.value?.ProjectRequiredComponent)).map((element) => ({ uniqueId: element[0], ...element[1] })).filter((item) => item.projectId === projectData.value._id)
        : [];
    const { views, embeds } = splitProjectViews(projectData.value.ProjectRequiredComponent, userTabs);
    viewsListArray.value = projectDetailPermission.value === null
        ? views.filter((item) => item.keyName !== 'ProjectDetail')
        : views;
    embedViews.value = embeds;
};

function checkSprint(sprintData) {
    let addSprint = false;
    if (!showArchived.value) {
        addSprint = (sprintData?.deletedStatusKey === 0 || sprintData?.deletedStatusKey === undefined) && sprintData._id;
    } else {
        addSprint = (sprintData?.deletedStatusKey === 2) && sprintData._id;
        if (!addSprint && getters['projectData/searchedTasks']?.length) {
            addSprint = getters['projectData/searchedTasks'].filter((task) => task.sprintId === sprintData.id).length;
        }
    }

    return addSprint;
}

async function assignProjects(data = []) {
    await filteredProjects(JSON.parse(JSON.stringify(data)), showArchivedProjects.value, filterFavorites.value);
    nextTick(() => {
        loadingProjects.value = false;
    });
}

watch(showArchivedProjects, (newVal, oldVal) => {
    if (newVal !== oldVal && projectData.value && Object.keys(projectData.value)?.length) {
        loadingProjects.value = true;
    }
});

watch([() => getters['projectData/projects'], showArchivedProjects, route, filterFavorites], ([data]) => {
    localStorage.setItem('favoriteFilter', filterFavorites.value);
    if (data.data && data.data.length) {
        assignProjects(data.data);
    } else if (showArchivedProjects.value) {
        loadingProjects.value = false;
    }
}, { deep: true });

onMounted(() => {
    loadingProjects.value = true;
    dispatchProjects()
        .then(() => {
            nextTick(() => {
                if (getters['projectData/projects'] && getters['projectData/projects']?.data?.length) {
                    if (!route.query?.tab) {
                        if (route.params.id) {
                            const index = projects.value.findIndex((e) => e._id === route.params.id);
                            if (index !== -1) {
                                const viewFind = projects.value[index].ProjectRequiredComponent?.find((e) => e.setAsDefault) || projects.value[index].ProjectRequiredComponent?.find((e) => e.viewStatus) || projects.value[index].ProjectRequiredComponent[0];
                                router.replace({ query: { tab: (viewFind ? viewFind?.keyName : 'ProjectListView'), ...route.query } });
                            }
                        } else {
                            const viewFind = projects.value[0]?.ProjectRequiredComponent?.find((e) => e.setAsDefault) || projects.value[0]?.ProjectRequiredComponent?.find((e) => e.viewStatus) || projects.value[0]?.ProjectRequiredComponent[0];
                            router.replace({ query: { tab: (viewFind ? viewFind?.keyName : 'ProjectListView'), ...route.query } });
                        }
                    }
                }
                loadingProjects.value = false;
            });
        })
        .catch((error) => {
            nextTick(() => {
                loadingProjects.value = false;
            });
            console.error('ERROR: in set projects: ', error);
        });
    if (getters['projectData/projects'] && getters['projectData/projects']?.data?.length) {
        assignProjects(getters['projectData/projects'].data);
    }
    setTimeout(() => {
    }, 1500);
});
onUnmounted(() => {
    // The shell now renders when the socket never connected, so leaving a project must not
    // depend on having one — there is no room to leave in that case anyway.
    if (!socket.value) return;
    socket.value.emit('getRoomList', socket.value.id, (rooms) => {
        const currentSocketRooms = rooms.find((x) => x.includes(socket.value.id) && x.includes('project_sprint_'));
        if (currentSocketRooms) {
            socket.value.emit('leaveProjectSprintForTask', currentSocketRooms);
            const sprintId = currentSocketRooms.split('**')[0].split('_').pop();
            commit('projectData/setGetPaginatedTasksPayload', { data: { projectData, pid: projectData.value._id }, op: 'remove' });
            commit('projectData/setGetTableTaskPayload', { data: { sprintId, pid: projectData.value._id }, op: 'remove' });
            const events = ['taskInsert', 'taskUpdate', 'taskDelete', 'taskReplace'];
            events.forEach((event) => {
                socket.value.off(event);
            });
        }
    });
});

// UPDATE PROJECT DATA ON UPDATES IN DATABASE
watch([projects, route], () => {
    if (projects.value && route?.params?.id && projectData.value && Object.keys(projectData.value).length) {
        if (route.params.id !== projectData.value._id) {
            searchMongoDB();
        }

        if (projects.value && projects.value.length) {
            const index = projects.value.findIndex((x) => x._id == projectData.value._id);
            if (index !== -1) {
                projectData.value = projects.value[index] || {};
            } else {
                projectData.value = projects.value[0] || {};
            }
        }
    }
});

watch(route, () => {
    if (projects.value && route?.params?.id && projectData.value && Object.keys(projectData.value).length && route.params.id !== projectData.value._id) {
        const index = projects.value.findIndex((x) => x._id == route.params.id);
        if (index !== -1) {
            projectData.value = projects.value[index] || {};
        } else {
            router.replace({ name: 'Project', params: { cid: route.params?.cid, id: route.params?.id }, query: { ...route.query } });
            projectData.value = projects.value[0] || {};
        }
    }
});

const sprints = ref([]);

// Header (10b): the sprint in view, the star, the agent chip and the "+ Task"
// request the views listen for.
const headerPlace = computed(() => headerLocation({ folders: projectData.value?.sprintsfolders, sprints: sprints.value, folderId: route.params?.folderId }));
const headerSprint = computed(() => headerPlace.value.sprint);
const headerFolders = computed(() => headerPlace.value.folders);

/* The task views can only say that no task shows; on the page of a folder that holds no list, the missing thing is a list. */
const TASK_VIEWS = ['ProjectListView', 'ProjectKanban', 'TableView'];
const newInProject = ref(null);
const archivedLists = computed(() => archivedListsIn(getters['projectData/projects']?.data, projectData.value?._id)
    .filter((list) => isOwnerOrAdmin(companyUserDetail.value?.roleType) || !list.private || list.AssigneeUserId?.includes(userId.value)));
const folderGone = computed(() => !sprintLoading.value && folderIsGone(getters['projectData/folders']?.[projectData.value?._id], route.params?.folderId));
const openProjectOfGoneFolder = () => router.replace({ name: 'Project', params: { cid: route.params?.cid, id: projectData.value?._id }, query: { tab: route.query?.tab } });
const folderWithNoLists = computed(() => (route.params?.folderId && !route.params?.sprintId && !showArchived.value && !sprintLoading.value && TASK_VIEWS.includes(activeTab.value)
    ? folderWithoutLists(projectData.value?.sprintsfolders, route.params.folderId)
    : null));
/* An empty state is drawn in theme ink, and it replaces the view: a legacy view still needs the light body. */
const bodyOnTokens = computed(() => TOKEN_BODY_TABS.includes(activeTab.value) || Boolean(folderGone.value || folderWithNoLists.value || searchFailed.value));
const canAiAssist = computed(() => canUseAi({ project: projectData.value, permitted: checkPermission('task.task_create', projectData.value?.isGlobalPermission) === true }));
// Only shown where a view actually answers the request (the board injects
// `addTaskRequest`); other views opt in by injecting it too.
const ADD_TASK_VIEWS = ['ProjectKanban'];
const canAddTask = computed(() => ADD_TASK_VIEWS.includes(activeTab.value) && !isCompletedSprint(headerSprint.value) && checkPermission('task.task_create', projectData.value?.isGlobalPermission) === true);
const addTaskRequest = ref(0);
provide('addTaskRequest', addTaskRequest);

const { start: startAgentWatch, stop: stopAgentWatch, summary: agentSummary } = useProjectAgents();
watch(() => projectData.value?._id, (id) => { if (id) startAgentWatch(id); }, { immediate: true });
onUnmounted(stopAgentWatch);


// UPDATE/FILTER SPRINTS ARRAY FOR LISTING
watch([projectData, route, () => getters['projectData/searchedTasks']], () => {
    if (skipWatcher.value) return;
    if (!route.name.toLowerCase().includes('project')) return;
    let tmp = sprints.value;
    if (!projectData.value || !Object.keys(projectData.value).length) return;
    const projectId = route.params?.id ? route.params.id : projectData.value._id;
    let project;
    if (projectSearchText.value === '') {
        project = getters['projectData/projects']?.data?.find((x) => x._id === projectId) || null;
    } else {
        project = getters['projectData/searchedProjects']?.find((x) => x._id === projectId) || null;
    }

    if (!project) return;

    const moved = movedListRoute({ route, project });
    if (moved) {
        router.replace(moved);
        return;
    }

    try {
        if (route.name === 'Projects' || route.name === 'Project') {
            tmp = projectSprintList({ project, showArchived: showArchived.value, includeSprint: checkSprint });
        } else if (route.name.includes('ProjectFolder')) {
            tmp = folderSprintList({
                folders: project.sprintsfolders,
                folderId: route.params.folderId,
                sprintId: route.params.sprintId,
                showArchived: showArchived.value,
                includeSprint: checkSprint,
            });
        } else if (route.name.includes('ProjectSprint')) {
            const sprintsArray = Object.values(project?.sprintsObj || {});
            const sprintIndex = sprintsArray.findIndex((x) => x.id === route.params.sprintId && (!showArchived.value ? (!x?.deletedStatusKey || (x.deletedStatusKey === 2 && isCompletedSprint(x))) : true));
            if (isOwnerOrAdmin(companyUserDetail.value.roleType) || (sprintIndex !== -1 && (!sprintsArray[sprintIndex]?.private || sprintsArray[sprintIndex]?.AssigneeUserId?.includes(userId.value)))) {
                tmp = sprintIndex !== -1 ? [sprintsArray[sprintIndex]] : [];
            } else {
                tmp = [];
            }
        }
    } catch (error) {
        console.error(error, 'Error');
    }

    if (!isOwnerOrAdmin(companyUserDetail.value.roleType)) {
        tmp = tmp.filter((x) => !x?.private || x?.AssigneeUserId?.includes(userId.value));
    }

    tmp = tmp.sort((a, b) => a?.createdAt?.seconds > b?.createdAt?.seconds ? -1 : 1);

    if (searchTask.value) {
        if (getters['projectData/searchedTasks']?.length) {
            if (showArchived.value) {
                tmp = tmp?.filter((x) => getters['projectData/searchedTasks'].filter((y) => inList(y, x.id) || x.isFolder === true || x.deletedStatusKey === 2).length) || [];
            } else {
                tmp = tmp?.filter((x) => getters['projectData/searchedTasks'].filter((y) => inList(y, x.id) || x.isFolder === true).length) || [];
            }
        } else {
            tmp = tmp?.filter((x) => x.isFolder || x.deletedStatusKey === 2);
        }
    }

    tmp = tmp.filter((x) => x && x?.deletedStatusKey !== 1);
    const openedCompleted = (x) => isCompletedSprint(x) && x.id === route.params.sprintId;
    tmp = tmp?.filter((x) => (showArchived.value ? (x?.deletedStatusKey === 2 || x.archiveTaskCount) : !x?.deletedStatusKey || openedCompleted(x)));

    if (!tmp.length && !showArchived.value) {
        if (route.params?.cid && route.params?.id === project.id && ['ProjectListView', 'ProjectKanban', 'Calendar', 'TableView'].includes(route.params?.tab || '')) {
            let tab = route.query?.tab;
            if (!project?.ProjectRequiredComponent?.find((x) => x.keyName === route.query?.tab)) {
                const viewFind = project?.ProjectRequiredComponent?.find((e) => e.setAsDefault) || project?.ProjectRequiredComponent?.find((e) => e.viewStatus) || project?.ProjectRequiredComponent[0];
                tab = viewFind ? viewFind?.keyName : 'ProjectListView';
            }
            if (route.params?.id) {
                router.replace({ name: 'Project', params: { cid: route.params?.cid, id: route.params?.id }, query: { ...route.query, tab } });
            } else {
                router.replace({ name: 'Projects', params: { cid: route.params?.cid }, query: { ...route.query, tab } });
            }
        }
    }
    if (!isEqual(tmp, sprints.value)) {
        sprints.value = tmp;
    }

    if (project && project?.ProjectRequiredComponent?.length) {
        if ((route.query && route.query.tab && (project?.ProjectRequiredComponent.filter((x) => x.keyName === route.query.tab || x.id != route.query.eid).length)) || route.query.tab == 'EmbedView') {
            activeTab.value = route.query.tab;
        } else {
            activeTab.value = route.query.tab ? route.query.tab : 'ProjectListView';
        }
    } else {
        activeTab.value = 'ProjectListView';
    }

    assigneeFilterOptions.value = [];
    let usersArr = [];
    if (project.isPrivateSpace) {
        usersArr = project.AssigneeUserId;
    } else {
        usersArr = users.value.map((x) => x._id);
    }

    usersArr.forEach((x) => {
        if (x !== userId.value) {
            const user = getUser(x);
            if (!user.ghostUser) {
                assigneeFilterOptions.value.push({
                    value: x,
                    label: user.Employee_Name,
                    image: user.Employee_profileImageURL,
                });
            }
        }
    });
    assigneeFilterOptions.value = assigneeFilterOptions.value.sort((a, b) => a.label?.trim()?.toLowerCase().localeCompare(b.label?.trim()?.toLowerCase()));
}, { deep: true });

function getView(val) {
    switch (val) {
        case 'ProjectListView':
            return ProjectListView;
        case 'Comments':
            return Comments;
        case 'ActivityLog':
            return ActivityLog;
        case 'ProjectDetail':
            return projectDetailPermission.value == null ? NotFound : ProjectDetail;
        case 'EmbedView':
            return EmbedViewItem;
        case 'Workload':
            return WorkloadView;
        case 'TableView':
            return TableViewComp;
        case 'Calendar':
            return ProjectListView;
        case 'ProjectKanban':
            return BoardView;
        case 'Reports':
            return ReportsView;
        case 'GanttView':
            return GanttViewComp;
        case 'RecurringTasks':
            return RecurringTasksComp;
        case 'TimelineView':
            return TimelineViewComp;
        case 'MindMapView':
            return MindMapViewComp;
        case 'WhiteboardView':
            return WhiteboardViewComp;
        case 'CanvasView':
            return CanvasViewComp;
        case 'MapView':
            return MapViewComp;
        case 'ProjectDashboard':
            return DashboardViewComp;
        case 'DocsView':
            return DocsViewComp;
        case 'FormsView':
            return FormsViewComp;
        case 'EpicsView':
            return EpicsViewComp;
        case 'BacklogView':
            return BacklogViewComp;
        default:
            return NotFound;
    }
}

// Task detail opens as the global overlay; the route only changes for deep links.
const toggleTaskDetail = (task, close = false, isComment = false) => {
    if (!task || !task._id) return;
    if (close || overlayState.current?.taskId === task._id) return;
    openTask({
        companyId: companyId.value,
        projectId: task.ProjectID || projectData.value?._id,
        sprintId: task.sprintId,
        folderId: task.folderObjId || task.sprintArray?.folderId || '',
        taskId: task._id,
        tab: isComment ? 'activity' : ''
    });
};
provide('toggleTaskDetail', toggleTaskDetail);
provide('isRouteRequired', true);

const users = computed(() => getters['users/users']);
const teams = computed(() => getters['settings/teams']);

const isSidebar = ref(false);
const sidebarTitle = ref('');
const open = (val) => {
    switch (val) {
        case 'filesLinks':
            isSidebar.value = true;
            sidebarTitle.value = t('Projects.files_links');
            break;
        case 'audio':
            isSidebar.value = true;
            sidebarTitle.value = t('Projects.audio_files');
            break;
        case 'searchIcon':
            visible.value = true;
            break;
        default:
            break;
    }
};
const billingPer = ref('');
const projectStartDate = ref({});
const handleEmitProjectRightSide = (action, value) => {
    if (action === 'billingPeriod') {
        projectData.value.BillingPeriod = value;
        billingPer.value = value;
    }
    if (action === 'startDate') {
        projectStartDate.value = value;
    }
    if (action === 'currency') {
        projectData.value.ProjectCurrency = value;
    }
    if (action === 'projectType') {
        if (value?.updateObject?.ProjectType) {
            projectData.value.ProjectType = value?.updateObject?.ProjectType || '';
        }
        if (value?.updateObject?.BillingPeriod) {
            projectData.value.BillingPeriod = value?.updateObject?.BillingPeriod || '';
        }
    }
};

const handleDescription = (value) => {
    isVisibleProjectDetial.value = value;
};
const handleViewName = (value) => {
    if (value === 'Project Details') {
        isVisibleProjectDetial.value = true;
    }
};

function openPermissionSidebar() {
    permissionSidebar.value = true;
}
const handleView = (view) => {
    if (!view?.keyName) return;
    activeTab.value = view.keyName;
    if (route.query.tab !== view.keyName || route.query.view !== viewKeyOf(view)) {
        router.push({
            query: {
                ...route.query,
                epic: undefined,
                tab: view.keyName,
                view: viewKeyOf(view),
            },
        });
    }
};
function handleUnarchived() {
    showArchived.value = false;
    visible.value = !visible.value;
    showArchivedProjects.value = false;
}

// Tour modal handlers (kept inline since they touch local refs)
function updateTourStatusInUser() {
    showDriverSidebar.value = false;
}
function closeModal() {
    showDriverSidebar.value = false;
}

</script>
<style scoped>
@import "./style.css";
</style>
<style>
.viewlist-mobile-dropdown-new .dropdown_option{
    padding: 0px !important;
}
.project__components li{
    list-style: none !important;
}
.mobile-projectlist-icon{
    margin-left: 6px;
    width: 28px;
    height: 28px;
}
.project__requirement{
    color: var(--ink-2);
    padding: 0px 10px 0 2px;
}
.project__requirement img{
    height: 10px;
    width: 12px;
}
.project__name-input{
    height: 20px !important;
    margin-left: 0px  !important;
}
.project__name-error{
    bottom: -10px;
    left: 0px;
}
.view__activeproject-name{
    width:35px;
    height:35px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--ink-2);
}
.phone-view__mark{
    display: inline-flex;
    flex: none;
    margin-left: 8px;
    color: var(--ink-2);
}
.ah-mask-icon.phone-view__icon{
    width: 12px;
    height: 12px;
    vertical-align: middle;
}
.mobile-defaultview-text{
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--brand);
}
.addview__label{
    color: var(--brand);
}
.addview__dropdown{
    border-color: var(--brand);
    background-color: var(--surface) !important;
    margin-bottom: 0px !important;
    bottom: 0px;
}
.project__requirementcomponent-wrapper{
    max-width:120px;
}
.element__rename-id{
    max-width:100px !important;
}
.embeded__element-name{
    width:90px !important;
    margin-right: 4px;
}
.active__pin-img{
   height: 10px;
   width: 10px;
   margin-right: 5px;
}
.embed__options{
    height:20px !important;
    width:15px !important;
}
.save__cancel-img{
    height:10px !important;
    width:15px !important;
}
.search__icon-img{
    top: 3px;
}
.open__watcher{
    height: 30px;
    width: 30px;
}
.board-veiw-main-parent.list-view-body,
.board-veiw-main-parent .task-filtersearchassignee-wrapper {
    background-color: var(--surface);
}
.board-veiw-main-parent .task-assigneesearch-groupbywrapper {
    margin-bottom: 0;
}
.dropdown-image-horizontal{
   right: 10px;
   top: 5px;
}
.search__in{
    line-height: 19px;
}
.saving__avtar-div{
    top: 0px;
    left: 0px;
    background-color: color-mix(in srgb, var(--surface) 87%, transparent) !important;
}
.skelaton__option{
    height: 35px;
}
.empty__skelaton{
   height: 47px;
}
.driver-popover.driverjs-theme .driver-popover-close-btn {
    font-size: 17px !important;
}
.projecttour_driver_modal .cancel__icon-img {
    height: 12px !important;
    width: 12px !important;
}
.projecttour_driver_modal .outline-secondary {
    background: transparent;
    border: none;
    font-size: 16px;
    color: var(--brand);
    cursor: pointer;
}
.projecttour_driver_modal .btn-primary {
    font-size: 16px;
    width: 100px;
}
.progress-container {
  width: 75px;
  height: 75px;
}
.progress-circle {
  width: 90%;
  height: 90%;
  border-radius: 50%;
  display: flex;
  justify-content: center;
  align-items: center;
  position: relative;
}
.progress-circle::before {
  content: "";
  width: 85%;
  height: 85%;
  background-color: var(--surface);
  border-radius: 50%;
  position: absolute;
}
.progress-text {
  position: absolute;
  font-size: 1.3em;
}
</style>

<style scoped>
.projects-red {
    color: var(--danger-ink);
}
.projects-bg-white {
    background-color: var(--surface);
}
.projects-font-weight-400 {
    font-weight: 400 !important;
}
.projects-font-weight-500 {
    font-weight: 500 !important;
}
.projects-font-weight-700 {
    font-weight: 700 !important;
}
.projects-font-size-11 {
    font-size: 11px;
}
.projects-font-size-12 {
    font-size: 12px;
}
.projects-font-size-13 {
    font-size: 13px;
}
.projects-font-size-14 {
    font-size: 14px;
}
.projects-font-size-16 {
    font-size: 16px;
}
.projects-font-size-18 {
    font-size: 18px !important;
}
.projects-font-size-22 {
    font-size: 22px;
}
.projects-notification-tick {
    position: absolute;
    width: 6px;
    height: 6px;
    background-color: var(--danger);
    border-radius: 6px;
    left: 14px;
    top: -6px;
}
.projects-line-height-33 {
    line-height: 33px;
}
.projects-bg-light-gray {
    background-color: var(--surface-2);
}
.projects-GunPowder {
    color: var(--ink-2);
}
.projects-gray81 {
    color: var(--ink-2);
}
.projects-black {
    color: var(--ink);
}
.projects-box-shadow-6 {
    box-shadow: var(--shadow-pop);
}
.projects-form-control {
    height: 30px;
    max-width: 100%;
    width: 100%;
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 0px 10px;
    font-family: var(--font-ui);
    font-weight: 400;
    color: var(--ink-2);
    font-size: 13px;
}
.projects-form-control:focus-visible {
    outline-color: var(--brand)
}
.projects-form-control::placeholder {
    font-weight: 400;
    font-size: 13px;
    color: var(--ink-2);
    line-height: 19.24px;
}
@media(max-width: 767px){
    .projects-form-control {font-size: 14px;line-height: 22px;color: var(--ink-label) !important;}
    .projects-form-control::placeholder {color: var(--ink-2) !important;line-height: 22px !important;}
}
</style>
