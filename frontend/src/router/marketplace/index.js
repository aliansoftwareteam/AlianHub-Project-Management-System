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
        path: '/:cid/marketplace/category/:category',
        name: 'MarketplaceCategory',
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
        path: '/:cid/project/:projectId/plugins',
        name: 'ProjectPlugins',
        meta: {
            titleKey: "Marketplace.manage_plugins",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: "Marketplace" */ '@/views/Marketplace/ProjectPluginToggle.vue'),
        props: true,
    },
    {
        path: '/:cid/apps',
        name: 'Apps',
        meta: {
            titleKey: "Marketplace.apps",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: "Marketplace" */ '@/views/Marketplace/AppsPage.vue'),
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
