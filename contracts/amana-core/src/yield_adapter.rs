//! Demo yield maths. Testnet only, not production yield.
//!
//! The contract itself is the vault: escrow, savings and a separately funded
//! yield reserve share one USDC balance, tracked by `storage::Totals`.
//! Interest is paid only out of the reserve. Production yield is Phase D.

/// ~5% APY in basis points (500 = 5.00%).
pub const DEMO_APY_BPS: u32 = 500;

/// Seconds per year (non-leap) for integer accrual.
const SECONDS_PER_YEAR: i128 = 31_536_000;

/// Simple interest on `principal` over `elapsed_secs` at DEMO_APY_BPS. Floors.
pub fn accrued_interest(principal: i128, elapsed_secs: u64) -> i128 {
    if principal <= 0 || elapsed_secs == 0 {
        return 0;
    }
    principal
        .saturating_mul(DEMO_APY_BPS as i128)
        .saturating_mul(elapsed_secs as i128)
        / (10_000 * SECONDS_PER_YEAR)
}
