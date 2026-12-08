# 📊 મારા નવા Features vs Staging (harmit001) — Comparison Report

**તારીખ:** 28 Nov 2026  •  **Area:** Connectors / MCP / Ask AI / Agents

| | |
|---|---|
| **મારી branches** | `feat/task-110-connector-tool-permissions`, `feat/task-112-connectors-ask-which-app` |
| **Base** | `staging` — connectors નો foundation harmit001 નો છે |
| **મારા commits** | 9 (task-112 માં task-110 ના બધા commits આવી જાય છે) |
| **Diff** | 149 files, +6,362 / −3,418 |
| **Status** | હજુ staging માં merge થયું નથી (PR 1845 review માં) |

> 🎯 **આ report નો હેતુ:** મારા features harmit001 ના connectors ઉપર ઉમેરાશે. એટલે દરેક feature માટે બતાવ્યું છે કે staging માં **હાલ શું છે** અને મારા feature પછી **શું બદલાશે**. છેલ્લે મારા **best features** અને **weak points** કારણ સાથે આપ્યા છે.

---

## 1️⃣ Feature-by-Feature Comparison

### 🔐 1. Per-tool Permissions — Task 110 (`c80a208ea`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| Tool control | `toolsOff`: ફક્ત **on / off** | **Always allow / Needs approval / Off**, 3 levels |
| નવા tool નો default | Maintainer review ન કરે ત્યાં સુધી off | **Needs approval** (`74f745a9b`) |
| કોણ બદલી શકે | Connection નો owner | ફક્ત connection નો owner. Agents ને refuse કરવામાં આવે છે |
| જૂનો data | — | **Migration 088**: `toolsOff` ને Off permission માં ફેરવે છે |

### 🔎 2. Live Tools On-demand — Task 111 (`0a1c68853`, `0af71a941`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| Tools ની list | Catalog માં પહેલેથી લખેલી. Maintainer `connector-tool-shapes.js` થી **pin** કરે ત્યાં સુધી tool off રહે | App ના server પરથી **live list**, જરૂર પડે ત્યારે |
| નવું app જોડ્યા પછી | Maintainer ના કામની રાહ જોવી પડે | તરત વાપરી શકાય |
| App સુધી ન પહોંચાય ત્યારે | Tool "missing" તરીકે refuse થતું | **"Unreachable"** સાચો message |

### 🏢 3. Workspace App Switch (`c80a208ea`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| Admin control | Members' connections અને limits | Owner/admin આખી **app workspace માટે off** કરી શકે. Tools listings માંથી નીકળી જાય, calls અને નવા connections refuse થાય |
| Tracking | — | **Audit** થાય અને socket પર **emit** થાય |

### 🤖 4. Agents અને Connector Tools (`c80a208ea`, `0a1c68853`, `74f745a9b`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| Agent ને કયા tools મળે | ફક્ત agent ના settings માં **tick કરેલા** tools | Tick નો નિયમ યથાવત્ રહે છે. ઉપરાંત tools live શોધાય છે, અને ફક્ત run કરનાર person પાસે available હોય તેવી apps માંથી જ |
| Live app નું tool | — | Agent નવું **tick ન કરી શકે**. પહેલેથી હોય તે tick રહે |
| Agent નો write | Approval card | **હંમેશા approval** માં, permission ગમે તે હોય |

### ✅ 5. Needs-approval Read (`8ca8b5698`, `9df3c8e83`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| Approval | ફક્ત writes માટે | **Read** પણ approval માગી શકે, અને approve થયા પછી **એક જ વાર** ચાલે |
| Result કોને દેખાય | — | **ફક્ત connection ના owner** ને. બીજા member, agent અને socket ને "hidden" |
| Quota | — | Owner ના daily **read quota** માં ગણાય, write quota માં નહીં |

### ✍️ 6. Ask થી MCP Apps માં Change (`8e1fa75c6`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| Notion / GitHub / Supabase માં write | `live_write` તરીકે **refuse** થતું | Owner માટે **proposal** બને છે, અને approve થયા પછી એક વાર ચાલે છે |
| Proposal નું title | Tool નું આખું description | **"<app>: <tool>"** |
| App refuse કરે ત્યારે | "could not be done" | App નું **પોતાનું કારણ** |

### 🎯 7. Ask Which App — Task 112 (`65f9d3ed2`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| App નું નામ ન આપ્યું હોય | `@app` લખો અથવા app નું નામ ટાઈપ કરો | Ask બધી connected apps માંથી pick કરે. **એક કરતાં વધુ fit થાય તો user ને પૂછે છે** અને ત્યાં સુધી કંઈ call કરતું નથી |
| બે apps માં change | — | આવો agent proposal **approve થઈ શકતો નથી** |

### 💬 8. Chat માં Approve — Task 112 (`0fc55acb4`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| Approval ક્યાં થાય | ફક્ત **Inbox** માં | **Chat માં જ** Approve / Decline, result અને link સાથે |
| Inbox માં જઈને પાછા આવો તો | — | Conversation બચી રહે છે |
| Confirmation flag | — | Change file થાય ત્યારે જ set થઈ જાય છે |

### 🧩 9. Custom MCP Servers — Task 113 (`0fc55acb4`)

| | Staging (harmit001) | મારું feature |
|---|---|---|
| Tools | Reviewer દરેક tool ચાલુ કરે (`CustomServerTools.vue`) | **Per-connection tools model**, catalog apps જેવું જ |

### 🐞 10. Bug Fixes (`8e1fa75c6`)

| Bug | Fix |
|---|---|
| Plan mode માં `@` chips drop થતા | Project, list, person, task અને doc હવે planner સુધી પહોંચે છે |
| Plan mode માં Stop કામ કરતું નહોતું | Request abort થાય છે, અને server proposal file કરતો નથી |
| Plan બીજી language માં આવતો, due date description માં જતી | Temperature 0, sentence ની language, date `dueDate`/`startDate` માં |
| `MONGODB_URL` માં `tls=true` જેવી query હોય ત્યારે DB connection fail | Tenant, agenda, agent memory અને company delete, ચારેય માટે fix |

---

## 2️⃣ મારા Best Features (કારણ સાથે)

| Rank | Feature | કેમ best છે (Reason) |
|---|---|---|
| 🥇 1 | **Live tools on-demand** | Staging માં MCP apps ના tools maintainer pin કરે ત્યાં સુધી **off** રહેતા, એટલે Notion, GitHub જેવી apps જોડ્યા પછી પણ practically કામ ન કરતી. મારા feature થી app જોડો એટલે તરત વાપરી શકાય. **Connectors ને ખરેખર usable બનાવનાર feature આ છે.** |
| 🥈 2 | **3-level per-tool permission** | On/off કરતાં ઘણું વધુ control મળે છે. User કહી શકે કે "આ tool વાપરો, પણ પહેલાં મને પૂછો". નવું tool default માં approval માગે છે, એટલે **safe by default** છે. |
| 🥉 3 | **Ask થી MCP apps માં change** | પહેલાં Ask ફક્ત read કરી શકતું. હવે approval પછી ખરેખર Notion page, Supabase table કે GitHub repo બને છે. Ask હવે **ફક્ત જવાબ નહીં, કામ** પણ કરે છે. |
| 4 | **Approved read ની privacy** | Approve થયેલા read નું result ફક્ત owner ને દેખાય છે. નહીંતર owner નો **private app data** proposal list કરી શકનાર દરેક વ્યક્તિ સુધી પહોંચી જાત. Security નો મહત્વનો gap બંધ થયો. |
| 5 | **Chat માં જ Approve** | Inbox માં જવું પડતું નથી, એટલે **એક જ જગ્યાએ પૂરું flow** થાય છે. Result અને link તરત મળે છે. |
| 6 | **Ask which app** | અનેક apps fit થાય ત્યારે Ask અંદાજે ખોટી app માં change કરતું નથી. **ખોટા app માં write થવાનું જોખમ** ઘટે છે. |
| 7 | **`MONGODB_URL` + TLS fix** | Atlas જેવા managed DB (`tls=true`, `replicaSet`) પર app **ચાલુ જ ન થાય** એવો production bug હતો. |
| 8 | **Workspace app switch** | Admin એક click માં આખી app બંધ કરી શકે, અને તે audit થાય છે. Emergency માં ઉપયોગી. |

---

## 3️⃣ મારા Weak Points (કારણ સાથે)

| # | Weak point | કેમ weak છે (Reason) | સુધારાનો રસ્તો |
|---|---|---|---|
| 1 | **Pre-review gate કાઢી નાખ્યો** | harmit001 ના design માં review થયા વગર કોઈ tool AI સુધી પહોંચતું નહોતું, અને server નો text ફક્ત reviewer ને દેખાતો. Live tools માં app server જે tool અને description આપે તે સીધું આવે છે. **Malicious કે બદલાયેલા server** સામે આ ઓછું કડક છે. | Needs approval default અને "changed" flag છે, પણ tool description model સુધી કેવી રીતે જાય છે એ review માં સ્પષ્ટ કરો |
| 2 | **મોટો diff, harmit001 નો code બદલે છે** | 149 files, −3,418 lines. `toolsOff`, `mcpTools.js`, `connector-tool-shapes.js`, `CustomServerTools.vue` કાઢી નાખ્યા. Staging સાથે **merge conflict અને regression** નું જોખમ વધારે છે. | Merge પહેલાં staging rebase, connectors અને agents ના tests, અને harmit001 સાથે review |
| 3 | **Live server પર આધાર** | દરેક listing માટે app ના server ને પૂછવું પડે છે. Server ધીમું કે બંધ હોય તો tools મળતા નથી, અને **latency** વધે છે. | Timeout (`LIST_TIMEOUT_MS`) છે. Listing નું caching વિચારી શકાય |
| 4 | **Ask approval-wait reads નો જવાબ આપી શકતું નથી** | Read "Needs approval" પર હોય તો Ask તેને છોડી દે છે. User ને જવાબ મળતો નથી, ફક્ત message મળે છે. | Ask માંથી જ read approval માગવાનો option |
| 5 | **Permission ફક્ત connection નો owner બદલી શકે** | Admin ને members ના tools માટે **central policy** નથી, ફક્ત આખી app off કરી શકે છે. મોટી team માં દરેક member એ પોતે set કરવું પડે છે. | Workspace-level default permission |
| 6 | **બે apps વાળો agent proposal approve થતો નથી** | Safety માટે સાચું છે, પણ જે કામ ખરેખર બે apps માં કરવાનું હોય તે **અટકી જાય** છે. | Proposal ને app પ્રમાણે split કરવો |
| 7 | **Ask which app એક extra step ઉમેરે છે** | App નું નામ ન આપો તો user એ એક વધુ વાર જવાબ આપવો પડે છે. | Last used app યાદ રાખવી |
| 8 | **એક commit માં ઘણું બધું** | `8e1fa75c6` માં નવું feature અને 6 bug fixes સાથે છે. **Review અને revert** કરવું અઘરું બને છે. | આગળથી feature અને fixes અલગ PR માં (DB fix માટે `30d687631` માં આ શરૂ કર્યું હતું) |
| 9 | **Review rounds** | PR 1845 માં review અને re-review ના findings આવ્યા (`74f745a9b`, `8ca8b5698`, `9df3c8e83`). બધા fix થયા છે, પણ પહેલી વાર ઘણા edge cases રહી ગયા હતા. | Self-review checklist: approval, quota, privacy |

---

## ⚖️ નિષ્કર્ષ

- harmit001 એ connectors નો **foundation** બનાવ્યો: MCP transport, apps, sign-in, Connectors screen અને agent ticks.
- મારા features તે foundation ને **usable** (live tools, Ask થી writes) અને **safe** (3-level permission, read privacy, workspace switch) બનાવે છે.
- **સૌથી મોટું જોખમ:** pre-review gate નીકળી જવો અને મોટો diff. Merge પહેલાં આ બે points PR 1845 માં સ્પષ્ટ કરવા જરૂરી છે.

---

> ℹ️ **Note:** આ comparison commit messages, diff stats અને connectors ના code ના આધારે છે. બધા features app ચલાવીને ફરી test કર્યા નથી.
