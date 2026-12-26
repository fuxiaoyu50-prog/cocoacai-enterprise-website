'use strict';
const test = require('node:test');
const assert = require('node:assert');

const { createFailureLimiter, createFixedWindowLimiter } = require('../server/ratelimit');

// 可控时钟：不依赖真实计时，避免 CI 慢机器上跨窗口造成偶发失败
function fakeClock(start = 1000000) {
  let t = start;
  const now = () => t;
  now.advance = (ms) => { t += ms; };
  return now;
}

test('失败限流：连续失败达到上限后锁定，登录成功清零', async () => {
  const now = fakeClock();
  const lim = createFailureLimiter({ maxFailures: 3, windowMs: 60000, lockMs: 60000, now });
  assert.strictEqual((await lim.check('k')).allowed, true);
  await lim.fail('k'); await lim.fail('k');
  assert.strictEqual((await lim.check('k')).allowed, true);
  await lim.fail('k');
  const locked = await lim.check('k');
  assert.strictEqual(locked.allowed, false, '第 3 次失败后应锁定');
  assert.ok(locked.retryAfterMs > 0 && locked.retryAfterMs <= 60000);

  const lim2 = createFailureLimiter({ maxFailures: 3, now });
  await lim2.fail('a'); await lim2.fail('a'); await lim2.ok('a');
  await lim2.fail('a'); await lim2.fail('a');
  assert.strictEqual((await lim2.check('a')).allowed, true, '成功清零后不应锁定');
});

test('失败限流：锁定期满自动解除；不同 key 互不影响', async () => {
  const now = fakeClock();
  const lim = createFailureLimiter({ maxFailures: 1, windowMs: 1000, lockMs: 30, now });
  await lim.fail('k');
  assert.strictEqual((await lim.check('k')).allowed, false);
  assert.strictEqual((await lim.check('other')).allowed, true);
  now.advance(31);
  assert.strictEqual((await lim.check('k')).allowed, true, '锁定 30ms 后应解除');
});

test('固定窗口限流：窗口内超过阈值拒绝，窗口滚动后恢复', async () => {
  const now = fakeClock();
  const lim = createFixedWindowLimiter({ now });
  const key = 'prod:1.2.3.4';
  for (let i = 0; i < 3; i += 1) {
    assert.strictEqual((await lim.hit(key, 3, 40)).allowed, true, `第 ${i + 1} 次应放行`);
  }
  const blocked = await lim.hit(key, 3, 40);
  assert.strictEqual(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  assert.strictEqual((await lim.hit('other:1.2.3.4', 3, 40)).allowed, true, '不同 key 独立计数');
  now.advance(41);
  assert.strictEqual((await lim.hit(key, 3, 40)).allowed, true, '窗口结束后应重新放行');
});

test('固定窗口限流：容量打满时按最旧淘汰，绝不清零其他 key 的计数', async () => {
  const now = fakeClock();
  const lim = createFixedWindowLimiter({ maxKeys: 4, now });
  const victim = 'account:victim';
  // 先把 victim 打到限流阈值
  for (let i = 0; i < 3; i += 1) await lim.hit(victim, 3, 600000);
  assert.strictEqual((await lim.hit(victim, 3, 600000)).allowed, false, 'victim 应已被限流');
  // 攻击者用大量随机 key 打满容量，触发容量保护
  for (let i = 0; i < 30; i += 1) await lim.hit(`flood:${i}`, 100, 600000);
  assert.ok(lim.size() <= 4, '容量不得超过上限');
  assert.strictEqual(
    (await lim.hit(victim, 3, 600000)).allowed,
    false,
    'victim 的计数不能被容量保护清零，否则攻击者可借此绕过限流',
  );
});

test('失败计数限流：过期 key 会被主动清理，不会永久留存', async () => {
  const now = fakeClock();
  const lim = createFailureLimiter({ maxFailures: 5, windowMs: 1000, lockMs: 1000, now });
  for (let i = 0; i < 20; i += 1) await lim.fail(`old-${i}`);
  assert.strictEqual(lim.size(), 20);
  now.advance(2000); // 全部失败记录过期
  for (let i = 0; i < 256; i += 1) await lim.fail('warmup'); // 触发周期淘汰
  assert.ok(lim.size() < 20, `过期 key 应被清理，当前仍留存 ${lim.size()} 个`);
  assert.strictEqual((await lim.check('old-0')).allowed, true, '过期后应重新允许尝试');
});

test('限流接口为异步（可被 Redis 实现替换）', () => {
  const lim = createFailureLimiter();
  const res = lim.check('k');
  assert.ok(res && typeof res.then === 'function', 'check 必须返回 Promise，才能零改动切换到 Redis');
  assert.ok(lim.fail('k') instanceof Promise);
  assert.ok(lim.ok('k') instanceof Promise);
  assert.ok(createFixedWindowLimiter().hit('k', 1, 1000) instanceof Promise);
});
