# 專案決策與接手索引

2026-10-03 核對本機對話可見的使用者要求、所引用「Laravel Migration 前端技術選型」對話的可讀內容，以及 repo 文件。這是重要決策摘要，不是完整逐字對話；引用對話中的助理建議僅作背景，後續使用者範圍與本 repo 契約優先。

2026-11-30 精簡：原 `CLOUD_HANDOFF.md` 的逐 milestone 交接與本檔的歷史狀態段落已移除，交付歷史一律見 [GitHub 交付紀錄](github-milestones.md)，提案狀態見 [提案入口](proposals/README.md)。仍有效的接手資訊併入下方〈接手與環境〉。舊內容可從 Git 歷史查閱。

## 已確定且應延續的決策

| 重點 | 決策與原因 | 主要依據／文件 |
|---|---|---|
| 產品目標 | 讓使用者理解 Laravel 專案的資料庫如何由 migrations 演化到目前結構；靜態分析 up() 歷史，不是資料庫執行器。 | 原始討論背景；README、M2 教學 |
| 技術選型 | React + TypeScript + Vite，npm workspaces；packages/migration-core 與 apps/web。沒有決定改用 Angular。 | 使用者 M1 指令；AGENTS、README |
| 選型理由 | Angular 的 service／DI 與固定慣例較接近後端；React 較自由，採用 React 的前提是自行守住 domain 分層。這是設計理由，不宣稱 React 自動讓架構乾淨或 Angular 必然更好。 | 初始對話技術選型；tutorial.zh-TW.md |
| 核心獨立 | PHP → php-parser AST → AtomicOperation → immutable SchemaState；排序、batch、diff、diagnostics 在 core。core 只收檔名與字串，不使用 React hooks、不做 IO、不執行 PHP。 | 使用者 M1／M2 指令；AGENTS、README、M1／M2 教學 |
| 教學方式 | 繁體中文，假設使用者沒有 React／Angular 經驗，從 component、props、state 解釋，用後端 domain／service layer 類比；持續說明為何分層。 | 使用者 M1 指令；AGENTS、tutorial.zh-TW.md、各 milestone 教學 |
| 多檔分析 | 依 migration basename 排序，保留來源路徑；提供每份操作、diagnostics、schemaBefore／schemaAfter／diff 與專案摘要。檔名規則與 Laravel Migrator 相同（`*_*.php`，R11.2）；不符或重複名稱阻止全專案 replay。 | 使用者 M2 指令；README、M2 教學 |
| 失敗與可信度 | 不硬猜動態語意。首個失敗檔保留 before，但 after／diff 為 null；後續繼續語法分析，快照未知。lastValidSchema 僅是成功前綴，finalSchema 不可用它補值。 | 已交付 M2 摘要；README、tests |
| 結構 diff | 比較表、欄位、索引、外鍵及屬性；不做 semantic rename／refactoring 推測。實際 rename operation 可支援，diff 仍以結構新增／移除表示。 | 使用者 M2 排除；AGENTS、M2／M6／M16 教學 |
| 測試與交付 | 單元／跨檔 golden、型別檢查、建置與建置後套件 demo；golden 由規格獨立推導，不能盲目重錄。摘要說明功能、檔案、驗證、限制、下一步；按需提供 diff／資料夾結構。 | 使用者完成摘要與 baseline 指令；AGENTS、兩份 repo skills |
| GitHub 與自主工作 | 可自行開始新 milestone、開 issues／PR，最新 head CI 通過後依授權合併，不逐次問是否繼續；新功能不直接推 main。新增權限、費用、部署、破壞性操作依實際規則處理。2026-10-09 起，功能範圍另受提案核准流程限制。 | 本機使用者持續工作授權；AGENTS、proposals/README.md |
| 匯入與編輯 | 瀏覽器讀 PHP，編輯只改工作台副本，不修改原檔。沒有持久化草稿；切換模式／重新整理會失去工作台 state。 | README、M3／M10／M13 教學 |
| JSON 下載驗證 | 使用者已親自確認下載成功；自動化落盤驗證仍未涵蓋，不能把使用者測試說成自動化測試。2026-10-04 起下載驗收暫緩。 | 本機使用者回報；README、M8 教學 |
| 視覺化範圍變更 | 起初 ERD 被排除，M14 後已獲使用者授權並實作。現在有 ERD、逐檔快照比較、同步布局／互動、搜尋聚焦、表明細與同一工作區閱讀；不能沿用舊「沒有 ERD」說法。 | AGENTS、M14～M19 教學、R7 |
| 相容性證據 | 官方 Laravel 12 樣本與 R1 真實專案樣本均固定 commit／hash／授權來源，只證明該樣本，不能宣稱完整 Laravel／DB 方言相容。useCurrent 是 metadata，不是 clock 值或 scalar default。 | M20 教學、R1 基準、compatibility.zh-TW.md |
| 第一版 | 2026-10-04 完成 M30～M33，產品／web 1.0.0；包含相容矩陣、情境／規模 correctness、UI 驗收、手冊與可追溯 Git HEAD 的交付包。 | release-v1.zh-TW.md、github-milestones.md |
| 閱讀修正（R8） | 2026-10-11 使用者在 A-06 審查後核准 R8 修訂 1：收斂匯入→分析→閱讀主流程、跨表／屬性變更摘要、literal 名稱相關步驟、連續查看保留上下文、明細與進階入口整理。只用既有 core DTO，不做 history identity、動畫或新相容性。2026-12-07 使用者指示合併（#145～#150），未執行原定的獨立驗收。 | R8 提案、r8-*.zh-TW.md 教學 |
| 同一工作區（R7） | 2026-10-10 使用者選方案 A：ProjectResults 擁有目前步驟／側別與 literal 表名 state，各側只讀自己的 DTO；core／JSON 不變，不追跨 rename 身分。 | R7 提案、milestone-42.zh-TW.md |

各項 Laravel 語法的支援與拒絕規則不在此重複，見 [相容性矩陣](compatibility.zh-TW.md) 與對應 milestone 教學（M22 change、M23 useCurrentOnUpdate、M24 renameIndex、M25 dropColumn 陣列、M26 dropConstrainedForeignId、M27～M29 morph helpers、M37 nullableTimestamps）。

## 尚未授權納入目前實作的範圍

- timeline、down()、AI、SQL parser、runtime migration execution、semantic refactoring detection 仍排除；自主開 milestone 不代表可以忽略這些界線。
- 早期引用對話提過 Table／Column History、Timeline、Semantic Zoom、ChangeColumn、RenameIndex、RawSqlOperation／UnknownOperation。這些是產品構想或候選模型，不代表都已實作或當前已授權。尤其早期 M3／M4 路線編號不能取代實際 GitHub milestones。
- 不把資料庫 runtime 正確性、完整 Laravel API、大型專案效能、瀏覽器持久化或外部 JSON runtime 驗證視為已有保證。
- 自主繼續工作不等於已設定週期排程，也不代表本機對話會自行在背景無限運作。本次不建立或交接任何新排程。

## 接手與環境

### 接手順序
1. 確認 Git 狀態與目前 commit，以實際最新 origin/main 為基準，不把文件中的固定 SHA 或測試數當成現況。
2. 讀 AGENTS.md、本檔、[提案入口](proposals/README.md)，需要時讀相關 milestone 教學。
3. `npm ci` 後執行 `npm run verify`，回報實際結果與環境差異；本機通過不等於雲端通過。
4. 沒有 approved 的具體提案時，不自行擴增功能。

### 雲端環境
- 需要 Node.js 22.12+（建議 22）；`.nvmrc` 是版本提示，不假設雲端自動讀取。可用 `bash scripts/cloud-setup.sh` 安裝。
- 不需要 API key、資料庫、PHP、Composer 或專案 secrets；安裝階段需能存取 npm registry，之後測試／建置不需網路。
- 環境 start_skill 等設定的草稿保存不等於發布；要生效須由使用者在環境設定檢閱、保存再發布。
- localhost 服務、CDP、登入狀態、未提交檔案與工具權限不會跨 session 自動轉移；雲端能否推送／合併須實際驗證。

### 原始碼閱讀順序
packages/migration-core 的 src/types.ts → src/project-types.ts → src/ordering.ts → src/project.ts → src/schema.ts → src/diff.ts → src/normalize.ts → tests/project.test.ts。教學從 docs/tutorial.zh-TW.md 與 docs/milestone-2.zh-TW.md 開始。

### 已知注意事項
- `archive/pre-cleanup-main-a8d7b5a` 保存清理前歷史，舊 SHA 對照見 history-commit-map.tsv；不得推回。舊 M24 WIP 等分支已由正式交付取代，勿重啟。
- 長時間運行的 Vite dev server 可能仍載入舊 core；切換分支或依賴後，重啟並加 `--force`，再以代表案例確認新程式已載入，不只看 PID 或首頁。
- 逐字對話已移至維護者本機私人備份，clone 不包含原始對話與來源 ID，見 [隱私說明](conversations/README.md)；不要把舊對話或既有 GitHub 登入權限視為新授權。歷史副本的公開風險見 [公開前檢查](publication-audit.zh-TW.md)。
