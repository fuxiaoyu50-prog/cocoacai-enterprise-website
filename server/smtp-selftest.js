'use strict';
/**
 * SMTP 自测脚本（零依赖，验证邮件发送链路是否正常）
 *
 * 用法：
 *   1) 免凭证模式（推荐先用这个确认网络与代码正常）：
 *        node server/smtp-selftest.js --ethereal
 *      → 自动申请一个一次性测试邮箱，发信后打印在线预览链接
 *
 *   2) 真实授权码模式（验证你的邮箱是否配置正确）：
 *        set SMTP_HOST=smtp.qq.com
 *        set SMTP_PORT=465
 *        set SMTP_SECURE=1
 *        set SMTP_USER=你的邮箱@qq.com
 *        set SMTP_PASS=你的授权码
 *        node server/smtp-selftest.js
 *
 *   3) 指定收件人：
 *        node server/smtp-selftest.js --to someone@example.com
 *
 *   4) 发送验证码样式邮件（模拟忘记密码）：
 *        node server/smtp-selftest.js --ethereal --code 482915
 */
const https = require('https');
const { sendMail } = require('./smtp');

const argv = process.argv.slice(2);
function arg(name, fallback) {
  const i = argv.indexOf('--' + name);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
  return fallback;
}
function flag(name) { return argv.includes('--' + name); }

// 向 Ethereal 申请一次性测试邮箱（免费公开服务，无需注册）
function createEtherealAccount() {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.nodemailer.com',
        path: '/user',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': 2 },
        timeout: 15000,
      },
      (res) => {
        let body = '';
        res.on('data', (c) => { body += c; });
        res.on('end', () => {
          if (res.statusCode !== 200) return reject(new Error('申请测试邮箱失败 HTTP ' + res.statusCode + ' ' + body));
          try { resolve(JSON.parse(body)); } catch (e) { reject(new Error('测试邮箱返回格式异常')); }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('申请测试邮箱超时')));
    req.on('error', reject);
    req.write('{}');
    req.end();
  });
}

(async () => {
  const useEthereal = flag('ethereal');
  const code = arg('code', '');
  let cfg;

  if (useEthereal) {
    console.log('→ 正在申请 Ethereal 一次性测试邮箱…');
    const acc = await createEtherealAccount();
    cfg = {
      host: acc.smtp.host,
      port: acc.smtp.port,
      secure: acc.smtp.secure,
      user: acc.user,
      pass: acc.pass,
      from: acc.user,
      fromName: '氧芙森林测试',
      preview: acc.web,
    };
    console.log('  测试邮箱：', acc.user);
  } else {
    const missing = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].filter((k) => !process.env[k]);
    if (missing.length) {
      console.error('缺少环境变量：' + missing.join(', '));
      console.error('提示：想先免配置验证，可运行  node server/smtp-selftest.js --ethereal');
      process.exit(1);
    }
    cfg = {
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 465),
      secure: String(process.env.SMTP_SECURE || '1') !== '0',
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      fromName: process.env.SMTP_FROM_NAME || '氧芙森林',
    };
    console.log('→ 使用环境变量中的 SMTP 配置：', cfg.host + ':' + cfg.port);
  }

  const to = arg('to', cfg.user);
  const subject = code ? '【氧芙森林】密码找回验证码' : '【氧芙森林】SMTP 配置测试邮件';
  const text = code
    ? `您正在找回氧芙森林工作台账号的密码。\n\n验证码：${code}\n\n验证码 10 分钟内有效，请勿泄露给他人。`
    : `这是一封 SMTP 配置测试邮件。\n\n发送时间：${new Date().toLocaleString('zh-CN')}\n服务器：${cfg.host}:${cfg.port}\n\n如果你收到这封邮件，说明发信配置正确。`;

  console.log('→ 正在发送到：', to);
  try {
    await sendMail({ ...cfg, to, subject, text });
    console.log('✓ 发送成功');
    if (cfg.preview) {
      console.log('  在线预览（点开即可看到这封邮件）：');
      console.log('  ' + cfg.preview);
    }
    console.log('\n下一步：把 SMTP_HOST / SMTP_PORT / SMTP_SECURE / SMTP_USER / SMTP_PASS 填入部署环境的 runtime.environment 即可激活线上找回密码。');
  } catch (e) {
    console.error('✗ 发送失败：', e.message);
    console.error('\n常见原因：');
    console.error('  · 465 端口用 SSL（SMTP_SECURE=1）；587 端口用 STARTTLS（SMTP_SECURE=0）');
    console.error('  · QQ/163 等需使用「授权码」而非登录密码，且需先在邮箱设置中开启 SMTP 服务');
    console.error('  · 企业邮箱/云服务器可能封禁 25 端口，请改用 465 或 587');
    process.exit(1);
  }
})();
