'use strict';
// 备份失败告警：飞书群机器人 Webhook（FEISHU_ALERT_WEBHOOK 只放在服务器环境变量里，不入库）
// 用法：node ops/backup/alert.js "标题" "正文"
const WEBHOOK = String(process.env.FEISHU_ALERT_WEBHOOK || '').trim();

async function sendAlert(title, text) {
  if (!WEBHOOK) {
    console.error('[alert] 未配置 FEISHU_ALERT_WEBHOOK，告警未发送');
    return { ok: false, skipped: true };
  }
  const body = {
    msg_type: 'text',
    content: { text: `【氧芙森林】${title}\n${text}` },
  };
  const res = await fetch(WEBHOOK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let data = {};
  try { data = JSON.parse(raw); } catch (_) { data = { raw }; }
  const ok = res.ok && (data.code === 0 || data.StatusCode === 0 || data.status_code === 0 || data.code === undefined);
  if (!ok) console.error(`[alert] 发送失败 HTTP ${res.status} ${raw.slice(0, 200)}`);
  return { ok, status: res.status };
}

module.exports = { sendAlert };

if (require.main === module) {
  const title = process.argv[2] || '备份任务告警（无标题）';
  const text = process.argv[3] || '';
  sendAlert(title, text)
    .then((r) => { if (!r.ok) process.exitCode = 1; })
    .catch((e) => { console.error('[alert] 异常：', e.message); process.exitCode = 1; });
}
