//! YieldAdapter abstraction.
//!
//! Phase C demo: in-contract MockYieldAdapter with fixed APY accrual.
//! Production: external DeFindex / Blend via `Config.yield_adapter` (Phase D).

use soroban_sdk::{contracttype, Address, Env};

/// ~5% APY in basis points (500 = 5.00%). Keep low for demos.
pub const DEMO_APY_BPS: u32 = 500;

/// Seconds per year (non-leap) for integer accrual.
const SECONDS_PER_YEAR: i128 = 31_536_000;

pub trait YieldAdapter {
    fn supply(env: &Env, from: &Address, amount: i128) -> i128;
    fn redeem(env: &Env, to: &Address, shares: i128) -> i128;
    fn balance(env: &Env, owner: &Address) -> i128;
}

#[contracttype]
#[derive(Clone)]
pub enum MockYieldKey {
    /// Share balance (1 share ≈ 1 principal unit at deposit; value grows via time).
    Balance(Address),
    /// Principal deposited (USDC 7-dec) — basis for accrual.
    Principal(Address),
    /// Ledger timestamp when principal was last increased (or position opened).
    DepositedAt(Address),
}

pub struct MockYieldAdapter;

/// Accrued interest on `principal` over `elapsed` seconds at DEMO_APY_BPS.
/// Integer math; floors. Returns 0 if elapsed == 0 or principal <= 0.
pub fn accrued_interest(principal: i128, elapsed_secs: u64) -> i128 {
    if principal <= 0 || elapsed_secs == 0 {
        return 0;
    }
    let elapsed = elapsed_secs as i128;
    // principal * bps * elapsed / (10000 * year)
    let num = principal
        .saturating_mul(DEMO_APY_BPS as i128)
        .saturating_mul(elapsed);
    let den = 10_000i128.saturating_mul(SECONDS_PER_YEAR);
    if den == 0 {
        return 0;
    }
    num / den
}

fn read_i128(env: &Env, key: &MockYieldKey) -> i128 {
    env.storage().persistent().get(key).unwrap_or(0)
}

fn write_i128(env: &Env, key: &MockYieldKey, v: i128) {
    if v == 0 {
        env.storage().persistent().remove(key);
    } else {
        env.storage().persistent().set(key, &v);
    }
}

fn read_u64(env: &Env, key: &MockYieldKey) -> u64 {
    env.storage().persistent().get(key).unwrap_or(0)
}

impl YieldAdapter for MockYieldAdapter {
    fn supply(env: &Env, from: &Address, amount: i128) -> i128 {
        if amount <= 0 {
            return 0;
        }
        let bal_key = MockYieldKey::Balance(from.clone());
        let prin_key = MockYieldKey::Principal(from.clone());
        let ts_key = MockYieldKey::DepositedAt(from.clone());

        // Compound accounting: settle prior accrued into principal before adding.
        let old_prin = read_i128(env, &prin_key);
        let old_ts = read_u64(env, &ts_key);
        let now = env.ledger().timestamp();
        // FIX: removed `old_ts > 0` guard so accrual works even when
        // the prior deposit happened at ledger timestamp 0 (Soroban default).
        let prior_accrued = if now > old_ts {
            accrued_interest(old_prin, (now - old_ts) as u64)
        } else {
            0
        };
        let settled = old_prin.saturating_add(prior_accrued);
        let new_prin = settled.saturating_add(amount);
        let new_shares = read_i128(env, &bal_key).saturating_add(amount);

        write_i128(env, &prin_key, new_prin);
        write_i128(env, &bal_key, new_shares);
        env.storage().persistent().set(&ts_key, &now);

        amount // shares minted 1:1 with newly supplied principal
    }

    fn redeem(env: &Env, to: &Address, shares: i128) -> i128 {
        if shares <= 0 {
            return 0;
        }
        let bal_key = MockYieldKey::Balance(to.clone());
        let prin_key = MockYieldKey::Principal(to.clone());
        let ts_key = MockYieldKey::DepositedAt(to.clone());

        let current_shares = read_i128(env, &bal_key);
        if current_shares <= 0 {
            return 0;
        }
        let redeem_shares = if shares > current_shares {
            current_shares
        } else {
            shares
        };

        let principal = read_i128(env, &prin_key);
        let ts = read_u64(env, &ts_key);
        let now = env.ledger().timestamp();
        // FIX: removed `ts > 0` guard
        let elapsed = if now > ts { now - ts } else { 0 };
        let total_value = principal.saturating_add(accrued_interest(principal, elapsed as u64));

        // Pro-rata underlying for shares redeemed
        let payout = if current_shares == 0 {
            0
        } else {
            total_value.saturating_mul(redeem_shares) / current_shares
        };

        let new_shares = current_shares - redeem_shares;
        let new_prin = if current_shares == 0 {
            0
        } else {
            principal.saturating_mul(new_shares) / current_shares
        };

        write_i128(env, &bal_key, new_shares);
        write_i128(env, &prin_key, new_prin);
        if new_shares == 0 {
            env.storage().persistent().remove(&ts_key);
        } else {
            env.storage().persistent().set(&ts_key, &now);
        }

        payout
    }

    fn balance(env: &Env, owner: &Address) -> i128 {
        let prin_key = MockYieldKey::Principal(owner.clone());
        let ts_key = MockYieldKey::DepositedAt(owner.clone());
        let principal = read_i128(env, &prin_key);
        if principal <= 0 {
            // Fallback: legacy share-only positions
            return read_i128(env, &MockYieldKey::Balance(owner.clone()));
        }
        let ts = read_u64(env, &ts_key);
        let now = env.ledger().timestamp();
        // FIX: removed `ts > 0` guard so accrual works even when
        // the deposit happened at ledger timestamp 0 (Soroban default).
        let elapsed = if now > ts { now - ts } else { 0 };
        principal.saturating_add(accrued_interest(principal, elapsed as u64))
    }
}

/// Public helper for views / UI: accrued only (not principal).
pub fn mock_accrued(env: &Env, owner: &Address) -> i128 {
    let principal = read_i128(env, &MockYieldKey::Principal(owner.clone()));
    let ts = read_u64(env, &MockYieldKey::DepositedAt(owner.clone()));
    let now = env.ledger().timestamp();
    // FIX: removed `ts == 0` guard
    if principal <= 0 || now <= ts {
        return 0;
    }
    accrued_interest(principal, (now - ts) as u64)
}