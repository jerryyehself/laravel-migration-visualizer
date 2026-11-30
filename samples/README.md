# 內建範例

這裡的 PHP migration 是**產品輸入**：網頁工作台的內建範例按鈕、core 測試與 `examples/` 的 demo 都讀同一份檔案。

對應的預期結果（golden JSON）是**測試規格**，仍放在 `packages/migration-core/tests/fixtures/` 的同名資料夾。只有測試會用到、且不屬於某組範例的 PHP，也留在那裡。

| 資料夾 | 內容 |
|---|---|
| `001_create_users.php`、`002_update_users.php` | 單檔模式範例與第一個 golden 規格 |
| `project/` | 三檔成功範例與失敗範例 |
| `indexes/`、`foreign-keys/`、`table-lifecycle/`、`column-helpers/` | 各功能的成功／失敗範例 |
| `laravel-12/` | 固定 commit 的 Laravel 12 官方 migrations；原始位元組、來源與授權見 `provenance.json`、`LICENSE.md` |
| `commerce/` | 自行撰寫的十二檔訂單系統範例，說明見其 README |

修改這裡的檔案會同時改變網站範例與測試輸入，請一併檢查對應的 golden。
