# UI/UX Pro Max for DeepSeek Harness

**`@chonwai/dsh-uupm`** 把 [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
設計智慧技能打包成 DeepSeek Harness（DSH）bundle。它 vendor 上游的 skill 內容、17 個
catalog 檔、22 個 stack CSV 與 Python 搜尋腳本，並把 `ui-ux-pro-max` 註冊成一個
runtime skill，指令中的 `scripts/search.py` 會換成本套件自己的絕對路徑。

Vendored 的樹是 upstream `main` @ `4f2dbb67`（2026-11-08），比已發布的 `v2.15.0`
tag（`a38d04c3`）晚 80 個 commit；上游 `skill.json` 仍標示 `2.15.0`，所以這棵樹
比 release 新。釘的是 commit，不是 tag（見 [NOTICE](NOTICE)）。

這是獨立的社群整合，與 UI/UX Pro Max 專案及 DeepSeek 皆無隸屬或背書關係。MIT
授權、沒有 runtime 依賴、沒有 build step、沒有 telemetry。

**Scope 規則（先讀這條）：** 本 bundle 註冊在 host/global skill layer。Web app 把
`skill-filesystem` 掛在 agent preset 的 scope 裡，並停用 host 層的 filesystem
row；因此 `~/.agents/skills`、`$DSH_HOME/skills` 或專案 `.agents/skills` 底下的
檔案層副本位於**更近的 preset layer**，會直接贏得同名 skill——**bundle 無法蓋過
它**。要讓 bundle 生效，必須把檔案層副本移出 skills root；見下方
〈從檔案層安裝遷移〉。Profile 已安裝不等於 catalog 的勝出條目是 bundle。

## 這個 bundle 是什麼

- **一個 skill，掛載時才註冊。** `lib/index.js` 讀取 vendored 的
  `skills/ui-ux-pro-max/SKILL.md`，把 17 個 `{{SCRIPT_PATH}}` 巨集換成本套件
  `scripts/search.py` 的絕對路徑，再呼叫
  `ctx.skills.register({ name, description, source: 'bundled', content,
  resourceBase: { kind: 'directory', path: skillDir } })`。模型看到的是上游
  工作流程加上可用的絕對指令路徑；`resourceBase` 讓它能取用 `data/` 與 `scripts/`。
- **Vendored 資料與腳本。** `data/**` 與 `scripts/**` 與 [NOTICE](NOTICE) 記錄的
  上游 checkout 位元組相同（sha256 釘在 [checksums.txt](checksums.txt)），只排除
  `__pycache__`、`*.pyc` 與上游 repo-only 的 `scripts/tests/`。`validate_data.py`
  是隨附的資料閘門；上游 unittest 測試套件不隨附（見〈上游已知限制〉）。
- **Skill 內容是產生的，不是手改的。** `tools/vendor-upstream.sh` 從上游 base
  template 與 generic-agent platform manifest 產生 `SKILL.md`。與上游唯一的差異
  是解析掉的 `{{TITLE}}`、`{{DESCRIPTION}}`、`{{QUICK_REFERENCE}}` 巨集，以及
  刻意保留未解析的 `{{SCRIPT_PATH}}` token；沒有任何文字被改寫。
- **Plugins 頁面資訊。** `locale/en.json`、`locale/zh.json` 與原創 `icon.svg`
  讓 bundle 在 Plugins 頁有標題與說明的卡片。
- **刻意維持小面積。** 沒有 client half、沒有 composer pill、沒有
  settings/Config schema、沒有 system prompt 區段、沒有 hooks、沒有 telemetry。
  Host half 只讀自己套件內的檔案。

## 為什麼用 bundle，而不是手動複製 skill 檔

| | 把產生好的 skill 複製到 `~/.agents/skills` | 本 bundle |
|---|---|---|
| 出現在 **Plugins** 頁 | 不會 | **會**：bundle 卡片含標題、說明、開關與移除 |
| 腳本路徑 | 每台機器要自己改寫 | 掛載時依套件位置替換 |
| 開關與移除 | 手動刪檔 | Plugins 頁開關／移除 |
| 版本管理 | 自己記 checksum | 套件版本 + `checksums.txt` 釘選 |
| 更新 | 手動重複複製 | 一支腳本重新 vendor，重裝即可 |

如果你完全不需要 plugin 生命週期，檔案層安裝仍然比較簡單。這個 bundle 是給
想要「隨套件到貨、位元組有釘選、更新路徑有文件」的人。

## 需求

- DeepSeek Harness **0.4.0-rc.1**（`engines.dsh: "^0.4.0-rc.1"`）。
- Node.js **>= 22** 為本套件需求；DSH 0.4 的 host 需要 Node `^24.22.3 || >=26.13.1`。
- 執行 skill 的 CLI 搜尋需要 **Python 3**（`python3 --version`）。腳本只用標準庫，
  沒有第三方套件、不連網。沒有 Python 時 skill 內容仍可載入，但 `search.py`
  指令無法執行；上游內容會要求模型請你自行安裝 Python，不會自己動手。
- 一個受管理的 DSH profile（Desktop app 的 `desktop` profile，或 CLI 管理的
  profile）。Desktop app 的 profile 由 app 管理：請從 Web **Plugins** 頁或
  `plugin_manager` 工具安裝，不要在終端機用 `dsh plugin add`。

## 安裝

三種方式都寫在 [INSTALL.md](INSTALL.md)：

1. **Plugins 頁（建議）**：Plugins → Add plugin → 安裝第三方外掛 → 貼上這個
   目錄的絕對路徑。
2. **`plugin_manager` 工具**：
   `plugin_manager(action: "install_bundle", target: "/abs/path/to/dsh-uupm")`。
3. **本機開發 link（僅 CLI 管理的 profile）**：
   `dsh plugin add /abs/path/to/dsh-uupm` 會 link checkout。

**安裝或切換 bundle 後要重啟 DSH。** Profile bundle rows 是在 DSH host 開機時
compose 的；新 session 或頁面重載不會重新 compose，`plugin_manager` 顯示
installed/enabled 只代表 profile 狀態正確，不代表執行中的 host 已經掛載這個 row。
詳見 [INSTALL.md](INSTALL.md#4-verify-after-restart)。

套件刻意設為 `private`：v1 從本機 checkout 安裝，沒有 npm 發布計畫。

## 你會得到什麼

- Session skill catalog 裡的 `ui-ux-pro-max`（runtime provider）。描述使用上游的
  清單：80 種可搜尋風格（51 種 active）、192 組產品配色／推理 profile、74 組字體
  搭配、25 種圖表、17 組 GSAP preset、105 列圖示（100 個 curated icons + 5 列
  guidance）、22 個技術棧。
- 上游工作流程：`--design-system`、`--domain`、`--stack`、design dials、RTL 支援、
  app-UI 檢查清單，全部照上游原文。
- 可直接執行的指令，例如：

  ```bash
  python3 /abs/path/to/dsh-uupm/skills/ui-ux-pro-max/scripts/search.py \
    "fintech dashboard" --design-system
  ```

- 沒有常駐 instruction 文字：與 rules bundle 不同，這個套件在 skill 被載入前不會
  佔用每個 request 的成本。

## skill layer 如何解析這個名稱

DSH 原始碼的三個事實在決定 Web session 看到哪一份 `ui-ux-pro-max`：

1. `@deepseek-ai/dsh-web-app/presets/standard.patch.yml` 把 `skill-filesystem`
   掛在 **agent preset 的 scope** 裡。
2. `@deepseek-ai/dsh-web-app/cordis.patch.yml` **停用 host 層的
   `skill-filesystem` row**（註解明寫 "presets own local discovery"）。
3. `@deepseek-ai/dsh-skill` 合併 global layer 與觀看 scope 的 chain：
   **最近一層的同名條目直接勝出**；rank 只在同一層內排序重複名稱。

本 bundle 是 host row，註冊在 **global layer**。任何位於 `~/.agents/skills`、
`$DSH_HOME/skills` 或專案 `.agents/skills` 的檔案層 `ui-ux-pro-max`，都會被
preset 的 filesystem provider 掃到，因此位於**更近的 scoped layer**，無條件勝出。
bundle 蓋不過它，catalog 條目仍是檔案副本（本機舊副本是 79/50/119）。把檔案副本
移出 skills root 後，bundle 會**即時**浮現（filesystem watcher 在下一個 pre-step
刷新 catalog）；但「安裝 bundle」本身仍需重啟 host。

本 bundle 的資料比本機舊副本新：舊副本是 `main@56ea9cf`（79 種可搜尋風格／50
active／119 條 UX 準則），bundle 是 `main@4f2dbb67`（80／51／120）。

## 從檔案層安裝遷移（bundle 要生效的必要步驟）

預檢——印出警告就代表檔案副本會蓋過 bundle：

```bash
test -d ~/.agents/skills/ui-ux-pro-max && echo "WARNING: file-level copy will shadow the bundle"
```

備份並把副本移出 preset 會掃描的每一個 skills root：

```bash
mkdir -p ~/.dsh-backup
mv ~/.agents/skills/ui-ux-pro-max ~/.dsh-backup/ui-ux-pro-max-$(date +%F)
test -d "${DSH_HOME:-$HOME/.dsh}/skills/ui-ux-pro-max" && \
  mv "${DSH_HOME:-$HOME/.dsh}/skills/ui-ux-pro-max" \
     ~/.dsh-backup/ui-ux-pro-max-dsh-$(date +%F)
```

專案內的 `<repo>/.agents/skills/ui-ux-pro-max` 也要一併移出。bundle 驗證通過前
不要刪除備份。

移除會由 filesystem watcher 接手：等下一個 pre-step（或送出一則訊息），
`skill("ui-ux-pro-max")` 就應該顯示
`Base directory: …/dsh-uupm/skills/ui-ux-pro-max` 與 80/51/120 描述，不需要重啟
DSH。重啟仍然是**安裝 bundle** 的必要條件，而且在 scoped 副本存在時，重啟也不會
讓 bundle 勝出。本套件不會替你刪除、搬移或修改檔案副本；這是手動遷移。

## v1 刻意不做的事

先講清楚，避免有人空等：沒有 composer pill 或其他 client UI、沒有
settings/Config schema 或選項、沒有 system prompt 區段、沒有 telemetry、沒有上游
CLI，也沒有上游另外六個 sub-skill（`banner-design`、`brand`、`design`、
`design-system`、`slides`、`ui-styling`）。不發布 npm：套件維持 `private`，從
checkout 安裝。

## 上游已知限制（2026-11-09 審計）

以下是 vendored 上游資料與腳本的性質，不是 bundle 的缺陷。它們是 2026-11-09 對
本套件副本實測的結果，請當成使用指引；除非偏離上游，我們無法修正。

- **`--design-system` 會靜默 fallback 到通用系統。** 離題、空查詢或非英文查詢
  不會回「沒有匹配」，而是回一份看起來很確定的完整設計系統：`"kubernetes
  ingress"` 得到 category `General`、pattern `Hero + Features + CTA`；
  `"電商後台 深色 儀表板"` 得到同一個預設；JSON 沒有 `fallback` 或 `confidence`
  旗標（只有 `design_system.reasoning_default` 是線索）。請把 design-system
  輸出當成待驗證的提案，不是命中。
- **`--domain google-fonts` 檢索不可靠。** 分類欄位稀疏（`Classifications` 約
  55%、`Variable Axes` 約 28%），BM25 退化成類別匹配：`"geometric sans"` 的
  top-1 是 `Noto Sans Lycian`，`"geometric sans variable"` 的 top-1 是
  `Noto Emoji`。字體建議請人工確認。
- **高 `--variance` 可能蓋過產品適配。** 對 internal analytics dashboard 用
  `--design-system --variance 8` 會選到 `Brutalism`（Best For 是設計作品集與
  反主流品牌），但 pattern 與配色仍是企業風。dials 調的是風格、不是相關性；
  請把想要的方向寫進 query，不要只靠高 variance。
- **「105 icons」是高估。** `icons.csv` 有 105 列：100 個 curated icons +
  4 列 `Style Config` + 1 列 `Guideline`。請當成約 100 個圖示；多出的列是有用的
  指引，不是圖示。
- **上游官網數字過時。** uupm.cc 宣稱 57 styles / 95 palettes / 56 pairings /
  8 stacks（審計於 2026-11-09 檢視），但這棵樹有 80 種可搜尋風格（51 active）、
  192 組配色、74 組字體搭配、22 個技術棧。相信資料，不要相信行銷頁。
- **本 bundle 比本機檔案層副本新。** `~/.agents/skills/ui-ux-pro-max` 副本是
  `main@56ea9cf`（79 種可搜尋風格／50 active／119 條 UX 準則）；本 bundle 是
  `main@4f2dbb67`（80／51／120）。差異會顯示在 catalog 描述。

## 已驗證與未驗證

以下每一項都可以在套件目錄直接執行。**已在 macOS 27.2（arm64）、Node 22.21.1、
Python 3.13.1 驗證**。兩個選用測試在沒有解開的 DSH 套件樹時會印 `SKIP` 並 exit
0；**SKIP 不算驗證，只有真正的 `PASS` 才算。**

| 檢查 | 指令 | 結果 |
|---|---|---|
| Offline 閘門 | `bash tests/offline-check.sh` | `RESULT: PASS (92 checks)` |
| Host smoke | `node tests/host-smoke.mjs` | `11/11 passed` |
| Registry smoke（選用） | `node tests/registry-smoke.mjs`，用 `DSH_ASAR_MODULES` 指向解開的 `app.asar` 內 `@deepseek-ai`（預設 `/tmp/dsh-asar/dsh/node_modules/@deepseek-ai`） | `3/3 passed` |
| Scope smoke（選用） | `node tests/scope-smoke.mjs`，同樣用 `DSH_ASAR_MODULES` | `4/4 passed` |
| JS 語法 | `node --check lib/index.js` | exit 0 |
| Vendored 搜尋 | `PYTHONDONTWRITEBYTECODE=1 python3 skills/ui-ux-pro-max/scripts/search.py "fintech dashboard" --design-system` | 印出完整 design system，exit 0 |
| 資料閘門 | `PYTHONDONTWRITEBYTECODE=1 python3 skills/ui-ux-pro-max/scripts/validate_data.py` | `OK: validated 12 domain files, 22 stack files, and ui-reasoning.csv` |

Layer 優先序已隨包出貨為選用測試 `tests/scope-smoke.mjs`：用真實
`SkillRegistry` 與真實 `createScope`（來自解開的 DSH 套件樹），把 bundle 掛在
global layer，再在 child scope 內註冊一個合成的 `skill-filesystem` provider。
斷言：scoped provider 贏得名稱（即使 bundle 的 rank 數字較低）、global layer 仍
持有 bundle、dispose scoped layer 後 scoped 視角改成看到 bundle（live flip 的
形狀）。它**沒有**掛載真正的 `dsh-web-app` preset——那段 wiring 由原始碼閱讀與
下方 live flip 觀察支撐。沒有解開的 DSH 套件樹時會印 `SKIP` 並 exit 0。

上游自己的 unittest 測試套件**不隨附**。其中 4 個模組
（`test_catalog_refresh`、`test_catalog_summary_line_endings`、
`test_relevance_evaluator`、`test_skill_script_paths`）在 import 時會尋找上游
monorepo 根目錄，裝在任何安裝目錄都會失敗；這套測試只在上游 repo 內健康。隨附的
資料閘門是 `validate_data.py`；bundle 的閘門是 `checksums.txt`、
`tests/offline-check.sh` 與 `tests/host-smoke.mjs`。

**Live flip（2026-11-09 觀察；由操作者回報，本 repo 未重跑）：** 把
`~/.agents/skills/ui-ux-pro-max` 移出 skills root 後，執行中的 host catalog 從
79/50/119 變成 80/51/120，**不需要重啟**；`skill("ui-ux-pro-max")` 回傳
`Base directory: /Users/…/dsh-uupm/skills/ui-ux-pro-max`。這正是上方 scope 規則與
`tests/scope-smoke.mjs` 的預測。單純 profile 安裝（dependency + bundle row +
`include:uupm` + `plugin_manager` installed/enabled）在舊副本仍勝出時就已經成立，
所以不能當成「已啟用」的證據。

**未驗證**（先講清楚，避免過度解讀）：

- **Plugins 頁面的呈現**：本地化標題／說明與 icon 的實際畫面。
- **非 macOS 主機**，以及已宣告的 `^0.4.0-rc.1` 範圍以外的 DSH 版本。
- **Tag 對 tree 相等性。** 拿到的 checkout 是 shallow clone、commit `4f2dbb67`，
  沒有 tag 物件；這棵樹比 `v2.15.0` tag（`a38d04c3`）晚 80 個 commit，上游
  `skill.json` 仍標示 `2.15.0`。釘的是實際 vendor 的 commit，不宣稱 tag 相等（見
  [NOTICE](NOTICE)）。

## 開發

```bash
npm test                  # 驗收閘門：offline checks，最後印 RESULT: PASS
npm run check             # node --check lib/ 與 tests/
npm run smoke             # offline host smoke 測試
npm run registry-smoke    # 真實 dsh-skill registry 的載入路徑測試（需解開的 DSH 模組）
npm run scope-smoke       # 真實 scope/layer 優先序測試（需解開的 DSH 模組）
```

重新 vendor（永續維護路徑）：

```bash
bash tools/vendor-upstream.sh 4f2dbb67e64969a9a30ab00742f2d55d66ddec2b \
  --repo /path/to/ui-ux-pro-max-skill
# 或直接從既有 checkout（要自己給 commit）：
bash tools/vendor-upstream.sh --from-dir /path/to/checkout \
  --ref 4f2dbb67e64969a9a30ab00742f2d55d66ddec2b
```

它會複製 `data/` 與 `scripts/`（丟掉上游 repo-only 的 `tests/`）、重新產生
`SKILL.md`，並重寫 `checksums.txt`（版本從 `package.json` 讀）與
`provenance.json`（`upstream`、完整 `ref`、`skillJsonVersion`），然後跑閘門；可
重複執行。**重新 vendor 後必須把 [NOTICE](NOTICE) 的 `Source:` commit 行改成
新的 `provenance.json.ref`**；兩者不一致時 `tests/offline-check.sh` 會失敗，釘選
不會靜默漂移。測試套件時請一律加上 `PYTHONDONTWRITEBYTECODE=1`，
因為 `__pycache__`／`*.pyc` 是刻意排除的，一旦出現 offline check 會失敗。

## 目錄結構

```
lib/index.js                 host half：讀取、渲染、註冊、釋放
cordis.patch.yml             單一 insert row：id uupm -> @chonwai/dsh-uupm
skills/ui-ux-pro-max/        vendored skill：SKILL.md、data/**、scripts/**（無 tests/）
locale/{en,zh}.json          Plugins 頁標題／說明／詳情檔
icon.svg                     原創 icon
checksums.txt                每個 vendored 檔案的 sha256 釘選（版本化 header）
provenance.json              上游 URL、實際 vendored commit、skill.json 版本
tools/vendor-upstream.sh     重新 vendor + 重新渲染 + checksums + 測試
tests/offline-check.sh       靜態驗收閘門
tests/host-smoke.mjs         以假 Cordis context 測 host half
tests/registry-smoke.mjs     選用：真實 dsh-skill registry 載入路徑測試
tests/scope-smoke.mjs        選用：真實 scope/layer 優先序測試
INSTALL.md                   安裝／scope 與 layering／遷移／更新／回復
NOTICE                       上游署名與修改聲明
```

## 授權與署名

MIT，見 [LICENSE](LICENSE)。Skill 內容、資料與腳本 vendor 自 UI/UX Pro Max
（MIT，Copyright (c) 2024 Next Level Builder）；釘選的 commit、修改聲明與上游
授權全文見 [NOTICE](NOTICE)。Icon 是本 bundle 的原創作品。
