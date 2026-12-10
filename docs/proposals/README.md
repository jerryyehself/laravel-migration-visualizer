# 研究提案與開發核准入口

更新日期：2026-10-10（Asia/Taipei）。本輪核對 main：2fe510870c4d41d7c24459173d7e32f2f625968c；此 SHA 是核對起點，不是永久最新版本。

## 工作流程（使用者已確認）

研究 session 可寫提案；只有使用者明確確認具體提案與範圍後，才可標為 approved。助理不能自行核准。文件 PR 的建立、審閱或合併只保存內容，不等於核准其中的功能。歷史自主開發授權不覆蓋此流程。

狀態順序：draft → approved → in_progress → done。

| 狀態 | 意義與必要證據 |
|---|---|
| draft | 可研究、討論與修訂；不可開始該提案的實作／開發 issues。 |
| approved | 使用者已確認指定 ID、版本與範圍；文件記錄日期、確認內容與來源。 |
| in_progress | 雲端開發 session 開始已核准工作；記錄負責 session、issue／PR 與實際範圍。 |
| done | 核准範圍已驗收交付；記錄 merge commit、驗證與限制，不把僅有程式碼當成完成。 |

若 approved 後新增範圍，新增 draft 提案或保留原核准內容、另列待核准變更；未核准部分不可實作。不要把 done 提案重新解讀成新授權。

## 雲端開發 session每次收到「繼續」

1. 保護未提交工作；同步遠端、核對 main 與文件 PR 的實際狀態，不盲目 pull 或覆蓋本地變更。
2. 讀 AGENTS.md、本入口、已核准提案及其依賴；參考 A-01 報告。未合併文件必須明確取得指定 PR／分支，不假裝已在 main。
3. 只從 approved 項目選下一個有邊界的任務；續作 in_progress 必須能追溯原核准記錄。
4. 若沒有可執行核准項目，回報候選及缺少的確認，不自行批准 draft。
5. 更新狀態與 issue／PR／驗收證據。研究端維持研究與交接，不同時實作。

不做背景輪詢。本次沒有排程；固定時間檢查須另行設置與授權。

## 每次派工的最小記錄

每份 R 提案均有逐次派工表；ID 如 R1.1、R1.2 是批次，不是正式 GitHub milestone。

開始一次工作前，記錄：
- 提案 ID／修訂、批次 ID、使用者核准來源及本次授權範圍。
- 前置條件是否完成、輸入 commit／樣本、預計改動檔案與交付物。
- 本次驗收與停止點；未核准相鄰功能不可順手加入。

結束時記錄：
- 實際完成範圍、檔案、驗證結果與限制。
- issue／PR／HEAD／merge（依實際階段），未完成項目及下一批前置條件。
- 提案／批次狀態，不能把「已寫程式」「已推分支」「CI 通過」「已合併」混為一談。

核准整份具體提案可涵蓋必要步驟，無需每步重問；若只核准某批次，就只做該批次。發現超出契約的新功能，先保留 draft；已核准範圍內必要修正可繼續。功能 PR 的拆分依可審查與驗收邊界決定，不強制每一批次建立 PR。

## 提案索引

| ID | 提案 | 狀態 | 依賴 |
|---|---|---|---|
| R1 | [真實專案與使用任務基準](R1-project-baseline.zh-TW.md) | done（#121） | 無 |
| R2 | [高影響相容性補強](R2-compatibility.zh-TW.md) | done（#126；nullableTimestamps） | R1 結果與具體 API 契約記錄 |
| R3 | [專案結構探索](R3-schema-exploration.zh-TW.md) | done（#123；FK 批次依證據跳過） | R1；與 R2 的關係依樣本結果決定 |
| R4 | [結構與 migration 來源串接](R4-source-navigation.zh-TW.md) | done（#128） | R1、R3；來源查詢契約記錄 |
| R5 | [單次變更閱讀流程](R5-change-reading.zh-TW.md) | done（#130） | R1、R4 |
| R6 | [整合驗收與交付](R6-acceptance.zh-TW.md) | done（#132） | 已核准且完成的前序範圍 |
| R7 | [方案 A：同一工作區閱讀變更](R7-workspace-reading.zh-TW.md) | done（#137／96f13b0；R7.1～R7.3） | 已交付 R3／R4／R5／R6 |
| R8 | [結構與 migration 變化閱讀修正](R8-reading-corrections.zh-TW.md) | done（2026-12-07 依使用者指示合併 #145～#150；原定獨立驗收未執行） | R7 done；[工作項目](R8-work-items/README.md)；milestone #43／issues #139～144 |
| R9 | [收斂前整理與真實專案覆蓋率量測](R9-cleanup-and-coverage.zh-TW.md) | done（#151／a840422，2026-12-07） | 已交付 R1、R2、R7；R8 閱讀修正（#145～#150，未合併）不在 main 本表 |
| R10 | [工作台版面重新設計](R10-workbench-redesign.zh-TW.md) | done（#153／9b74444；[模型](R10-mockups/workbench.html)、[排版對照](R10-mockups/erd-layout-comparison.html)；排版採 dagre） | R7、R8 閱讀契約；R9 覆蓋率結論 |
| R11 | [真實專案常見寫法支援](R11-common-syntax.zh-TW.md) | in_progress（R11.1 完成，core 0.17.0） | R9 reason 代碼與覆蓋率量測；與 R10 並行 |
| R12 | [標準寫法優先、可見推定的分析模型](R12-partial-knowledge.zh-TW.md) | done（#155／465cd98，2026-12-07；[教學](../milestone-46.zh-TW.md)） | R9、R11.1／R11.2 量測 |
| R13 | [2.0 完成標準與發布](R13-v2-release.zh-TW.md) | done（#155／465cd98、#156／42ce6b3；[v2.0.0](https://github.com/jerryyehself/laravel-migration-visualizer/releases/tag/v2.0.0)，2026-12-09） | R12 |
| R14 | [工作台排版與直觀性整理](R14-workbench-clarity.zh-TW.md) | in_progress（2026-12-10 核准；#158 待合併；[模型](R14-mockups/workbench.html)） | R10、R12、R13 |

R 編號是研究提案 ID，不是已建立的 GitHub milestone。順序可依證據修訂；R2 不必為湊 milestone 而實作。

## 研究與模板

- [A-01 定位比對報告](A-01-positioning-report.zh-TW.md)：外部已核實能力與研究推論分開；後續决策需記錄採用或不採用的理由。
- [提案模板](TEMPLATE.zh-TW.md)。

## 使用者確認紀錄

- 2026-10-09：使用者同意同時討論「理解專案結構」與「理解單次 migration 變更」；這是產品目標共識，不是 R1～R6 實作核准。
- 2026-10-09：使用者要求依 docs/proposals/、狀態流程、確認紀錄及文件分支／PR 保存；本次只授權文件交付。雲端開發 session 負責後續檢查，研究端維持交接角色。
- 2026-10-09：先前只補登 R1.1 的紀錄已由使用者「全部核准」取代。R1～R6 修訂 2 與各批次全部 approved；雲端開發 session 可依序執行，不再要求同一範圍核准。
- 必要規格及有限 API 依 R1 證據具體化並記錄；條件式步驟保留條件，超出排除或可信度契約的需求仍另立 draft。
- 使用者已授權確定決策文件檢查後合併 main；研究 session 只更新文件，不做程式實作。
- 2026-10-11：使用者在 [A-06](A-06-design-goal-audit.zh-TW.md) 修訂 2 審查後要求「提出詳細修改步驟 建立milestone 跟issue 告訴實作session如何做修正」，R8 修訂 1 approved；A-06 其他候選維持 draft。
- 2026-12-07：使用者指示「合併以不衝突的順序合併」，R8 #145～#150 與 R9 #151 依序合併；R8 原定的獨立驗收未執行。
- 2026-12-07：使用者對 2.0 完成標準草案回覆「4ok」，R13 修訂 1 approved（PostgreSQL schema dump 納入 2.0）。
- 2026-12-10：使用者對 R14 回覆「移除」「批次但做完」，並確認保留看某一份完整結構的切換；R14 修訂 1 approved。
- 2026-10-10：使用者對 A／B 具體草圖與操作規則回覆「A」，核准 R7 修訂 1 的同工作區閱讀範圍及必要實作／驗收步驟；其他顯示整理仍 draft。研究端只保存文件，雲端開發 session 實作，不重問同一選擇。

初始文件階段（歷史）：尚未建立功能 issue。文件 PR：[保存提案與派工流程 #117](https://github.com/jerryyehself/laravel-migration-visualizer/pull/117)，已合併。R1.1 核准補登 [#118](https://github.com/jerryyehself/laravel-migration-visualizer/pull/118) 已合併；全路線核准由 docs/approve-research-roadmap 分支交付；當時尚無功能 PR。目前功能交付見上表與各提案。

各提案的交付證據（PR、head、CI run、merge）記錄在各提案文件的〈交付紀錄〉與 [GitHub 交付紀錄](../github-milestones.md)。
