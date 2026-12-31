import { useStore } from "vuex";
import * as env from "@/config/env";
import { apiRequest } from "@/services";
import { plainGroupValue } from "@/views/Projects/composables/taskGroupIndex";
import { tabUpdateMarker } from "@/utils/taskUpdateMarker";

const GAP = 65536;

/* What the drop's own column says about the card, so the stored copy matches it before the server's event arrives. */
function columnFields(column, groupValue, marker) {
    const own = { updateToken: tabUpdateMarker(marker), islocalSnapStop: true };
    if (groupValue === 0) return { status: { text: column.name, key: column.key, type: column.type }, statusType: column.type, statusKey: column.key, ...own };
    if (groupValue === 1) return { AssigneeUserId: column.value !== "" ? column.value.split("_") : [], ...own };
    if (groupValue === 2) return { Task_Priority: column.value, ...own, Updated_At: new Date() };
    if (groupValue === 3) return { DueDate: new Date(column.searchValue * 1000), ...own, Updated_At: new Date() };
    return undefined;
}

/* `cards` already has the dropped card at `index`. A card takes its place from the one above it, or from the one below when it is first. */
export function dropPlace(cards, index, indexName) {
    const alone = cards.length <= 1;
    if (alone) return { shown: 0, relevant: 0, isFirst: index === 0, isFirstWithRecord: false };
    if (index === 0) return { shown: cards[1][indexName] - GAP, relevant: cards[1][indexName], isFirst: true, isFirstWithRecord: true };
    const above = cards[index - 1][indexName];
    return { shown: index + 1 === cards.length ? above + GAP : (above + cards[index + 1][indexName]) / 2, relevant: above, isFirst: false, isFirstWithRecord: false };
}

/* Saves where a dropped card stands in its column. `groupValue` is a ref, `listId` a getter; `fields` are values already saved that the column alone would get wrong. */
export function usePlaceCard({ projectData, groupValue, listId }) {
    const { commit } = useStore();

    return function placeCard({ element, index, column, cards, fields = {} }) {
        const { shown, relevant, isFirst, isFirstWithRecord } = dropPlace(cards, index, column.indexName);
        const marker = new Date().getTime();
        const updateData = { ...columnFields(column, groupValue.value, marker), ...fields };
        return apiRequest("post", env.UPDATA_TASK_INDEX, {
            relevantIndex: relevant,
            projectId: element.ProjectID,
            companyId: element.CompanyId,
            taskId: element._id,
            isFirst,
            isFirstWithRecord,
            indexName: column.indexName,
            sprintId: element.sprintId,
            relevantKey: plainGroupValue(column.searchValue),
            searchKey: column.searchKey,
            taskKey: element.TaskKey,
            updateData
        }).then(() => {
            commit("projectData/mutateTaskForDragAndDrop", {
                pid: projectData.value._id,
                sprintId: listId(),
                task: { ...element, ...updateData, [column.indexName]: shown, updateTimeStamp: marker }
            });
        }).catch((error) => console.error("ERROR in update project history: ", error));
    };
}
