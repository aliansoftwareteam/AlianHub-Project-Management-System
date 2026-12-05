export default [
    {
        path: '/:cid/marketplace',
        name: 'Marketplace',
        meta: {
            title: "App Marketplace",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: "Marketplace" */ '@/views/Marketplace/MarketplacePage.vue'),
    },
    {
        path: '/:cid/marketplace/:pluginId',
        name: 'PluginDetail',
        meta: {
            title: "Plugin Detail",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: "Marketplace" */ '@/views/Marketplace/PluginDetail.vue'),
    },
    {
        path: '/:cid/app/:pluginId',
        name: 'PluginPage',
        meta: {
            title: "Plugin",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: "Marketplace" */ '@/views/Marketplace/PluginPage.vue'),
    },
]
