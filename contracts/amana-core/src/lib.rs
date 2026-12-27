//! AmanaCore — single Soroban contract for yield-bearing freelance
//! invoicing, escrow, and auto-savings on Stellar.
//!
//! Phase 2 (Minimal Viable Contract): full happy-path lifecycle
//! create → fund → release with mock yield accounting.

#![no_std]

mod events;
mod storage;
mod types;
mod yield_adapter;

pub use events::*;
pub use storage::*;
pub use types::*;
pub use yield_adapter::*;

use soroban_sdk::{
    contract, contracterror, contractimpl, symbol_short, token, Address, Bytes, BytesN, Env, String,
};


// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotInitialized = 1,
    AlreadyInitialized = 2,
    Unauthorized = 3,
    InvoiceNotFound = 4,
    InvalidStatus = 5,
    InvalidAmount = 6,
    InvalidSaveBps = 7,
    ClaimSecretUsed = 8,
    ClaimSecretMismatch = 9,
    InsufficientBalance = 10,
    Paused = 11,
    MuxedCollision = 12,
    AmountMismatch = 13,
    AlreadyReleased = 14,
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Hash a 32-byte claim secret with SHA-256.
fn hash_secret(env: &Env, secret: &BytesN<32>) -> BytesN<32> {
    let bytes = Bytes::from_slice(env, &secret.to_array());
    env.crypto().sha256(&bytes).into()
}

/// Generate a high-entropy 32-byte claim secret.
fn generate_secret(env: &Env) -> BytesN<32> {
    let mut buf = [0u8; 32];
    env.prng().fill(&mut buf);
    BytesN::from_array(env, &buf)
}

/// Compute liquid vs savings split from principal and save_bps.
/// Returns (liquid_amount, savings_amount). Rounding: savings gets the remainder
/// so liquid is floor(principal * (10000 - save_bps) / 10000).
fn split_amount(principal: i128, save_bps: u32) -> (i128, i128) {
    if save_bps == 0 {
        return (principal, 0);
    }
    if save_bps >= 10_000 {
        return (0, principal);
    }
    let savings = (principal * (save_bps as i128)) / 10_000;
    let liquid = principal - savings;
    (liquid, savings)
}

/// Interest owed on `principal` since `since`, limited to what the reserve holds.
fn payable_interest(env: &Env, principal: i128, since: u64, reserve: i128) -> i128 {
    let elapsed = env.ledger().timestamp().saturating_sub(since);
    accrued_interest(principal, elapsed).min(reserve).max(0)
}

/// Move a savings balance's accrued interest from the reserve into its principal.
fn settle_savings(env: &Env, bal: &mut SavingsBalance, totals: &mut Totals) {
    let interest = payable_interest(env, bal.principal, bal.last_updated, totals.reserve);
    bal.principal += interest;
    bal.shares = bal.principal;
    bal.last_updated = env.ledger().timestamp();
    totals.reserve -= interest;
    totals.savings += interest;
}

/// Internal release logic shared by secret path and client-claim path.
fn execute_release(env: &Env, mut invoice: Invoice) -> Result<(), Error> {
    if invoice.status != InvoiceStatus::Funded {
        return Err(Error::InvalidStatus);
    }

    let now = env.ledger().timestamp();
    let mut totals = storage::get_totals(env);

    // Each invoice earns on its own amount, from its own funding time.
    let funded_at = invoice.funded_at.unwrap_or(now);
    let interest = payable_interest(env, invoice.amount, funded_at, totals.reserve);
    totals.reserve -= interest;
    totals.escrow -= invoice.amount;
    let total = invoice.amount + interest;

    let (liquid, savings) = split_amount(total, invoice.save_bps);

    if savings > 0 {
        let mut bal = storage::get_savings(env, &invoice.freelancer).unwrap_or(SavingsBalance {
            freelancer: invoice.freelancer.clone(),
            principal: 0,
            shares: 0,
            last_updated: now,
        });
        settle_savings(env, &mut bal, &mut totals);
        bal.principal += savings;
        bal.shares = bal.principal;
        totals.savings += savings;
        storage::set_savings(env, &bal);
        bump_persistent(env, &DataKey::Savings(invoice.freelancer.clone()));
    }
    storage::set_totals(env, &totals);

    // ★ REAL SAC TRANSFER — liquid portion to freelancer
    if liquid > 0 {
        let token = usdc_client(env);
        token.transfer(
            &env.current_contract_address(),
            &invoice.freelancer,
            &liquid,
        );
    }

    // Clear invoice yield position
    storage::remove_invoice_yield(env, invoice.id);

    invoice.status = InvoiceStatus::Released;
    invoice.released_at = Some(now);
    storage::set_invoice(env, &invoice);

    events::publish_invoice_released(
        env,
        invoice.id,
        &invoice.freelancer,
        liquid,
        savings,
        now,
    );
    events::publish_yield_action(
        env,
        invoice.id,
        symbol_short!("redeem"),
        total,
        invoice.amount,
    );

    Ok(())
}

/// Returns a TokenClient for the configured USDC SAC.
fn usdc_client(env: &Env) -> token::Client {
    let config = storage::get_config(env);
    token::Client::new(env, &config.usdc)
}

fn bump_persistent(env: &Env, key: &DataKey) {
    env.storage().persistent().extend_ttl(key, 1000, 518400); // ~30 days
}

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

#[contract]
pub struct AmanaCore;

#[contractimpl]
impl AmanaCore {
    // -----------------------------------------------------------------------
    // Initialization
    // -----------------------------------------------------------------------

    /// One-time setup. Sets USDC SAC address, admin, and initial yield adapter.
    pub fn initialize(
        env: Env,
        admin: Address,
        usdc: Address,
        yield_adapter: Address,
    ) -> Result<(), Error> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(Error::AlreadyInitialized);
        }
        admin.require_auth();

        let config = Config {
            usdc,
            yield_adapter,
            next_invoice_id: 1,
            admin,
            paused: false,
        };
        set_config(&env, &config);
        Ok(())
    }

    // -----------------------------------------------------------------------
    // Invoice lifecycle
    // -----------------------------------------------------------------------

        /// Create a new invoice.
    ///
    /// Auth: freelancer (Passkey Smart Account).
    /// `claim_secret` is provided by the client (32 random bytes).
    /// Only its SHA-256 hash is stored on-chain; the secret is echoed in the result
    /// so tooling that does get a return value still works.
    pub fn create_invoice(
        env: Env,
        freelancer: Address,
        amount: i128,
        save_bps: u32,
        description: String,
        client: Option<Address>,
        claim_secret: BytesN<32>,
    ) -> Result<CreateInvoiceResult, Error> {
        freelancer.require_auth();
        let mut config = get_config(&env);
        if config.paused {
            return Err(Error::Paused);
        }
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if save_bps > 10_000 {
            return Err(Error::InvalidSaveBps);
        }

        let invoice_id = config.next_invoice_id;
        let muxed_id = invoice_id; // 1:1 mapping keeps routing simple in v1

        if storage::get_invoice_id_by_muxed(&env, muxed_id).is_some() {
            return Err(Error::MuxedCollision);
        }

        // Client-supplied secret — deterministic footprint (no PRNG storage keys)
        let claim_hash = hash_secret(&env, &claim_secret);

        let client_addr = client.unwrap_or_else(|| freelancer.clone());

        let now = env.ledger().timestamp();
        let invoice = Invoice {
            id: invoice_id,
            freelancer: freelancer.clone(),
            client: client_addr,
            amount,
            save_bps,
            status: InvoiceStatus::Created,
            claim_hash: claim_hash.clone(),
            muxed_id,
            created_at: now,
            funded_at: None,
            released_at: None,
            description,
        };

        storage::set_invoice(&env, &invoice);
        // Do NOT write ClaimHash secondary index (footprint / PRNG issues)
        storage::set_muxed_mapping(&env, muxed_id, invoice_id);
        bump_persistent(&env, &DataKey::Invoice(invoice_id));
        bump_persistent(&env, &DataKey::MuxedToInvoice(muxed_id));

        config.next_invoice_id = invoice_id + 1;
        set_config(&env, &config);

        events::publish_invoice_created(
            &env,
            invoice_id,
            &freelancer,
            amount,
            save_bps,
            muxed_id,
            &claim_hash,
        );

        Ok(CreateInvoiceResult {
            invoice_id,
            claim_secret,
            muxed_id,
        })
    }

    /// Called after USDC has been received for a specific muxed deposit.
    /// Transitions invoice Created → Funded and supplies principal to yield.
    ///
    /// Auth: anyone (relayer / frontend). Must supply exact invoice amount
    /// (no partial funding in v1). In production the caller must also ensure
    /// real USDC arrived; Phase 2 accounts for the amount and routes to mock yield.
    pub fn on_deposit(env: Env, muxed_id: u64, amount: i128) -> Result<(), Error> {
        let config = get_config(&env);
        if config.paused {
            return Err(Error::Paused);
        }
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }

        let invoice_id = storage::get_invoice_id_by_muxed(&env, muxed_id)
            .ok_or(Error::InvoiceNotFound)?;
        let mut invoice = storage::get_invoice(&env, invoice_id).ok_or(Error::InvoiceNotFound)?;

        if invoice.status != InvoiceStatus::Created {
            return Err(Error::InvalidStatus);
        }
        if amount != invoice.amount {
            return Err(Error::AmountMismatch);
        }

        // ★ REAL SAC CHECK — contract must already hold the USDC
        // (CCTP / CctpForwarder / external transfer lands funds first)
        let token = usdc_client(&env);
        let contract = env.current_contract_address();
        // Money already owed or reserved for yield can't back a new deposit.
        let mut totals = storage::get_totals(&env);
        let bal = token.balance(&contract);
        let unallocated = bal - totals.escrow - totals.savings - totals.reserve;
        if unallocated < amount {
            return Err(Error::InsufficientBalance);
        }

        let now = env.ledger().timestamp();
        invoice.status = InvoiceStatus::Funded;
        invoice.funded_at = Some(now);
        storage::set_invoice(&env, &invoice);

        totals.escrow += amount;
        storage::set_totals(&env, &totals);
        let shares = amount;

        let pos = YieldPosition {
            adapter_id: 0, // mock
            principal: amount,
            shares,
            accrued_estimate: 0,
        };
        storage::set_invoice_yield(&env, invoice_id, &pos);

        events::publish_invoice_funded(&env, invoice_id, amount, muxed_id, now);
        events::publish_yield_action(&env, invoice_id, symbol_short!("supply"), amount, shares);

        Ok(())
    }

    /// Release a Funded invoice using the one-time claim secret.
    /// Auth: holder of the secret (typically the client). No require_auth —
    /// possession of the secret is the authorization.
    pub fn release_with_secret(
        env: Env,
        invoice_id: u64,
        claim_secret: BytesN<32>,
    ) -> Result<(), Error> {
        let config = get_config(&env);
        if config.paused {
            return Err(Error::Paused);
        }

        if storage::is_secret_used(&env, &claim_secret) {
            return Err(Error::ClaimSecretUsed);
        }

        let invoice = storage::get_invoice(&env, invoice_id).ok_or(Error::InvoiceNotFound)?;

        let expected_hash = hash_secret(&env, &claim_secret);
        if expected_hash != invoice.claim_hash {
            return Err(Error::ClaimSecretMismatch);
        }

        // Mark secret used before state change (fail-closed on reentrancy)
        storage::mark_secret_used(&env, &claim_secret);

        execute_release(&env, invoice)
    }

    /// Client Passkey path: authenticate as client, claim releaser role,
    /// and immediately release the Funded invoice.
    ///
    /// If the invoice was created without a specific client, the caller
    /// becomes the client. If a client was set at creation, only that
    /// address may claim.
    pub fn claim_releaser(
        env: Env,
        invoice_id: u64,
        client: Address,
    ) -> Result<(), Error> {
        client.require_auth();
        let config = get_config(&env);
        if config.paused {
            return Err(Error::Paused);
        }

        let mut invoice = storage::get_invoice(&env, invoice_id).ok_or(Error::InvoiceNotFound)?;

        if invoice.status != InvoiceStatus::Funded {
            return Err(Error::InvalidStatus);
        }

        // Authorization: client must match the stored client, OR the stored
        // client is still the freelancer (meaning no external client was set).
        let client_is_freelancer = invoice.client == invoice.freelancer;
        if !client_is_freelancer && invoice.client != client {
            return Err(Error::Unauthorized);
        }

        // Record claim and update client field if it was the placeholder
        if client_is_freelancer {
            invoice.client = client.clone();
            storage::set_invoice(&env, &invoice);
        }
        storage::set_releaser_claimed(&env, invoice_id, &client);

        execute_release(&env, invoice)
    }

    /// Cancel an invoice that is still in Created state.
    /// Auth: freelancer only.
    pub fn cancel_invoice(env: Env, invoice_id: u64) -> Result<(), Error> {
        let mut invoice = storage::get_invoice(&env, invoice_id).ok_or(Error::InvoiceNotFound)?;
        invoice.freelancer.require_auth();

        if invoice.status != InvoiceStatus::Created {
            return Err(Error::InvalidStatus);
        }

        invoice.status = InvoiceStatus::Cancelled;
        storage::set_invoice(&env, &invoice);

        events::publish_invoice_cancelled(&env, invoice_id, &invoice.freelancer);
        Ok(())
    }

    // -----------------------------------------------------------------------
    // Savings
    // -----------------------------------------------------------------------

    /// Withdraw part or all of a freelancer's savings balance.
    /// Auth: freelancer. Accrued interest is added to the balance first.
    pub fn withdraw_savings(
        env: Env,
        freelancer: Address,
        amount: i128,
    ) -> Result<(), Error> {
        freelancer.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }

        let mut bal = storage::get_savings(&env, &freelancer).ok_or(Error::InsufficientBalance)?;
        let mut totals = storage::get_totals(&env);
        settle_savings(&env, &mut bal, &mut totals);
        if amount > bal.principal {
            return Err(Error::InsufficientBalance);
        }

        bal.principal -= amount;
        bal.shares = bal.principal;
        totals.savings -= amount;
        storage::set_totals(&env, &totals);

        if bal.principal == 0 {
            env.storage()
                .persistent()
                .remove(&DataKey::Savings(freelancer.clone()));
        } else {
            storage::set_savings(&env, &bal);
            bump_persistent(&env, &DataKey::Savings(freelancer.clone()));
        }

        usdc_client(&env).transfer(&env.current_contract_address(), &freelancer, &amount);
        events::publish_savings_withdrawn(&env, &freelancer, amount, bal.principal);
        Ok(())
    }

    // -----------------------------------------------------------------------
    // Yield reserve
    // -----------------------------------------------------------------------

    /// Seed or top up the USDC that pays demo yield. A plain transfer to the
    /// contract is NOT counted as reserve: use this function.
    pub fn fund_yield_reserve(env: Env, from: Address, amount: i128) -> Result<(), Error> {
        from.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        usdc_client(&env).transfer(&from, &env.current_contract_address(), &amount);
        let mut totals = storage::get_totals(&env);
        totals.reserve += amount;
        storage::set_totals(&env, &totals);
        Ok(())
    }

    // -----------------------------------------------------------------------
    // Views
    // -----------------------------------------------------------------------

    pub fn get_invoice(env: Env, invoice_id: u64) -> Result<Invoice, Error> {
        storage::get_invoice(&env, invoice_id).ok_or(Error::InvoiceNotFound)
    }

    pub fn get_savings(env: Env, freelancer: Address) -> Option<SavingsBalance> {
        storage::get_savings(&env, &freelancer)
    }

    pub fn get_config(env: Env) -> Config {
        storage::get_config(&env)
    }

    pub fn get_invoice_yield(env: Env, invoice_id: u64) -> Option<YieldPosition> {
        storage::get_invoice_yield(&env, invoice_id)
    }

    /// Resolve muxed_id → invoice_id (useful for deposit routers).
    pub fn get_invoice_id_by_muxed(env: Env, muxed_id: u64) -> Option<u64> {
        storage::get_invoice_id_by_muxed(&env, muxed_id)
    }

    /// Escrow, savings and yield reserve currently held.
    pub fn get_totals(env: Env) -> Totals {
        storage::get_totals(&env)
    }

    /// A freelancer's savings including interest the reserve can currently pay.
    pub fn get_yield_balance(env: Env, owner: Address) -> i128 {
        match storage::get_savings(&env, &owner) {
            Some(bal) => {
                let reserve = storage::get_totals(&env).reserve;
                bal.principal + payable_interest(&env, bal.principal, bal.last_updated, reserve)
            }
            None => 0,
        }
    }

    // -----------------------------------------------------------------------
    // Admin
    // -----------------------------------------------------------------------

    pub fn set_paused(env: Env, paused: bool) -> Result<(), Error> {
        let config = storage::get_config(&env);
        config.admin.require_auth();
        let mut c = config;
        c.paused = paused;
        storage::set_config(&env, &c);
        Ok(())
    }

    pub fn set_yield_adapter(env: Env, adapter: Address) -> Result<(), Error> {
        let config = storage::get_config(&env);
        config.admin.require_auth();
        let mut c = config;
        c.yield_adapter = adapter;
        storage::set_config(&env, &c);
        Ok(())
    }

    /// Upgrade contract WASM. Admin only.
    /// Deploy the new WASM first, then pass its hash here.
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) -> Result<(), Error> {
        let config = storage::get_config(&env);
        config.admin.require_auth();
        env.deployer().update_current_contract_wasm(new_wasm_hash);
        Ok(())
    }
}

// ---------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod test;
