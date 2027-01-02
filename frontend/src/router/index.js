import { createRouter, createWebHashHistory } from 'vue-router'
import auth from './auth'
import projects from './projects'
import chat from './chat'
import settings from './settings'
import timesheet from './timesheet'
import milestonesheet from './milestonesheet'
import reports from './reports';
import portfolio from './portfolio';
import customReports from './customReports';
import varianceReport from './varianceReport';
import capacityPlanning from './capacityPlanning';
import integrations from './integrations';
import inbox from './inbox';
import pages from './pages';
import home from './home';
import people from './people';
import ai from './ai';
import automations from './automations';
import workflows from './workflows';
import billing from './billing';
import team from './team';
import trash from './trash'
import marketplace from './marketplace';

import { useCustomComposable } from '@/composable'
import { i18n } from '@/locales/main'
import store from '@/store'
import dashboard from "../plugins/dashboard/router";
import { apiRequestWithoutCompnay, apiRequestWithoutSecure } from '@/services'
import { applyPublicConfig, isManagedHosting, publicConfig } from '@/config/publicConfig'
import { trackPageView } from '@/utils/analytics'
import { isBillingRoute, upgradeTarget } from '@/composable/upgradeLink'
import * as env from '@/config/env';
import Cookies from 'js-cookie'
import { loginReturnPath } from '@/views/Integrations/githubReturn'
import { readSetupStatus, isKnownInstalled } from './setupStatus';
import { isSignInLanding, readSessionUser } from './sessionCheck';
import { markAway } from '@/offline';
import { opensWithoutWorkspace } from './withoutWorkspace';


const routes = [
	...auth,

	// AUTOMATIONS
	...automations,

	// WORKFLOW BUILDER
	...workflows,

	// PROJECT ROUTES
	...projects,

	// PROJECT ROUTES
	...chat,

	// SETTINGS ROUTES
	...settings,
	
	// TIMESHEET ROUTES
	...timesheet,

	//MILESTONE ROUTES
	...milestonesheet,


	// DASHBOARD ROUTES
	...dashboard.dashboardRouter,

	// REPORTS ROUTE
	...reports,

	// PORTFOLIO ROUTE (REP-01)
	...portfolio,

	// CUSTOM REPORTS ROUTE (REP-02)
	...customReports,

	// VARIANCE REPORT ROUTE (REP-04)
	...varianceReport,

	// CAPACITY PLANNING ROUTE (REP-06)
	...capacityPlanning,

	// INTEGRATIONS & AUTOMATION HUB (AUTO-01..07)
	...integrations,
	...inbox,
	...pages,
	...trash,
	...home,
	...people,

	// PROJECT BILLING (handoff 19a-19d)
	...billing,

	// AI AGENT SYSTEM
	...ai,

	// TEAM BOARD (handoff 13h)
	...team,

	// APP MARKETPLACE
	...marketplace,

	// CHANGELOG / WHAT'S NEW ROUTE
	{
		path: '/:cid/whats-new',
		name: 'Changelog',
		meta: {
			title: "What's New",
			requiresAuth: true
		},
		component: () => import(/* webpackChunkName: "changelog" */ '@/views/Changelog/Changelog.vue')
	},
	// requiresAuth is what makes App.vue draw the shell around it. A repeatable param ranks below
	// every /:cid/... route and, unlike (.*), cannot match an empty tail, so /:cid/ still opens Home.
	{
		path: "/:cid/:catchAll+",
		name: "404_in_app",
		component: () => import(/* webpackChunkName: "404" */ '@/views/NotFound'),
		meta: {
			title: '404',
			requiresAuth: true
		}
	},
	{
		path: "/:catchAll(.*)",
		name: "404",
		component: () => import(/* webpackChunkName: "404" */ '@/views/NotFound'),
		meta: {
			title: '404'
		}
	}
]

const router = createRouter({
	history: createWebHashHistory(process.env.BASE_URL),
	routes
})

// const authInst = getAuth();
const {setTitle} = useCustomComposable()
const productName = () => store.getters['brandSettingTab/brandSettings']?.productName;
let titled = null;
const showTitleOf = (to) => {
	titled = to;
	const name = productName();
	setTitle({title: to.meta.titleKey ? i18n.global.t(to.meta.titleKey) : to.meta.title, prefix: name ? `${name} | ` : ''});
};
store.watch(productName, () => titled && showTitleOf(titled));
router.beforeEach(async(to, _, next) => {
	// A fresh instance has nowhere to go but the setup page, and a set-up one must never show it.
	if (!isKnownInstalled()) {
		const setup = await readSetupStatus();
		if (setup && !setup.installed && to.name !== 'Setup') { next({ name: 'Setup' }); return; }
	}
	if (to.name === 'Setup' && isKnownInstalled()) { next({ name: 'Log-in' }); return; }
	if (isBillingRoute(to) && await hostedInstance()) {
		next(upgradeTarget(router, to.params.cid) || { name: 'Home', params: { cid: to.params.cid } });
		return;
	}

	let query = to.query;
	let fullPath = to.fullPath;
	if (to.path == '/business' && to.query.code) {
		Cookies.set('refferCode', to.query.code, { expires: 365 });
		let coded = to.query;
		delete coded.code;
		query = coded;
		fullPath = removeCodeParam(to.fullPath);
	}
	if (isSignInLanding(to)) {
		showTitleOf(to);
		next();
		return;
	}
	const localUserId = localStorage.getItem("userId");
	const { user, unreachable } = await readSessionUser(localUserId, (id) => apiRequestWithoutCompnay('get',`${env.USER_UPATE}/${id}`));
	// Opened with no connection: App.vue draws the offline screen, or the sign-in page says it is offline.
	if (unreachable) {
		showTitleOf(to);
		markAway();
		next();
		return;
	}

	// onAuthStateChanged(authInst, (user) => {
		// CHECK META FOR AUTH REQUIRED
		// const requiresAuth = to.matched.some(record => record.meta.requiresAuth);
		const requiresAuth = to.meta.requiresAuth;
		showTitleOf(to);

		if(user === null && requiresAuth === true) {
			// IF USER IS NOT LOGGED IN AND REQUESTS AUTH REQUIRED PAGE
			next({name: 'Log-in', query: {redirect_url: to.query.github ? loginReturnPath(to) : fullPath}});
			return;
		} else if(user !== null && requiresAuth === false) {
			// IF USER IS LOGGED IN AND REQUESTS NO AUTH REQUIRED PAGE
			if(to.meta.title === 'Support' || opensWithoutWorkspace(to)){
				next();
			}else if(!user?.AssignCompany?.length){
				next({name: "Create_Company", query: query});
			}else{
				next({name: "Home", params: {
					cid: localStorage.getItem('selectedCompany') ? localStorage.getItem('selectedCompany') : '',
				}, query: query});
			}
			return;
		} else {
			next();
			return;
		}
	// })
})

router.afterEach((to, _, failure) => {
	if (!failure) trackPageView(to);
})

/* A deep link can arrive before App.vue has asked for the public config. */
async function hostedInstance() {
	if (!publicConfig.loaded) {
		await apiRequestWithoutSecure('get', env.INSTANCE_PUBLIC_CONFIG).then((res) => applyPublicConfig(res?.data?.data || {})).catch(() => {});
	}
	return isManagedHosting();
}

function removeCodeParam(url) {
    const [path, queryString] = url.split("?");
    if (!queryString) return url;

    const params = new URLSearchParams(queryString);
    params.delete("code");

    return params.toString() ? `${path}?${params.toString()}` : path;
}

export default router;
