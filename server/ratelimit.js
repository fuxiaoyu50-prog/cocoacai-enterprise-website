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
// 失败计数限流的周期性淘汰间隔（写入次数），兼顾内存回收与单次扫描开销
const SWEEP_EVERY = 256;

// 失败次数窗口限流：windowMs 内失败 maxFailures 次后锁定 lockMs（登录、商城登录共用）
function createFailureLimiter(opts = {}) {
  const maxFailures = Number(opts.maxFailures) > 0 ? Number(opts.maxFailures) : 5;
  const windowMs = Number(opts.windowMs) > 0 ? Number(opts.windowMs) : 10 * 60 * 1000;
  const lockMs = Number(opts.lockMs) > 0 ? Number(opts.lockMs) : 10 * 60 * 1000;
  // 时钟可注入：生产用 Date.now，测试用可控时钟，避免依赖真实计时的脆弱用例
  const clock = typeof opts.now === 'function' ? opts.now : Date.now;
  const hits = new Map();
  let calls = 0;

  function rec(key) {
    const r = hits.get(key) || { fails: [], lockedUntil: 0, lastActive: 0 };
    r.fails = r.fails.filter((t) => clock() - t < windowMs);
    return r;
  }
  // 淘汰策略（两段式，均在容量压力或周期性时机触发，避免每请求 O(n) 全表扫描）：
  // 1) 时间清理：失败记录全部过期且未锁定的 key 直接删除，避免历史 key 永久留存；
  // 2) 容量兜底：仍超过 MAX_KEYS 时，按「最近活跃时间」从旧到新淘汰到上限以内。
  //    不整表清空——清空等于把所有计数归零，攻击者可用大量随机 key 触发后绕过限流。
  function sweep() {
    const now = clock();
    for (const [k, v] of hits) {
      const alive = v.fails.some((t) => now - t < windowMs);
      if (!alive && v.lockedUntil <= now) hits.delete(k);
    }
    if (hits.size <= MAX_KEYS) return;
    // 容量兜底：绝不淘汰「正在锁定中」的 key，否则攻击者可用大量随机 key 把有效锁定冲掉。
    // 其余按最近活跃时间从旧到新淘汰。
    const candidates = Array.from(hits.entries())
      .filter(([, v]) => v.lockedUntil <= now)
      .sort((a, b) => (a[1].lastActive || 0) - (b[1].lastActive || 0));
    for (const [k] of candidates) {
      if (hits.size <= MAX_KEYS) break;
      hits.delete(k);
    }
  }

  return {
    async check(key) {
      const r = rec(key);
      const wait = r.lockedUntil - clock();
      return wait > 0 ? { allowed: false, retryAfterMs: wait } : { allowed: true, retryAfterMs: 0 };
    },
    async fail(key) {
      const now = clock();
      const r = rec(key);
      r.fails.push(now);
      r.lastActive = now;
      if (r.fails.length >= maxFailures) {
        r.lockedUntil = now + lockMs;
        r.fails = [];
      }
      hits.set(key, r);
      calls += 1;
      if (calls % SWEEP_EVERY === 0 || hits.size > MAX_KEYS) sweep();
    },
    async ok(key) {
      hits.delete(key);
    },
    // 观测用：当前留存 key 数，便于测试与运行排查
    size() {
      return hits.size;
    },
  };
}

// 固定窗口计数限流：用于公开接口（验证码、下单、查询、注册等）的粗粒度防刷
function createFixedWindowLimiter(opts = {}) {
  const maxKeys = Number(opts.maxKeys) > 0 ? Number(opts.maxKeys) : MAX_KEYS;
  const clock = typeof opts.now === 'function' ? opts.now : Date.now;
  const buckets = new Map();

  // 容量保护：先清过期窗口，仍超限则按「窗口到期时间」从旧到新淘汰到上限。
  // 绝不能整表 clear()：那会把所有用户计数归零，攻击者用大量随机 key 打满容量即可解除限流。
  function prune(now) {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
    if (buckets.size <= maxKeys) return;
    // 容量兜底：优先淘汰「未达限流阈值」且窗口最新（刚出现）的 key。
    // 正在限流中的 key 必须保留——否则攻击者用大量随机 key 冲容量即可把生效的限流洗掉。
    const candidates = Array.from(buckets.entries())
      .filter(([, v]) => v.count < v.limit)
      .sort((a, b) => b[1].resetAt - a[1].resetAt);
    for (const [k] of candidates) {
      if (buckets.size <= maxKeys) break;
      buckets.delete(k);
    }
  }

  return {
    async hit(key, max, windowMs) {
      const now = clock();
      let b = buckets.get(key);
      if (!b || b.resetAt <= now) b = { count: 0, resetAt: now + windowMs, limit: max };
      if (b.count >= max) {
        buckets.set(key, b);
        return { allowed: false, retryAfterMs: Math.max(1, b.resetAt - now) };
      }
      b.count += 1;
      buckets.set(key, b);
      if (buckets.size > maxKeys) prune(now);
      return { allowed: true, retryAfterMs: 0 };
    },
    // 观测用：当前留存 key 数
    size() {
      return buckets.size;
    },
  };
}

module.exports = { createFailureLimiter, createFixedWindowLimiter };
