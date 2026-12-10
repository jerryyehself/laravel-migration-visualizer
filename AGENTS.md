# Laravel Migration Visualizer

以繁體中文溝通，持續用教學方式解釋設計；使用者熟悉後端，但沒有 React/Angular 經驗。

本檔只放**不變的規則**。交付歷史（PR、merge SHA、測試數）見 [GitHub 交付紀錄](docs/github-milestones.md)；決策與接手方式見 [決策索引](docs/DECISIONS.zh-TW.md)。目前的測試數、demo 數與版本號一律以 `npm run verify` 實際結果和 package.json 為準，不抄寫固定數字。

## 研究提案與雲端派工（2026-10-09）
- 每次使用者說「繼續」，雲端開發 session 先保護未提交工作、同步並讀取 [提案入口](docs/proposals/README.md)，核對最新已核准決策與依賴，再選下一項工作。
- 研究端可透過文件分支／PR 保存 draft；只有使用者明確確認具體提案與範圍才標 approved。開發只執行 approved，或續作可追溯核准的 in_progress；歷史自主工作授權不把研究構想變成需求。
- 文件 PR 合併不等於核准功能。研究端不做程式實作；[A-01](docs/proposals/A-01-positioning-report.zh-TW.md) 是後續決策參考，不是功能清單。
- 雲端開發 session 負責開發與每次「繼續」的檢查；研究 session 維持研究／交接，不雙邊同時實作。不自行背景輪詢；固定時間檢查需另設排程，本次未建立。

## 持續工作授權
- 使用者於 2026-10-04 授權發布 GitHub Pages。執行時由助理自行建立公開 built-web 部署 repo，並非使用者明確授權新建公開 repo；不可把此歷史操作擴張為新的授權。
- 使用者接著授權公開前檢查與修正；使用者已於 2026-10-04 要求單一公開來源 repo；整合依 docs/single-repo-publication.zh-TW.md。重寫歷史／force push、刪除 repo／release，以及新建公開 repo，須先取得具體授權。憑證可用不等於使用者授權。
- 2026-10-04 使用者已具體核准此次歷史重寫、release 附件替換、來源公開與新網站成功後刪除 laravel-migration-visualizer-pages。前四項已執行；舊部署 repo 刪除因 CLI 缺少 delete_repo 權限，正在等待瀏覽器最終操作確認。此授權不擴張為其他 repo 刪除。舊 SHA 見 docs/history-commit-map.tsv；不得推回清理前歷史（含 archive/pre-cleanup-main-a8d7b5a）。
- 使用者於 2026-10-03 授權自行規劃與開始後續 milestone、實作、測試、中文教學、建立 PR，檢查通過後合併並繼續；不逐次詢問。此授權受上方提案核准流程限制。
- 新增外部權限／帳號、費用、正式部署或破壞性資料操作仍依實際風險與工具權限規則確認。功能範圍的明確排除仍有效。

## 架構與範圍
- npm workspaces：packages/migration-core 為純 TypeScript domain；apps/web 為 React + TypeScript + Vite。內建範例 PHP 在 samples/（web、core 測試、demo 共用），golden 在 packages/migration-core/tests/fixtures/。
- parser、排序、schema replay、diff 與 project diagnostics 都放 core，不放 React hooks。
- core 接收檔名與 PHP 字串，不讀檔、不執行 PHP、不連資料庫。
- 未經新需求，不擴增 timeline、down()、AI、SQL parser、runtime migration execution 或 semantic refactoring detection。例外（R12，2026-12-07）：SQL 解析只用於 `schema:dump` 產生的 schema 檔，不解析 migration 內的手寫 SQL。
- 本專案目的是呈現資料表演變，完全正確是次要：不確定的部分標示出來交給人判斷，不為求正確而少呈現（R12）。
- 寫法支援以 Laravel 官方標準語法為準（5.5 起）；非典型寫法忽略外層、取出可識別的 Schema 語法並標示「推定」，除非有明確重複模式，不另寫特別規則（R12）。
- SchemaDiff 是結構比較，不猜 rename。R12（core 0.18.0）起：看不懂的寫法標 inferred、照樣套用可識別部分且不阻擋後續；重播衝突只略過該操作（SCHEMA_REPLAY_SKIPPED）並把表列入 uncertainTables；只有 PARSE_ERROR／MIGRATION_COUNT 是 failed（結構沿用、after 為 null）；只有檔名排序問題才 blocked 且 finalSchema 為 null。R12.2（core 0.19.0）：只由 Schema::has* 組成的 if 條件掛在操作的 guards 上，重播時以當下結構求值、同 id 只求值一次；讀到不確定的表則全部分支套用並回報 SCHEMA_GUARD_UNDECIDED。R12.3（core 0.20.0）：頂層 DB::table 資料操作略過並列在 AnalysisResult.ignored，不是診斷、不算推定；手寫 SQL 仍屬推定。R12.4（core 0.21.0）：依 Laravel 預設或命名慣例推出、需要 migration 以外資訊的名稱／型別（morphs、foreignIdFor、constrained 慣例表名）回報 INFERRED_CONVENTION 並標 inferred；語意明確的官方簽名（整數旗標、舊版 float）不標推定。R12.5（core 0.22.0）／R13.1（core 0.23.0）：parseSchemaDump 只解析 MySQL／MariaDB 與 PostgreSQL（pg_dump 純文字）schema:dump 的表結構與 migrations 資料列；其他方言不使用；dump 作為 initialSchema，dump 已含的 migration 由呼叫端排除。R13.2（core 1.0.0）：對外契約凍結，見 [core 1.x 契約](docs/core-api.zh-TW.md)；1.x 只新增、不改名或移除，變動須同步更新該文件與 public-api 測試。
- 每張表的 indexes 與 foreignKeys 是必要欄位，primary metadata 從權威索引同步。外部 initialSchema 必須符合目前契約。

## 功能契約摘要
細節與拒絕範圍以各 milestone 教學及 [相容性矩陣](docs/compatibility.zh-TW.md) 為準。
- 快照／ERD（M14～M19、R3、R7、R8、R12）：推定步驟照樣畫圖，uncertainTables 以點狀邊框與「推定」標記；無法分析的步驟沿用前一份結構；只有檔名無法排序時不畫圖。比較只標記真實 before／after 與 core diff，不混合 schema；各側讀自己的快照，不補缺表或缺省屬性。搜尋不隱藏圖形，聚焦只更新畫面 view。
- 閱讀上下文（R8）：同一次分析內切換步驟／側別保留表／欄位名稱、查詢與手動拖曳的位置（R14 起 pan／zoom 改為每份自動對焦）；名稱只是視覺定位，不代表同名重建是同一物件。新分析、真實輸入修改或重新匯入才清除閱讀／來源／view 狀態；不持久化。變更摘要與相關步驟只讀既有 SchemaDiff／operations，不改 core 或公開 JSON。
- 工作台（R10、R14）：固定三欄，1440×900 整頁不捲動：左側時間軸（初始／最終固定在頭尾）、中間結構圖、右側「變更／待確認／資料表／PHP」分頁；只有一種版面（R14 移除兩種版面切換、「首要問題」區塊與推定橫幅）。圖預設突顯這一份動到的表、淡化其他表，可切換「全部表」；換份或切換檢視時自動對焦，保留手動拖曳的位置。比較模式左右並排（畫布窄於 600px 時上下），各讀自己的快照。ERD 以 dagre 分層排版、無外鍵關聯的表群組分列排放，同名表在整次分析維持同一位置。畫面上 applied／inferred／failed／blocked 稱「已套用／推定／無法分析／已阻擋」；診斷依 `reason` 代碼轉成中文說明，原始代碼以小字保留。介面常駐文字不用 DTO、core、literal、快照、Before／After 等開發用語（測試掃描）。以資料表篩選時保留無法分析檔、診斷指向該表的檔，以及推定但無法指出影響表的檔。
- change（M22～M23）：changeColumn 是保守子集合與完整替換，不可宣稱完整 Laravel／DB 相容。useCurrentOnUpdate 只用於四種 timestamp/dateTime 型別的零參數意圖，可與 useCurrent 或 scalar default 組合；useCurrent/default 衝突仍拒絕。
- 索引（M24）：一般 index／unique 可 renameIndex；primary 更名保守拒絕；diff 仍是 removed+added。
- 刪除 helpers（M25～M26）：dropColumn 只接受非空、不重複的靜態陣列；dropConstrainedForeignId 只依慣例刪外鍵再刪欄位，不搜尋 custom name，其他引用保護與整檔回滾不變。
- 多型 helpers（M27～M29）：numeric／UUID morphs 與 dropMorphs 不推測 foreign key；通用 morphs 與 morph helpers 的 after 參數仍不支援。
- 常見寫法（R11.1，core 0.17.0）：float／year／ipAddress／foreignUuid、after／first（欄位位置不建模）、after 區塊與 Blueprint 方法名大小寫不敏感；Fluent modifier 維持區分大小寫。
- nullableTimestamps（R2）：單項靜態別名，JSON 形狀不變。
- 拒絕原因（R9.2，core 0.16.0）：分析診斷的 `reason` 是穩定統計代碼，`code`／`message` 意義不變；新增拒絕路徑必須給 reason，代碼表見相容性矩陣。normalizer 以註冊表分派，新增 Laravel 方法時註冊 handler，不改 replay。

## 開發與驗證
- 使用者於 2026-10-04 要求暫緩下載測試；不做下載互動／落盤驗收，直到使用者另行恢復。既有匯出功能與序列化契約保留。
- Node.js 22.12+，npm。安裝使用 npm ci，保留 package-lock.json。
- 統一驗證：`npm run verify`（依序執行 test、typecheck、build 與 package.json 中所有 `demo:*`）。只需單項時可分別執行 `npm test`、`npm run typecheck`、`npm run build`、`npm run demo:<名稱>`。
- golden JSON 是預期規格，不可為通過測試而盲目覆寫。
- 只新增與變更行為相關的測試。報告實際執行的驗證與限制。

## GitHub 工作流程
- 新功能建立功能分支、對應 milestone/issues 與 PR，不直接推 main。
- 交付後在 docs/github-milestones.md 記錄 issue／PR／head／CI／merge，不在本檔累積歷史。

## 專案 skills
- 修改／審查核心或 UI 的分析契約時，讀取 [.agents/skills/migration-core-review/SKILL.md](.agents/skills/migration-core-review/SKILL.md)。
- milestone 驗收、GitHub 補登與 PR 交付時，讀取 [.agents/skills/milestone-delivery/SKILL.md](.agents/skills/milestone-delivery/SKILL.md)。
- React／ERD 互動、快照呈現與瀏覽器驗收時，讀取 [.agents/skills/migration-ui-review/SKILL.md](.agents/skills/migration-ui-review/SKILL.md)。
- 本機／雲端交接、決策核對或接手驗證時，讀取 [.agents/skills/migration-handoff/SKILL.md](.agents/skills/migration-handoff/SKILL.md)。
- repo 內的 skill 是版本化來源，可隨 clone 一起帶到雲端；全域安裝副本不是新的專案規格，更新後需同步。
