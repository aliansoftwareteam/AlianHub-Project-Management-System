export function workspaceSwitchRoute(route, cid) {
    const { cid: from, ...ids } = route?.params || {};
    if (!from) return { name: route?.name, params: { cid: '' } };
    // A link into another workspace already carries that workspace's ids.
    if (from === cid) return { name: route.name, params: { cid, id: ids.id || '' } };
    if (!Object.values(ids).some((value) => value?.length)) return { name: route.name, params: { cid } };
    return { name: route.path.includes('/project/') ? 'Projects' : 'Home', params: { cid } };
}
