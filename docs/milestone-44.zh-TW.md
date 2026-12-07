# Milestone 44：R9 收斂前整理與覆蓋率量測

依 [R9 提案](proposals/R9-cleanup-and-coverage.zh-TW.md) 修訂 3，issue #152／milestone 44，PR #151。core 0.16.0；AtomicOperation、SchemaState 與 replay 規則不變，`Diagnostic` 新增選填欄位 `reason`。

本批不新增任何 Laravel 語法支援。目的是讓下一步「補什麼、怎麼補」有數據可依，並讓補的成本變低。

## R9.1：normalizer 改成註冊表

### 改了什麼

原本的 `analyzeMigration` 是一個 340 行的函式，用一長串 `if (first.name === 'foreign') … else if (…)` 依 Blueprint 方法名稱分派。每支援一個 Laravel 方法，就要在這串分支中再插一段。

現在拆成六個模組，每一層都是「名稱 → handler」的 `Map`：

| 模組 | 對照表的內容 |
|---|---|
| `normalize.ts` | 只負責流程：解析 PHP、找到 Migration 類別、逐行分派 |
| `normalize/schema-calls.ts` | `Schema::create／table／rename／drop／dropIfExists` |
| `normalize/blueprint.ts` | 獨立指令：`foreign`、`dropColumn`、`renameIndex`、morph helpers… |
| `normalize/columns.ts` | 欄位定義：`string`、`id`、`timestamps`、`enum`… |
| `normalize/modifiers.ts` | 欄位 modifier：`nullable`、`default`、`comment`… |
| `normalize/arguments.ts` | 把 PHP 參數化約成靜態值；拒絕變數與運算式 |

### 用後端的概念理解

這和後端框架的**路由表**是同一個想法。比較下面兩種寫法：

```ts
// 之前：一個大 controller 自己判斷
if (method === 'foreign') { … } else if (method === 'dropForeign') { … } else if …

// 之後：路由表把名稱對應到 handler
const commands = new Map([['foreign', foreign], ['dropForeign', dropForeign], …]);
commands.get(first.name)?.(first, modifiers, context);
```

好處：
- 支援新方法時只要「註冊一個 handler」，不用讀懂整串分支的先後順序。
- `Map` 天生不會碰到 `__proto__`、`constructor` 這類 JavaScript 物件內建名稱的陷阱。
- 「哪些方法有支援」變成可以列舉的資料，R9.2 的拒絕原因就是靠它判斷「這個方法根本不支援」。

### 怎麼確認「行為完全沒變」

重構的驗收標準是**輸出逐位元組相同**。540 個既有測試是保護網，但錯誤訊息的細節、例如兩個檢查哪個先觸發，未必每條都被測到。所以另外做了一個行為基準：

- 所有 fixture 檔。
- 自動產生 12 萬個組合：69 種 Blueprint 方法 × 23 種參數 × 36 種 modifier × create／table，包含不支援的方法、`__proto__` 這類刁鑽名稱和非 literal 參數。
- 31 種 up() 語句與 4 種檔案結構。

重構前後各跑一次 `analyzeMigration`，序列化後用 `cmp` 比對，結果逐位元組相同。12 個 demo 的 5,927 行輸出，除了耗時與記憶體量測值之外也完全相同。core 測試與 golden 沒有任何修改。

這是重構大型分支邏輯時很實用的技巧：**先把現況的輸出錄成大量案例的快照，再重構，最後比對快照。** 和 golden 不同，這份快照只用來證明「沒變」，不代表「對」，所以只放在暫存區，不進 repo。

## R9.2：結構化拒絕原因

### 為什麼需要

原本 42 處拒絕最後只歸成三種 code：`UNSUPPORTED_BLUEPRINT`、`UNSUPPORTED_SCHEMA`、`UNSUPPORTED_STATEMENT`。要知道「是卡在 `after()` 還是 `DB::table`」，只能比對英文訊息字串。訊息是寫給人看的，隨時可能改寫，不適合拿來統計。

### 設計

每筆分析診斷多一個 `reason`，格式是 `類別:細節[:對象]`：

```json
{ "code": "UNSUPPORTED_BLUEPRINT", "reason": "modifier:after", "message": "Unsupported column modifier: after", … }
{ "code": "UNSUPPORTED_BLUEPRINT", "reason": "argument:expression:string", "message": "Expected a static scalar literal; …", … }
{ "code": "UNSUPPORTED_STATEMENT", "reason": "statement:db", "message": "Only direct Schema calls in up() are supported; …", … }
```

完整代碼表見[相容性矩陣](compatibility.zh-TW.md)。幾個設計決定：

1. **`code` 和 `message` 一字不改。** 拿掉 `reason` 後，12 萬個案例的輸出與重構前逐位元組相同。既有的 UI、匯出 JSON 讀者都不受影響。
2. **`reason` 是選填欄位。** 0.16.0 起 analyzer 一定會填；型別上保持選填，是為了讓舊版匯出的 JSON 仍然合法。這和後端 API 加欄位時，新欄位做成 nullable 以維持向後相容是同一個道理。
3. **方法不支援時，以方法為準。** PHP 參數會先化約，再查方法。所以 `$table->after('body', function (…) {…})` 會先在 callback 參數失敗。這時 `message` 照舊回報參數問題，`reason` 卻是 `blueprint-method:after`，因為真正擋住的是「不支援 `after`」。
4. **只有分析階段有 reason。** 排序、replay、dependency 階段的診斷本來就有明確的 `code`，不重複編碼。

### 實作方式

把 `throw new Error(訊息)` 換成 `reject(代碼, 訊息)`，丟出帶代碼的 `Rejection`。外層 `within(對象, 工作)` 則替「一般性」的代碼補上正在處理的方法名稱。這和後端在 service 層丟出帶錯誤碼的 domain exception，再由外層補上下文，是同樣的分工。

golden 只有一筆分析診斷，`$table->string('email')->fullText();`。它的 reason `modifier:fullText` 是先看原始碼推導、寫進 golden，再讓程式去符合，不是錄下程式的輸出。

## R9.3：範例移到 `samples/`

網站的內建範例按鈕原本直接讀 `packages/migration-core/tests/fixtures/` 底下的 PHP，等於產品依賴測試目錄。現在：

- **PHP 範例**是產品輸入，移到根目錄 `samples/`。網站、core 測試與 demo 共用同一份檔案。
- **golden JSON**是測試規格，留在 `tests/fixtures/`。

web 端只有 `apps/web/src/sample-sources.ts` 知道範例的位置，它用 Vite 的 `import.meta.glob` 一次載入。之後要再搬，只改這一個檔案。

## R9.4：覆蓋率量測

結果與方法見 [R9.4 報告](research/r9-coverage.zh-TW.md)。重點：

- 8 個公開專案、1,013 份 migrations：單檔獨立分析通過 50.8%，但專案 replay 只有 5 份得到可信快照。
- 補前 21 類拒絕原因（單檔 98.3%）後，也只有 1 個專案能全部通過。
- 2 個專案的整體阻斷來自檔名規則比 Laravel 嚴格。

這組數據是下一步「未知的粒度」決策的依據，決策本身不在本批範圍。

## 驗證

- `npm run verify`：15 個步驟通過，共 713 個測試（core 580、web 133），型別檢查、建置與 12 個 demo 都通過。
- R9.1 與 R9.2 的行為基準比對如上。
- 瀏覽器實際點擊 11 個內建範例並分析，結果與 main 逐行相同；單檔模式範例正常；console 沒有 warning 或 error。
- R9.4 從全新目錄重新抓取 8 個專案，報告與寫法分布都能逐位元組重現。
- 依專案規則，下載功能未測。
