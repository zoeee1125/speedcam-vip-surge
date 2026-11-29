/**
 * 神盾測速照相 (outpack) — VIP / 去廣告解鎖
 *
 * 原理：這個 app 用 StoreKit 1 買 `tw.com.ainvest.outpack.subs.removead.1m.1`，
 * 然後把 appStoreReceipt 送到 Apple 的 /verifyReceipt 換回 JSON，再自己解析
 * `latest_receipt_info[].expires_date_ms` 決定要不要顯示廣告。
 * 這裡直接改寫那個 JSON：status=0 + 一筆永不過期的 removead 交易。
 *
 * 目標：https://buy.itunes.apple.com/verifyReceipt
 *       https://sandbox.itunes.apple.com/verifyReceipt
 */

const CFG = {
  // 解鎖後到期時間（毫秒字串）。4102444800000 = 2100-01-01T00:00:00Z
  EXPIRE_MS: '4102444800000',
  EXPIRE_TEXT: '2100-01-01 00:00:00 Etc/GMT',
  // 假交易編號（純數字，Apple 用字串表示）
  TXID: '2000000000000001',
  PURCHASE_MS: '1700000000000',
  PURCHASE_TEXT: '2023-11-14 22:13:20 Etc/GMT',
  ENVIRONMENT: 'Production',
  DEBUG: false,
};

const PID = 'tw.com.ainvest.outpack.subs.removead.1m.1';
const BUNDLE = 'tw.com.ainvest.outpack';

function b64(str) {
  const tbl = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  let i = 0;
  // 先把 UTF-8 轉成 byte 陣列
  const bytes = [];
  for (let k = 0; k < str.length; k++) {
    let c = str.charCodeAt(k);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) { bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
    else { bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
  }
  while (i < bytes.length) {
    const b1 = bytes[i++], b2 = bytes[i++], b3 = bytes[i++];
    out += tbl[b1 >> 2];
    out += tbl[((b1 & 3) << 4) | (b2 === undefined ? 0 : b2 >> 4)];
    out += b2 === undefined ? '=' : tbl[((b2 & 15) << 2) | (b3 === undefined ? 0 : b3 >> 6)];
    out += b3 === undefined ? '=' : tbl[b3 & 63];
  }
  return out;
}

function tx() {
  return {
    original_transaction_id: CFG.TXID,
    product_id: PID,
    transaction_id: CFG.TXID,
    original_purchase_date_ms: CFG.PURCHASE_MS,
    original_purchase_date: CFG.PURCHASE_TEXT,
    purchase_date_ms: CFG.PURCHASE_MS,
    purchase_date: CFG.PURCHASE_TEXT,
    expires_date_ms: CFG.EXPIRE_MS,
    expires_date: CFG.EXPIRE_TEXT,
    quantity: '1',
    web_order_line_item_id: CFG.TXID,
    is_trial_period: 'false',
    is_in_intro_offer_period: 'false',
  };
}

function receiptObj() {
  return {
    bundle_id: BUNDLE,
    application_version: '122',
    in_app: [tx()],
    original_purchase_date_ms: CFG.PURCHASE_MS,
    original_purchase_date: CFG.PURCHASE_TEXT,
    receipt_creation_date_ms: CFG.PURCHASE_MS,
    receipt_creation_date: CFG.PURCHASE_TEXT,
    request_date_ms: CFG.PURCHASE_MS,
    request_date: CFG.PURCHASE_TEXT,
    expiration_date_ms: CFG.EXPIRE_MS,
    expiration_date: CFG.EXPIRE_TEXT,
  };
}

function forged() {
  const r = receiptObj();
  return {
    status: 0,
    environment: CFG.ENVIRONMENT,
    receipt: r,
    latest_receipt: b64(JSON.stringify(r)),
    latest_receipt_info: [tx()],
    pending_renewal_info: [{
      original_transaction_id: CFG.TXID,
      product_id: PID,
      auto_renew_product_id: PID,
      auto_renew_status: '1',
      is_in_billing_retry_period: '0',
    }],
  };
}

(function () {
  const url = $request.url || '';
  if (!/itunes\.apple\.com\/verifyReceipt/i.test(url)) {
    $done({});
    return;
  }
  const body = JSON.stringify(forged());
  if (CFG.DEBUG) {
    $notification.post('神盾 VIP', 'verifyReceipt 已改寫', url);
  }
  $done({
    body: body,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    status: 200,
  });
})();
