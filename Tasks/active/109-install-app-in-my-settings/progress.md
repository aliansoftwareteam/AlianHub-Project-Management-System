# Progress: Install app in My settings

## Checklist
- [x] `installPrompt.js`: `installedNow`, `installState()`; `resetInstallPrompt` clears both
- [x] `InstallAppSection.vue` card in My settings, before Active sessions
- [x] Header **Install app** button through `<Teleport to="#top_section">` while an offer is held
- [x] i18n: 10 `Settings.install_*` keys in `en.js`, `npm run i18n:backfill`, Safari line clarified in every locale
- [x] Unit tests: `frontend/tests/unit/installAppSection.spec.js` (13), header tests in `agentPreferences.spec.js` (2)
- [x] Docs: user guide (`docs-site/user-guide/settings.md`), developer guide (`docs/DEVELOPER-GUIDE.md`,
      `docs-site/developer/frontend.md`), test cases (`.claude/test-cases/PWA.md` PWA-15 to PWA-19)
- [x] Phone instructions: `ios` and `firefoxAndroid` states, 2 keys backfilled, 8 more unit tests, PWA-20 to PWA-22
- [ ] Android, iPhone and iPad checked by hand over HTTPS (PWA-20 to PWA-22)
- [ ] Safari on a Mac checked by hand over HTTPS (Add to Dock, then the Dock app's card)
- [x] Merged into staging; build number recorded in `docs/BETA-LOG.md` in the follow-up docs PR

## Last step
PR 1859 into staging is open. Everything but Safari on a real Mac is verified. Next: the owner checks Safari over
`https://` on a Mac; if the Dock app's card does not say "You're using the installed app.", look at
`isStandalone()` in `installPrompt.js`.

## Blockers
None.

## PR
PR 1859 into staging: https://github.com/aliansoftwareteam/AlianHub-Project-Management-System/pull/1859 —
branch `feat/install-app-settings`, commit `feat(settings): add Install app option to My settings`.

## Log

### 2026-12-04
- Task defined with the owner: the browser's install offer as a button in My settings, for Windows, macOS and
  Ubuntu; uninstall left out (no browser API).
- Built the card, the header button and the shared state; 31 install-related unit tests pass;
  `i18n:check` and `style:check` pass.
- Full frontend suite: the failures match staging (Windows paths, phone-size CSS); `appWithoutWorkspace.spec.js`
  failed once and passes on its own (timing). No regression.
- Checked by hand:
  - Built-in Chromium (Windows, localhost): card shows the Chromium line; no console errors from the change.
  - Owner's Chrome on Windows: button shows and installs.
  - Ubuntu 24.04 in Docker (Playwright image): Chromium 153 shows the card and header buttons once the browser
    holds an offer (a normal profile; Chromium never offers install in incognito, `in-incognito`); Firefox 155
    shows the Firefox line and no header button.
  - LAN address over plain HTTP (`http://192.168.0.198:8081`): card shows the HTTPS line, as designed.
- Not checked: clicking inside the browser's native install dialog from automation; Safari on a Mac.
- Local testing notes: a LAN origin must be in `CORS_ORIGINS` or login answers 403 "Origin not allowed."; Safari
  testing from another machine needs HTTPS (a mkcert certificate behind a small relay), since an install needs a
  secure address.

- Added phone instructions after the owner asked about Android and iOS: the iPhone card showed the Mac
  "File → Add to Dock" line and Firefox on Android said it cannot install. New states `ios` (checked before
  any browser, since Chrome and Firefox on iOS are WebKit) and `firefoxAndroid`; keys `install_ios` and
  `install_firefox_android`. Install specs: 34 tests pass. Not yet checked on a real phone.

### 2026-12-05 — released
- Merged into `staging` in PR #1859 (build 14.47.0-beta.10) and released in v14.47.0. Build recorded in `docs/BETA-LOG.md` by PR #1864. Still open: the hand checks on Android, iPhone, iPad and Safari on a Mac.
