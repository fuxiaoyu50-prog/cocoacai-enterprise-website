'use strict';
// 零依赖 SMTP 客户端：支持 465(SSL 直连) 与 587(STARTTLS)
const net = require('net');
const tls = require('tls');

function b64(s) {
  return Buffer.from(String(s), 'utf8').toString('base64');
}
function encodeHeader(s) {
  return '=?UTF-8?B?' + b64(s) + '?=';
}
function foldBase64(s) {
  return String(s).replace(/(.{76})/g, '$1\r\n');
}

// 读取一行（以 CRLF 结尾），返回 Promise
function createReader(socket, onLine) {
  let buf = '';
  socket.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      onLine(line);
    }
  });
}

function buildMessage({ from, fromName, to, subject, text }) {
  const headers = [
    `From: ${encodeHeader(fromName || from)} <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
  ];
  // 点透明：行首为 . 的行双写
  const body = foldBase64(b64(text));
  return headers.join('\r\n') + '\r\n\r\n' + body + '\r\n';
}

async function sendMail(opts) {
  const {
    host, port, secure, user, pass, from, fromName, to, subject, text,
  } = opts;
  return new Promise((resolve, reject) => {
    let done = false;
    const fail = (e) => {
      if (done) return;
      done = true;
      try { socket.end(); } catch (_) { /* ignore */ }
      reject(e instanceof Error ? e : new Error(String(e)));
    };
    const ok = () => {
      if (done) return;
      done = true;
      try { socket.end(); } catch (_) { /* ignore */ }
      resolve();
    };

    let socket;
    const useSsl = secure || Number(port) === 465;
    const connectOpts = { host, port: Number(port) };
    if (useSsl) {
      socket = tls.connect({ ...connectOpts, servername: host }, () => onConnect());
    } else {
      socket = net.connect(connectOpts, () => onConnect());
    }
    socket.setTimeout(20000, () => fail(new Error('SMTP 连接超时')));
    socket.on('error', fail);

    // 命令队列：每收到一个完整 SMTP 响应就发出下一条
    let queue = [];
    let upgraded = false;

    function onConnect() {
      createReader(socket, onLine);
    }

    function startTls() {
      // 移除旧 reader 监听，升级为 TLS
      socket.removeAllListeners('data');
      const plain = socket;
      socket = tls.connect({ socket: plain, servername: host }, () => {
        createReader(socket, onLine);
        next(); // TLS 握手后重新 EHLO
      });
      socket.on('error', fail);
    }

    function next() {
      const cmd = queue.shift();
      if (cmd === undefined) return;
      if (cmd === '__STARTTLS__') { startTls(); return; }
      if (cmd === '__END__') { ok(); return; }
      socket.write(cmd + '\r\n');
    }

    function onLine(line) {
      // SMTP 响应：3 位码 + 空格表示该响应结束；'-' 表示还有后续行
      if (!/^\d{3} /.test(line)) return;
      const code = Number(line.slice(0, 3));
      if (code >= 400) { fail(new Error('SMTP 错误: ' + line)); return; }
      next();
    }

    // 初始 greeting(220) 也走 onLine → 触发第一条命令
    const message = buildMessage({ from, fromName, to, subject, text });
    queue = [
      'EHLO cocoacai.local',
    ];
    if (!useSsl) {
      queue.push('STARTTLS', '__STARTTLS__', 'EHLO cocoacai.local');
    }
    queue.push(
      'AUTH LOGIN',
      b64(user),
      b64(pass),
      `MAIL FROM:<${from}>`,
      `RCPT TO:<${to}>`,
      'DATA',
      message + '\r\n.',
      'QUIT',
      '__END__'
    );
  });
}

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function sendViaEnv({ to, subject, text }) {
  if (!smtpConfigured()) throw new Error('邮件服务未配置，暂无法发送验证码，请联系管理员重置密码');
  await sendMail({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || '1') !== '0',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    fromName: process.env.SMTP_FROM_NAME || '氧芙森林',
    to,
    subject,
    text,
  });
}

module.exports = { sendMail, sendViaEnv, smtpConfigured };
