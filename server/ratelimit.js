'use strict';
// 限流抽象层（T1-P0-1）
// 目的：把限流状态从业务代码里剥离出来，将来换成 Redis 集中式实现时只改本文件、不改调用方。
//
// 接口契约（全部 async：Redis 实现必然是异步的，调用方现在就用 await，替换时零改动）：
//   check(key)              -> Promise<{ allowed, retryAfterMs }>   查询是否被锁定
//   fail(key)               -> Promise<void>                        记录一次失败
//   ok(key)                 -> Promise<void>                        记录一次成功（清零）
//   hit(key, max, windowMs) -> Promise<{ allowed, retryAfterMs }>   固定窗口计数限流
//
// 已知限制（F3，T1 首批必修）：以下均为进程内内存实现，只在单个 Node 实例内有效。
// 多实例部署时每个实例各自计数，实际放行量 = 实例数 × 阈值，因此上线多实例前
// 必须接入 Redis（INCR + PEXPIRE，保留同样的异步接口），否则不得宣称具备暴力破解防护。

const MAX_KEYS = 20000;

// 失败次数窗口限流：windowMs 内失败 maxFailures 次后锁定 lockMs（登录、商城登录共用）
function createFailureLimiter(opts = {}) {
  const maxFailures = Number(opts.maxFailures) > 0 ? Number(opts.maxFailures) : 5;
  const windowMs = Number(opts.windowMs) > 0 ? Number(opts.windowMs) : 10 * 60 * 1000;
  const lockMs = Number(opts.lockMs) > 0 ? Number(opts.lockMs) : 10 * 60 * 1000;
  // 时钟可注入：生产用 Date.now，测试用可控时钟，避免依赖真实计时的脆弱用例
  const clock = typeof opts.now === 'function' ? opts.now : Date.now;
  const hits = new Map();

  function rec(key) {
    const r = hits.get(key) || { fails: [], lockedUntil: 0 };
    r.fails = r.fails.filter((t) => clock() - t < windowMs);
    return r;
  }
  function prune() {
    if (hits.size <= MAX_KEYS) return;
    const now = clock();
    for (const [k, v] of hits) {
      if (!v.fails.length && v.lockedUntil <= now) hits.delete(k);
    }
  }

  return {
    async check(key) {
      const r = rec(key);
      const wait = r.lockedUntil - clock();
      return wait > 0 ? { allowed: false, retryAfterMs: wait } : { allowed: true, retryAfterMs: 0 };
    },
    async fail(key) {
      const r = rec(key);
      r.fails.push(clock());
      if (r.fails.length >= maxFailures) {
        r.lockedUntil = clock() + lockMs;
        r.fails = [];
      }
      hits.set(key, r);
      prune();
    },
    async ok(key) {
      hits.delete(key);
    },
  };
}

// 固定窗口计数限流：用于公开接口（验证码、下单、查询、注册等）的粗粒度防刷
function createFixedWindowLimiter(opts = {}) {
  const maxKeys = Number(opts.maxKeys) > 0 ? Number(opts.maxKeys) : MAX_KEYS;
  const clock = typeof opts.now === 'function' ? opts.now : Date.now;
  const buckets = new Map();

  function prune(now) {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
    if (buckets.size > maxKeys) buckets.clear();
  }

  return {
    async hit(key, max, windowMs) {
      const now = clock();
      let b = buckets.get(key);
      if (!b || b.resetAt <= now) b = { count: 0, resetAt: now + windowMs };
      if (b.count >= max) {
        buckets.set(key, b);
        return { allowed: false, retryAfterMs: Math.max(1, b.resetAt - now) };
      }
      b.count += 1;
      buckets.set(key, b);
      if (buckets.size > maxKeys) prune(now);
      return { allowed: true, retryAfterMs: 0 };
    },
  };
}

module.exports = { createFailureLimiter, createFixedWindowLimiter };
