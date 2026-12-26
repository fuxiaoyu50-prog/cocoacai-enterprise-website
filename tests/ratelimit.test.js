'use strict';
const test = require('node:test');
const assert = require('node:assert');

const { createFailureLimiter, createFixedWindowLimiter } = require('../server/ratelimit');

test('失败限流：连续失败达到上限后锁定，登录成功清零', async () => {
  const lim = createFailureLimiter({ maxFailures: 3, windowMs: 60000, lockMs: 60000 });
  assert.strictEqual((await lim.check('k')).allowed, true);
  await lim.fail('k'); await lim.fail('k');
  assert.strictEqual((await lim.check('k')).allowed, true);
  await lim.fail('k');
  const locked = await lim.check('k');
  assert.strictEqual(locked.allowed, false, '第 3 次失败后应锁定');
  assert.ok(locked.retryAfterMs > 0 && locked.retryAfterMs <= 60000);

  const lim2 = createFailureLimiter({ maxFailures: 3 });
  await lim2.fail('a'); await lim2.fail('a'); await lim2.ok('a');
  await lim2.fail('a'); await lim2.fail('a');
  assert.strictEqual((await lim2.check('a')).allowed, true, '成功清零后不应锁定');
});

test('失败限流：锁定期满自动解除；不同 key 互不影响', async () => {
  const lim = createFailureLimiter({ maxFailures: 1, windowMs: 1000, lockMs: 30 });
  await lim.fail('k');
  assert.strictEqual((await lim.check('k')).allowed, false);
  assert.strictEqual((await lim.check('other')).allowed, true);
  await new Promise((r) => setTimeout(r, 45));
  assert.strictEqual((await lim.check('k')).allowed, true);
});

test('固定窗口限流：窗口内超过阈值拒绝，窗口滚动后恢复', async () => {
  const lim = createFixedWindowLimiter();
  const key = 'prod:1.2.3.4';
  for (let i = 0; i < 3; i += 1) {
    assert.strictEqual((await lim.hit(key, 3, 40)).allowed, true, `第 ${i + 1} 次应放行`);
  }
  const blocked = await lim.hit(key, 3, 40);
  assert.strictEqual(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  assert.strictEqual((await lim.hit('other:1.2.3.4', 3, 40)).allowed, true, '不同 key 独立计数');
  await new Promise((r) => setTimeout(r, 60));
  assert.strictEqual((await lim.hit(key, 3, 40)).allowed, true, '窗口结束后应重新放行');
});

test('限流接口为异步（可被 Redis 实现替换）', () => {
  const lim = createFailureLimiter();
  const res = lim.check('k');
  assert.ok(res && typeof res.then === 'function', 'check 必须返回 Promise，才能零改动切换到 Redis');
  assert.ok(lim.fail('k') instanceof Promise);
  assert.ok(lim.ok('k') instanceof Promise);
  assert.ok(createFixedWindowLimiter().hit('k', 1, 1000) instanceof Promise);
});
