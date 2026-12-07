# R9：收斂前整理與真實專案覆蓋率量測

- 狀態：done（PR #151 merge a840422，2026-12-07）
- 日期／修訂：2026-11-30（Asia/Taipei）／3
- 編號說明：修訂 1～2 原名「R8」，與 2026-10-11 已核准的 [R8 閱讀修正](https://github.com/jerryyehself/laravel-migration-visualizer/milestone/43)（PR #145～#150，未合併）撞號，修訂 3 改為 R9；內容不變
- 負責端：本 session 撰寫提案；核准後由雲端開發 session 依批次實作與驗收
- 核對基準：main `2b8030a`（R7 交付紀錄之後）；開工時重新核對
- 依賴：已交付 R1（取樣／分析腳本與授權處理方式）、R2、R7；core 0.15.0
- 相關 issue／PR：未建立功能 issue。本文件 PR 只保存提案，不等於核准

## 要解決的問題

R1 在兩個真實專案上的實測（`docs/research/r1-baseline.zh-TW.md`）：

| 樣本 | applied／failed／blocked | 首個阻斷 |
|---|---|---|
| Laravel.io | 2／1／6 | `after` 接受 callback |
| BookStack | 0／1／102 | `nullableTimestamps`（R2 已補），同檔 `DB::table()->insert` 仍拒絕 |

R3～R7 的閱讀功能都建立在可信快照之上，但真實專案大多數檔案的快照都是未知，工具的主要用途（讀懂真實專案的 schema 演化）目前無法成立。下一步要回答的是「真實專案卡在哪裡、各卡多少」，而不是再增加 UI 功能。

阻礙下一步的技術現況（2026-11-30 讀取原始碼核對）：

1. **拒絕原因無法統計**：`normalize.ts` 有 42 處 `throw new Error(...)`，最後全部歸成 `UNSUPPORTED_BLUEPRINT`／`UNSUPPORTED_SCHEMA`／`UNSUPPORTED_STATEMENT` 三種代碼。只能用英文訊息字串區分是 `after`、`DB::table` 還是 `if` 造成的阻斷，不適合當作統計依據。
2. **Normalizer 隨相容性持續膨脹**：`analyzeMigration` 是單一大函式，用 if／else 依 Blueprint 方法名稱分派；M22～M37 的每項相容性都在這裡加分支。
3. **web 依賴 core 測試資料夾**（R9.0 已把依賴集中到一個模組）：`ProjectWorkbench.tsx` 等 2 個檔案用 `../../../../packages/migration-core/tests/fixtures/...?raw` 載入內建範例，產品依賴測試的目錄結構。
4. **AGENTS.md 混入歷史紀錄**（R9.0 已處理）：107 行中大半是 M20～M37 的 PR／SHA 紀錄，部分數字已過時。每個 session 都要讀過，增加雜訊。

有利條件：19 個 core 測試檔全部只從 `src/index` 引用公開 API，沒有依賴 normalizer 內部實作。重構 normalizer 有 540 個行為測試保護。

## 候選方案與取捨

| 方案 | 內容 | 取捨 |
|---|---|---|
| A | 繼續依 R1 的兩個樣本逐項補 helper | 成本低，但樣本少，無法判斷優先序；normalizer 繼續膨脹 |
| B | 先做必要整理（registry 與結構化原因），再擴大樣本量測，依數據決定後續 | 多 2 個整理 PR 才看得到新數據，但之後每項相容性都更便宜、可衡量。**建議採用** |
| C | 直接設計「部分未知」的新可信度模型 | 影響最大，但沒有數據支撐粒度選擇，且是重大的 core 契約變更；應在 B 的數據出來後再決定 |
| D | 全面整理文件與 web | 成本高、對下一步幫助小；舊文件保留作歷史即可 |

參考 A-01：雙目標（看懂結構、看懂單次變更）仍需真實專案可用性的證據；本提案提供這份證據。

## 選定方向（建議，尚未核准）

採方案 B。分兩個階段、四個批次：

- **階段 0（整理）**：R9.1～R9.3，不改變任何既有分析結果。
- **階段 1（量測）**：R9.4，只產出研究數據與排序，不補相容性。

完成後，請使用者依數據決定「未知的粒度」（見文末〈後續決策點〉）。這個決定不在本提案範圍內。

## 範圍與小任務

| 批次 | 前置 | 內容 | 交付物 | 停止點 |
|---|---|---|---|---|
| R9.0 文件與範例匯入精簡 | 使用者 2026-11-30 指示先做 | (a) 刪除 `docs/CLOUD_HANDOFF.md`，仍有效的接手資訊併入 DECISIONS〈接手與環境〉；(b) AGENTS.md 只留規則，功能契約濃縮為摘要，歷史改連到交付紀錄；(c) DECISIONS 與提案入口移除重複的歷史段落；(d) web 的 fixture 匯入集中到 `apps/web/src/sample-sources.ts` | 見〈交付紀錄〉 | 不改任何分析行為與內建範例結果 |
| R9.1 Normalizer registry | 核准 | 把 Blueprint 方法分派改成「方法名 → handler」對照表；Schema facade 層級（create／table／rename／drop）同樣整理。只搬移結構，不改支援範圍、拒絕條件、operations 內容或排序 | 重構後的 `normalize.ts`（可拆成多個模組）；core 公開 API 與輸出不變 | 540 個 core 測試與 golden JSON 全部不修改就通過；12 個 demo 輸出不變。任何行為差異都視為錯誤，不得順手修正 |
| R9.2 結構化拒絕原因 | R9.1 | `Diagnostic` 新增選填欄位 `reason`（穩定的小寫代碼，例如 `modifier:after`、`statement:db-table`、`statement:control-flow`、`method:<名稱>`）；`code` 與 `message` 維持現狀。代碼清單寫進相容性矩陣 | core 0.16.0；新增 reason 的測試；`docs/compatibility.zh-TW.md` 的代碼表 | 只新增欄位，不改既有欄位意義，也不改哪些語法被拒絕。UI 可暫不顯示 reason |
| R9.3 範例位置 | R9.0 | 內建範例改放在不屬於測試目錄的位置，web 不再引用 `tests/fixtures`；core 測試仍可使用同一份檔案。R9.0 之後只需改 `sample-sources.ts` 一處 | 調整後的範例位置 | 網站內建範例的分析結果不變 |
| R9.4 覆蓋率量測 | R9.2 | 沿用 R1 的方式（固定 commit、核對授權、只保存 metadata／雜湊／分析結果，不收錄第三方 PHP），把樣本擴大到 **8 個**公開 Laravel 專案（含 R1 的 2 個），涵蓋不同規模與 Laravel 版本。額外加一個統計：每個檔案**單獨**分析時的拒絕原因（不只看首個阻斷），以免第一個失敗遮蔽後面的問題 | `docs/research/r9-coverage.json` 與中文報告：每個專案的 applied／failed／blocked、首個阻斷，以及依「影響的檔案數／專案數」排序的拒絕原因表；有 schema dump 的專案另外標記 | 只量測與排序，不補任何 API；不修改樣本；授權不足的樣本記錄後停止使用 |

樣本挑選條件（R9.4 開工時具體化並記錄）：公開、授權可核對、以 Laravel migrations 管理 schema、規模涵蓋小（< 20 檔）到大（> 100 檔）、至少包含 Laravel 10、11、12 各一。授權以固定 commit 的 LICENSE 原文為準，不只依 GitHub 標籤判斷。

service 邊界：與 R1 相同。取檔與 IO 留在 `scripts/`，core 仍只接收檔名與 PHP 字串。「單獨分析每個檔案」只呼叫既有的 `analyzeMigration`，不改 `analyzeProject` 的阻斷語意。

## 與 R8 閱讀修正的關係

R8（PR #145～#150）只改 web，明確排除 core；R9.1、R9.2 只改 core，不衝突。R9.0 與 R9.3 會與 #145 修改的 AGENTS.md、CLOUD_HANDOFF.md、DECISIONS、ProjectWorkbench.tsx 衝突，合併順序需另行決定；合併時須保留 R8 新增的內容，不得覆蓋。

## 排除項目

- 不新增任何 Laravel 語法支援；所有補強都等 R9.4 的數據出來、另立提案。
- 不改變失敗／blocked 的語意，不實作「略過資料操作」或「部分未知」。
- 不新增 UI 互動功能，不做 web 元件重構。
- 不解析 SQL 或 schema dump，不執行 PHP，不連資料庫。
- 不全面重寫既有 milestone／研究文件。
- 不做 CLI／CI 整合。
- 不把量測耗時當作性能保證。

## 驗收條件

- R9.1：`npm run verify` 通過；core 測試檔與 golden JSON 沒有被修改；12 個 demo 的輸出逐字相同（附比對方式）。
- R9.2：所有拒絕路徑（42 處 throw 及直接 report 的 statement／parse／class 數量檢查）都有對應的 reason，有測試覆蓋每一類代碼；既有 JSON 欄位不變；版本與相容性矩陣已更新。
- R9.3：網站內建範例的分析結果與整理前相同；`apps/web` 不再出現 `tests/fixtures` 路徑。
- R9.4：8 個樣本可依記錄的 commit 和腳本重現，SHA-256 一致；報告區分實測與推論，並列出樣本的侷限。
- 每批交付時記錄 issue／PR／head／CI／merge，不把「已推分支」「CI 通過」「已合併」混為一談。

## 後續決策點（不在本提案範圍）

R9.4 完成後，請使用者依數據決定：

1. **未知的粒度**：維持現狀；或放寬一級（不影響 schema 的資料操作標記為「已略過」並繼續）；或放寬兩級（只有受影響的表變成未知，需要改 `SchemaState`，是重大的契約變更）。
2. **完成品標準（2.0）**：建議草案，數字等數據出來後定案。
   - 固定樣本集中至少 X 個專案能 complete，或整體 applied 比例達 Y%。
   - 每種不支援的寫法都有 reason 代碼與說明。
   - 「看懂結構」與「看懂單次變更」兩個任務，能在至少兩個真實專案上完成。
   - R8 閱讀修正之外，達標前 UI 凍結，只修阻擋任務的問題；達標後進入維護模式，只跟進 Laravel 新版本。
3. 依拒絕原因排序表，決定相容性補強的批次與順序。

## 待使用者決定的精簡項目

以下會刪除功能或改變流程規則，未經確認不做：

1. ~~單檔模式~~：使用者 2026-11-30 決定保留。
2. **研究／開發 session 分工規則**：實際上只有一個 session 在工作，建議簡化成「draft 須經使用者核准才能開發」。
3. **舊部署 repo `laravel-migration-visualizer-pages`**：AGENTS.md 記載自 2026-10-04 等待瀏覽器刪除確認，本 session 權限範圍外無法查證；已刪除則移除該條。

## 使用者確認紀錄

- 2026-11-30：使用者同意「先整理、再量測」的方向並要求撰寫此提案；只代表同意撰寫，不是批次核准。
- 2026-11-30：使用者指示「先做不用我決定的」，涵蓋修訂 1 回覆中列為 A 類的文件精簡與 fixture 匯入整理（即 R9.0）。normalize registry 屬 R9.1，未包含在內。
- 2026-11-30：使用者回覆「單檔先保留」「1-8都核准馬上開工」。依上下文解讀為核准本提案（當時名為 R8）的 R9.1～R9.4 全部批次；單檔模式保留，不列入移除。
- session 分工規則：使用者詢問來源後未要求修改，維持現狀。核准時須記錄日期、修訂與明確確認的批次範圍；不可由助理自行批准。

## 交付紀錄

- R9.0：分支 `claude/project-feedback-ozno0u`，PR #151（draft，與提案文件同一 PR）。驗證：`npm run verify` 15 個步驟通過（673 tests，含新增 `apps/web/tests/sample-sources.test.ts` 3 個；typecheck、build、12 個 demo）。以 Chromium 實際點擊 11 個內建範例並分析，結果與同時建置的 origin/main 逐行相同，console 無 warning／error。未測下載。
- R9.1：commit 1fefe30。120,734 個 analyzeMigration 案例輸出與重構前逐位元組相同；core 測試與 golden 未修改；12 個 demo 輸出除耗時／記憶體外相同。
- R9.2：commit 556551c，core 0.16.0。拿掉 reason 後 12 萬案例與重構前逐位元組相同；golden 只在 fullText 一筆加上依原始碼推導的 reason；新增 rejection-reasons.test.ts（40 tests）；代碼表寫入相容性矩陣。
- R9.3：commit caf7020。42 個檔案以 git mv 移到 `samples/`；瀏覽器 11 個內建範例與 main 逐行相同，單檔模式正常。
- R9.4：commit 5d6f395。報告 [r9-coverage.zh-TW.md](../research/r9-coverage.zh-TW.md)；從全新抓取重跑可逐位元組重現。與提案偏離：Laravel 10 改以 Laravel 5.5 的 FreeScout 代表舊專案（理由見報告）。
- 全批：`npm run verify` 15 步通過，713 tests（580 core／133 web）。教學 [milestone-44](../milestone-44.zh-TW.md)。issue #152／milestone 44 closed；PR #151 merge a840422（head e0b4876 CI success）。
