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
  const maxKeys = Number(opts.maxKeys) > 0 ? Number(opts.maxKeys) : MAX_KEYS;
  // 时钟可注入：生产用 Date.now，测试用可控时钟，避免依赖真实计时的脆弱用例
  const clock = typeof opts.now === 'function' ? opts.now : Date.now;
  const hits = new Map();
  let calls = 0;

  function rec(key) {
    const r = hits.get(key) || { fails: [], lockedUntil: 0, lastActive: 0 };
    r.fails = r.fails.filter((t) => clock() - t < windowMs);
    return r;
  }
  // 周期清理只负责过期数据；容量硬上限由新 key 写入前的 makeRoom() 保证。
  function sweep() {
    const now = clock();
    for (const [k, v] of hits) {
      const alive = v.fails.some((t) => now - t < windowMs);
      if (!alive && v.lockedUntil <= now) hits.delete(k);
    }
  }

  // 新 key 准入：先清过期项，再淘汰最久未活跃的未锁定项。
  // 若所有现存 key 都在锁定中，返回 false：调用方必须拒绝新 key，而不是继续扩容或洗掉旧锁定。
  function makeRoom(now) {
    let oldestKey = null;
    let oldestActive = Infinity;
    for (const [k, v] of hits) {
      const alive = v.fails.some((t) => now - t < windowMs);
      if (!alive && v.lockedUntil <= now) {
        hits.delete(k);
        if (hits.size < maxKeys) return true;
      } else if (v.lockedUntil <= now && (v.lastActive || 0) < oldestActive) {
        oldestKey = k;
        oldestActive = v.lastActive || 0;
      }
    }
    if (hits.size < maxKeys) return true;
    if (oldestKey !== null) {
      hits.delete(oldestKey);
      return true;
    }
    return false;
  }

  // 全部 key 锁定时，对新 key fail-closed，并返回最早可能解除容量饱和的等待时间。
  function saturatedRetryAfter(now) {
    let earliest = Infinity;
    for (const v of hits.values()) {
      if (v.lockedUntil <= now) return 0;
      earliest = Math.min(earliest, v.lockedUntil - now);
    }
    return Number.isFinite(earliest) ? Math.max(1, earliest) : 0;
  }

  return {
    async check(key) {
      const now = clock();
      const r = hits.get(key);
      if (!r) {
        if (hits.size >= maxKeys) {
          const wait = saturatedRetryAfter(now);
          if (wait > 0) return { allowed: false, retryAfterMs: wait };
        }
        return { allowed: true, retryAfterMs: 0 };
      }
      r.fails = r.fails.filter((t) => now - t < windowMs);
      const wait = r.lockedUntil - now;
      return wait > 0 ? { allowed: false, retryAfterMs: wait } : { allowed: true, retryAfterMs: 0 };
    },
    async fail(key) {
      const now = clock();
      if (!hits.has(key) && hits.size >= maxKeys && !makeRoom(now)) return;
      const r = rec(key);
      r.fails.push(now);
      r.lastActive = now;
      if (r.fails.length >= maxFailures) {
        r.lockedUntil = now + lockMs;
        r.fails = [];
      }
      hits.set(key, r);
      calls += 1;
      if (calls % SWEEP_EVERY === 0) sweep();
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

  // 新 key 写入前保证容量：先清过期窗口，再淘汰一个未达阈值的新窗口。
  // 若所有现存 key 都在限流中，返回拒绝结果，绝不入表，也不淘汰现有限流状态。
  function makeRoom(now) {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
    if (buckets.size < maxKeys) return null;
    const candidates = Array.from(buckets.entries())
      .filter(([, v]) => v.count < v.limit)
      .sort((a, b) => b[1].resetAt - a[1].resetAt);
    if (candidates.length) {
      buckets.delete(candidates[0][0]);
      return null;
    }
    let earliest = Infinity;
    for (const v of buckets.values()) earliest = Math.min(earliest, v.resetAt - now);
    return { allowed: false, retryAfterMs: Math.max(1, earliest) };
  }

  return {
    async hit(key, max, windowMs) {
      const now = clock();
      let b = buckets.get(key);
      if (!b && buckets.size >= maxKeys) {
        const denied = makeRoom(now);
        if (denied) return denied;
      }
      if (!b || b.resetAt <= now) b = { count: 0, resetAt: now + windowMs, limit: max };
      if (b.count >= max) {
        buckets.set(key, b);
        return { allowed: false, retryAfterMs: Math.max(1, b.resetAt - now) };
      }
      b.count += 1;
      buckets.set(key, b);
      return { allowed: true, retryAfterMs: 0 };
    },
    // 观测用：当前留存 key 数
    size() {
      return buckets.size;
    },
  };
}

module.exports = { createFailureLimiter, createFixedWindowLimiter };
