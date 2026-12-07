# Milestone 45：R10 工作台版面重新設計

依 [R10 提案](proposals/R10-workbench-redesign.zh-TW.md)，issue #154／milestone 45，PR #153。只改 `apps/web`；core、公開 JSON 與 golden 不變（core 的變動屬於同 PR 的 R11）。驗收截圖見 [acceptance/r10-evidence](acceptance/r10-evidence/)。

## 改了什麼

| 批次 | 內容 |
|---|---|
| R10.1 | 頂部工具列（品牌、版面切換、更多、說明）；「以檔案為主／畫布優先」兩種版面 |
| R10.2 | 狀態用語集中，畫面上 failed 稱「無法分析」；migration 清單改為狀態圓點＋短名稱；以資料表篩選 |
| R10.3 | ERD 改用 dagre 分層排版；ERD 置於中欄最上方、分析後不捲動即可見；比較並排；變更摘要移到明細區 |
| R10.5 | 匯入按鈕化、拖放匯入；常駐說明移到「說明」選單 |
| R10.6 | 深色主題；驗收截圖與本教學 |

## 設計說明（用後端概念理解）

### 1. 兩種版面，一份狀態

React 的 **state** 是「畫面上會變的資料」，例如目前讀第幾份 migration、選了哪張表。兩種版面如果各自保存一份 state，切換時就會遺失位置。

做法是 state 只放在 `ProjectResults` 一處，兩種版面用**同一份 JSX**，只靠 CSS 的 `grid-template-areas` 把同樣的區塊排到不同位置：

```css
.layout-files  .workspace-grid { grid-template-areas: "list center details"; }
.layout-canvas .workspace-grid { grid-template-areas: "center" "list"; }
```

這和後端「同一個 service、不同的 view」是同一個想法：資料與邏輯不重複，只換呈現。版面選擇本身放在更上層的 `App`，因為重新分析時 `ProjectResults` 會被重新建立（`key={analysisGeneration}`），放在裡面就會被重設。

### 2. 用語集中在一個模組

「失敗」改成「無法分析」原本散在 4 個元件。現在集中在 `status-labels.ts`，像後端把訊息放進一個 enum 或語系檔：以後改字只改一處。core 的狀態值仍是 `failed`，只有顯示文字改變，匯出 JSON 不受影響。

### 3. 以資料表篩選的規則

篩選邏輯是不依賴 React 的純函式（`table-filter.ts`），可以直接單元測試。規則：

- 顯示 operations 以名稱提到該表的 migration（rename 的新舊名都算）。
- **無法分析的那一份一律保留**：它常常一個 operation 都沒有，但之後全部未知；藏起來會讓那張表的歷史看起來完整。
- 篩選時「前一份／下一份」只在可見項目間移動。

### 4. dagre 排版

`graph-layout.ts` 把「表名、高度、外鍵配對」交給 dagre，拿回座標與連線路線。它是純幾何：不讀欄位或 schema 內容。

- **同名表在整次分析固定位置**：排版是用所有已知快照的聯集算一次（R8 契約），切換步驟時表不會跳動。
- **表名不直接當 dagre 的 key**：dagre 內部用物件存節點，表名若叫 `__proto__` 會出問題，所以傳入 `n0`、`n1` 這種 id，再對應回來。
- **使用者拖曳表時**，連線改回曲線，因為 dagre 的路線只對原位置有效。
- 版本固定為 3.1.3：最新的 3.1.4 發布未滿兩週，不立刻依賴剛發布的版本。

### 5. 深色主題

原本約 45 種顏色直接寫在樣式裡。現在每個顏色對應一個語意變數（例如 `--accent` 主色、`--add` 新增、`--line` 邊框），`:root` 給淺色值，`prefers-color-scheme: dark` 給深色值。SVG 屬性不支援 CSS 變數，所以 ERD 節點改用 class 上色。兩種主題的主要文字對比度實測 5.6～14.9，都高於 WCAG AA 的 4.5。

## 契約調整

- R8 的「變更摘要在 ERD 前」改為「變更摘要在明細區最上方、與 ERD 並排」，讓 ERD 能在第一個畫面出現。`verify-r8-change-summary.py` 兩處 DOM 順序斷言依此更新。
- 畫面上 failed 顯示「無法分析」；因此 3 個驗收腳本與 3 個 web 測試的文字斷言同步改字。

## 驗證

- `npm run verify` 通過（test、typecheck、build、12 個 demo）。
- R7／R8 的 8 個瀏覽器驗收腳本全部通過。
- 1440×900：兩種版面分析後 ERD 完整在第一個畫面內。
- 390px／700px 無水平捲動；拖放匯入只收 `.php`；淺色／深色對比度如上。
- 依專案規則未測下載。

## 已知限制

- 「以檔案為主」的比較模式每格只有約 360px 寬，圖偏小；比較時可切到「畫布優先」或使用縮放。
- 分析後輸入區仍在結果上方（捲動後才看得到），尚未收合成一列。
