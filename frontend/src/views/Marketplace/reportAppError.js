import { apiRequest } from '@/services';

/* For the app's developer only: the person using it is not told when a report could not be sent. */
export async function reportAppError(pluginId, error) {
    try {
        await apiRequest('post', `/api/v2/plugins/${encodeURIComponent(pluginId)}/errors`, error);
    } catch {
        return;
    }
}
