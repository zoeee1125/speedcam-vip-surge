#!/usr/bin/env node
/**
 * 離線測試 speedcam-vip.js：模擬 Surge 的 http-response 環境，
 * 驗證 forged JSON 的欄位與型別是否符合 cSubsReport / cReceipt /
 * cLatestReceiptInfo / cPendingRenewalInfo 的 Codable 模型。
 *
 *   node tools/test.js            # 跑預設案例
 *   node tools/test.js --print    # 印出完整 JSON
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SCRIPT = path.join(__dirname, '..', 'speedcam-vip.js');
const src = fs.readFileSync(SCRIPT, 'utf8');

function run(url) {
  let out = null;
  const sandbox = {
    $request: { url, method: 'POST', headers: {}, body: '{"receipt-data":"AAAA"}' },
    $response: { status: 200, headers: { 'Content-Type': 'application/json' }, body: '{"status":21007}' },
    $done: (v) => { out = v; },
    $notification: { post: () => {} },
    console,
    JSON,
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { timeout: 5000 });
  return out;
}

const EXPECT = {
  cSubsReport: ['environment', 'latest_receipt', 'latest_receipt_info', 'pending_renewal_info', 'receipt', 'status'],
  cReceipt: ['bundle_id', 'in_app', 'expiration_date_ms', 'original_purchase_date_ms',
    'receipt_creation_date_ms', 'request_date_ms', 'expiration_date', 'original_purchase_date',
    'receipt_creation_date', 'request_date'],
  cLatestReceiptInfo: ['original_transaction_id', 'product_id', 'transaction_id', 'cancellation_date_ms',
    'expires_date_ms', 'original_purchase_date_ms', 'purchase_date_ms', 'cancellation_date',
    'expires_date', 'original_purchase_date', 'purchase_date'],
  cPendingRenewalInfo: ['auto_renew_product_id', 'auto_renew_status', 'grace_period_expires_date_ms',
    'original_transaction_id', 'product_id'],
};
const PID = 'tw.com.ainvest.outpack.subs.removead.1m.1';

let fail = 0;
function check(ok, msg) {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${msg}`);
  if (!ok) fail++;
}

// --- case 1: production verifyReceipt ---
const r1 = run('https://buy.itunes.apple.com/verifyReceipt');
check(!!r1, 'verifyReceipt 有回傳 $done 內容');
if (r1) {
  const o = JSON.parse(r1.body);
  check(o.status === 0, `status === 0 (got ${o.status})`);
  for (const k of EXPECT.cSubsReport) check(k in o, `cSubsReport.${k} 存在`);
  for (const k of EXPECT.cReceipt) check(k in o.receipt, `cReceipt.${k} 存在`);
  check(Array.isArray(o.latest_receipt_info) && o.latest_receipt_info.length === 1,
    'latest_receipt_info 是長度 1 的陣列');
  const t = o.latest_receipt_info[0];
  for (const k of EXPECT.cLatestReceiptInfo) {
    if (k === 'cancellation_date_ms' || k === 'cancellation_date') continue;
    check(k in t, `cLatestReceiptInfo.${k} 存在`);
  }
  check(t.product_id === PID, 'product_id 是 removead 訂閱');
  check(/^\d+$/.test(t.expires_date_ms), 'expires_date_ms 是純數字字串（Apple 格式）');
  const exp = Number(t.expires_date_ms);
  check(exp > Date.now() + 3650 * 86400 * 1000, '到期時間 > 10 年後');
  check(o.receipt.in_app[0].product_id === PID, 'receipt.in_app[0] 也是 removead');
  for (const k of EXPECT.cPendingRenewalInfo) {
    if (k === 'grace_period_expires_date_ms') continue;
    check(k in o.pending_renewal_info[0], `cPendingRenewalInfo.${k} 存在`);
  }
  // 所有 *_ms 必須是字串，否則 Swift Codable(String) 會解碼失敗
  const msKeys = ['expires_date_ms', 'purchase_date_ms', 'original_purchase_date_ms'];
  for (const k of msKeys) check(typeof t[k] === 'string', `${k} 型別是 string`);
  check(typeof o.status === 'number', 'status 型別是 number');
  // latest_receipt 必須是可 base64 解回 JSON 的字串
  try {
    const decoded = Buffer.from(o.latest_receipt, 'base64').toString('utf8');
    const inner = JSON.parse(decoded);
    check(inner.bundle_id === 'tw.com.ainvest.outpack', 'latest_receipt 可 base64 解回 receipt JSON');
  } catch (e) {
    check(false, `latest_receipt base64 解碼失敗: ${e.message}`);
  }
  check(r1.headers && /json/.test(r1.headers['Content-Type'] || ''), 'Content-Type 是 JSON');
  if (process.argv.includes('--print')) console.log(JSON.stringify(o, null, 2));
}

// --- case 2: sandbox ---
const r2 = run('https://sandbox.itunes.apple.com/verifyReceipt');
check(!!r2, 'sandbox verifyReceipt 也被改寫');

// --- case 3: 不相關 URL 不應被動到 ---
const r3 = run('https://api.trakt.tv/users/settings');
check(r3 === null || (r3 && !r3.body), '不相關 URL 不動（pass through）');

console.log(`\n${fail === 0 ? 'ALL PASS' : fail + ' FAILED'}`);
process.exit(fail === 0 ? 0 : 1);
