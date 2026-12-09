export default [
    {
        path: '/:cid/marketplace',
        name: 'Marketplace',
        meta: {
            titleKey: "Marketplace.title",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: "Marketplace" */ '@/views/Marketplace/MarketplacePage.vue'),
    },
    {
        path: '/:cid/marketplace/:pluginId',
        name: 'PluginDetail',
        meta: {
            titleKey: "Marketplace.plugin_detail_title",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: "Marketplace" */ '@/views/Marketplace/PluginDetail.vue'),
    },
    {
        path: '/:cid/app/:pluginId',
        name: 'PluginPage',
        meta: {
            titleKey: "Marketplace.plugin_page_title",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: "Marketplace" */ '@/views/Marketplace/PluginPage.vue'),
    },
]
