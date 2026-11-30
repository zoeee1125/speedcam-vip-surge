# 神盾測速照相 VIP（去廣告）— Surge 模組

用 Surge 改寫 **App Store 收據驗證**的回應，讓「神盾測速照相」(outpack, `tw.com.ainvest.outpack`) 永久判定為已訂閱去廣告方案。

不需要越獄、不需要重簽 IPA、不改二進位。

> 實測：神盾測速照相 2.0.9（App Store 版，iOS）一次生效，去廣告解鎖成功。

---

## 安裝

1. 下載並信任 Surge 的 MITM 憑證（Surge → 設定 → MITM → 安裝憑證 → 到「設定 → 一般 → 關於本機 → 憑證信任設定」開啟）。
2. Surge → **模組** → 右上 `+` → **從 URL 安裝**：

   ```
   https://raw.githubusercontent.com/zoeee1125/speedcam-vip-surge/main/SpeedCamVIP.sgmodule
   ```

3. 確認 Surge 首頁的「MITM」與「Rewrite」都開啟，然後**完全關閉神盾再重開**（要重跑收據檢查）。

`script-path` 是 raw URL，模組會自己抓腳本（Surge 預設每 86400 秒更新一次），手機上不用放任何檔案。

---

## 為什麼是這條 URL

逆向 `outpack` 2.0.9（arm64，已解密）後確認，這個 app 的去廣告判定鏈是純 StoreKit 1 + Apple 伺服器，**沒有任何自家伺服器參與**：

| 證據 | 內容 |
|---|---|
| 商品 ID | `tw.com.ainvest.outpack.subs.removead.1m.1`（月訂閱去廣告） |
| 收據驗證 | `https://buy.itunes.apple.com/verifyReceipt`（binary 內只有 production 這一條） |
| 回應模型 | `class cSubsReport { environment, latest_receipt, latest_receipt_info, pending_renewal_info, receipt, status }` |
| 交易模型 | `class cLatestReceiptInfo { product_id, transaction_id, expires_date_ms, … }`、`class cInApp { … }` |
| 續訂模型 | `class cPendingRenewalInfo { auto_renew_product_id, auto_renew_status, … }` |
| 錯誤碼 | `enum emRefreshSubsReportStatus { CannotRetrieveData, PhoneReceiptNoExist, Updated, StatusError21003, StatusErrorOther }` ← 21003 是 Apple 收據驗證失敗碼 |
| 判定結果 | `enum emSubsPowerStatus { None, YES, NO, NextChk, PhoneReceiptNoExist }`，之後呼叫 `SettingAdBannerVisibleity` 決定要不要顯示廣告 |

也就是說：app 把 `appStoreReceiptURL` 的收據 POST 給 Apple，拿回一份 JSON，自己解析 `latest_receipt_info[].expires_date_ms` 有沒有過期。**把那份 JSON 換掉，就等於換掉判定結果。**

app 自己伺服器上的端點（`ainvest.com.tw/OutpackWeb/*.php`、`:56888/OutpackSubs/GetInfo`）只負責測速點資料、備份、訊息，跟 VIP 無關。

---

## 腳本做了什麼

`speedcam-vip.js` 只對 `buy.itunes.apple.com/verifyReceipt` 生效，回一份偽造的驗證成功回應：

```json
{
  "status": 0,
  "environment": "Production",
  "receipt": { "bundle_id": "tw.com.ainvest.outpack", "in_app": [ … ], … },
  "latest_receipt_info": [ { "product_id": "tw.com.ainvest.outpack.subs.removead.1m.1",
                             "expires_date_ms": "4102444800000", … } ],
  "pending_renewal_info": [ { "auto_renew_status": "1", … } ]
}
```

- 到期時間固定寫 **2100-01-01**，所以就算 app 拿伺服器時間（`ServerToday`）來比也一定過。
- 所有 `*_ms` / `*_date` 都照 Apple 原始格式輸出成**字串**（Swift `Codable` 用 `String` 解，給數字會整個 decode 失敗）。
- 其他網域一律 pass through，不影響你手機上任何其他 App。

想改到期時間或交易編號，改 `speedcam-vip.js` 最上面的 `CFG` 就好。

---

## 生效檢查

- 打開神盾 → 側邊選單應看不到「去廣告」的購買入口／橫幅廣告消失。
- 或 Surge → 請求記錄 → 找 `buy.itunes.apple.com/verifyReceipt`，回應內容應是上面那份 JSON。

## 排錯

| 現象 | 原因 / 處理 |
|---|---|
| 完全沒看到 `verifyReceipt` 請求 | 這台裝的不是 App Store 版本（重簽／側載的 IPA 沒有 `StoreKit/receipt`），app 直接判定 `PhoneReceiptNoExist`，不會發請求。→ 改用 App Store 版安裝，或走「重簽 + 二進位修補」路線。 |
| 有請求但廣告還在 | 回應沒被改寫：確認模組的 `[MITM]` 有含 `buy.itunes.apple.com`（你的 profile 若自己寫死 `hostname =`，以 profile 為準，`%APPEND%` 不會生效）。 |
| 請求走 QUIC / 連線失敗 | 模組的 `[Rule]` 已經 `REJECT` 掉 `itunes.apple.com` 的 QUIC，確認規則有載入。 |
| 憑證錯誤 | MITM 憑證沒裝或沒信任（見安裝第 1 步）。 |
| 開完 app 一陣子又出現廣告 | 收據檢查是定期跑的，Surge 要保持開啟；把它加進 Surge 的常駐。 |

## 檔案

```
SpeedCamVIP.sgmodule    Surge 模組（訂閱這個）
speedcam-vip.js         http-response 腳本
tools/test.js           離線測試：驗證偽造 JSON 的欄位/型別符合 cSubsReport 等模型
```

跑測試：

```bash
node tools/test.js          # ALL PASS
node tools/test.js --print  # 印出完整偽造 JSON
```

---

## 為什麼 `[MITM]` 不含 `sandbox.itunes.apple.com`

App Store 版的神盾測速照相,主 binary 裡只有 `https://buy.itunes.apple.com/verifyReceipt` 這一條 URL(全 binary 掃 `sandbox` 字串 0 命中),它只會打 production 端點。

`sandbox.itunes.apple.com` 原本是防禦性加進去的。實測發現它在 Surge 請求紀錄裡持續 `failed`,原因是 **iOS 系統自己的 StoreKit／itunesstored 背景連線**會去打沙盒端點,而那些連線有憑證 pinning,Surge 一攔就失敗。那些 failure 與本模組無關(神盾從來沒用過那個端點),但會讓日誌變髒,所以移除了。

只有在改用 **TestFlight / Development 簽章的建置**時才需要把它加回來:

```
[MITM]
hostname = %APPEND% buy.itunes.apple.com, sandbox.itunes.apple.com
```

並把 `[Script]` 的 pattern 改回 `^https?://(buy|sandbox)\.itunes\.apple\.com/verifyReceipt`。
