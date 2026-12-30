#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
    MuxedAddress, String, Vec,
};

const BPS_DENOMINATOR: u32 = 10_000;
const MAX_SPLITS: u32 = 10;
const MAX_ROLE_LEN: u32 = 32;
const MAX_MEMO_LEN: u32 = 64;

const DAY_IN_LEDGERS: u32 = 17_280;
const INSTANCE_LIFETIME_THRESHOLD: u32 = DAY_IN_LEDGERS;
const INSTANCE_BUMP_AMOUNT: u32 = 7 * DAY_IN_LEDGERS;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 7 * DAY_IN_LEDGERS;
const PERSISTENT_BUMP_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum SplitweirError {
    InvalidAmount = 1,
    InvalidSplits = 2,
    InvoiceExists = 3,
    InvoiceNotFound = 4,
    InvoiceNotOpen = 5,
    TokenMismatch = 6,
    AmountMismatch = 7,
    WrongDestination = 8,
    MissingMuxedId = 9,
    InsufficientBalance = 10,
    ArithmeticOverflow = 11,
    InvoiceExpired = 12,
    InvalidMetadata = 13,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SplitRule {
    pub recipient: Address,
    pub bps: u32,
    pub role: String,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum InvoiceStatus {
    Open = 0,
    Paid = 1,
    Cancelled = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Invoice {
    pub id: u64,
    pub token: Address,
    pub amount: i128,
    pub splits: Vec<SplitRule>,
    pub memo_label: String,
    pub status: InvoiceStatus,
    pub total_paid: i128,
    pub payment_count: u32,
    pub created_at: u64,
    pub expires_at: u64,
}

// Storage keys must never contain MuxedAddress (CAP-84 host rejection).
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Owner,
    Invoice(u64),
    InvoiceIds,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceCreated {
    #[topic]
    pub invoice_id: u64,
    #[topic]
    pub token: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoicePaid {
    #[topic]
    pub invoice_id: u64,
    #[topic]
    pub token: Address,
    pub actor: Address,
    pub amount: i128,
    pub flow: u32,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceCancelled {
    #[topic]
    pub invoice_id: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UnassignedSwept {
    #[topic]
    pub token: Address,
    #[topic]
    pub recipient: Address,
    pub amount: i128,
}

#[contract]
pub struct MerchantSplitter;

#[contractimpl]
impl MerchantSplitter {
    pub fn __constructor(env: Env, owner: Address) {
        env.storage().instance().set(&DataKey::Owner, &owner);
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
    }

    pub fn owner(env: Env) -> Address {
        let owner = read_owner(&env);
        bump_instance(&env);
        owner
    }

    pub fn create_invoice(
        env: Env,
        invoice_id: u64,
        token: Address,
        amount: i128,
        splits: Vec<SplitRule>,
        memo_label: String,
        expires_at: u64,
    ) -> Result<Invoice, SplitweirError> {
        let owner = read_owner(&env);
        owner.require_auth();
        bump_instance(&env);

        if amount < 0 {
            return Err(SplitweirError::InvalidAmount);
        }
        if memo_label.len() > MAX_MEMO_LEN {
            return Err(SplitweirError::InvalidMetadata);
        }

        let now = env.ledger().timestamp();
        if expires_at > 0 && expires_at <= now {
            return Err(SplitweirError::InvoiceExpired);
        }

        validate_splits(&env, &splits)?;

        let key = DataKey::Invoice(invoice_id);
        if env.storage().persistent().has(&key) {
            return Err(SplitweirError::InvoiceExists);
        }

        let invoice = Invoice {
            id: invoice_id,
            token: token.clone(),
            amount,
            splits,
            memo_label,
            status: InvoiceStatus::Open,
            total_paid: 0,
            payment_count: 0,
            created_at: now,
            expires_at,
        };

        env.storage().persistent().set(&key, &invoice);
        bump_persistent(&env, &key);

        let ids_key = DataKey::InvoiceIds;
        let mut ids: Vec<u64> = env
            .storage()
            .persistent()
            .get(&ids_key)
            .unwrap_or_else(|| Vec::new(&env));
        ids.push_back(invoice_id);
        env.storage().persistent().set(&ids_key, &ids);
        bump_persistent(&env, &ids_key);

        InvoiceCreated {
            invoice_id,
            token,
            amount,
        }
        .publish(&env);

        Ok(invoice)
    }

    pub fn get_invoice(env: Env, invoice_id: u64) -> Result<Invoice, SplitweirError> {
        bump_instance(&env);
        let key = DataKey::Invoice(invoice_id);
        let invoice: Invoice = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(SplitweirError::InvoiceNotFound)?;
        bump_persistent(&env, &key);
        Ok(invoice)
    }

    pub fn list_invoice_ids(env: Env) -> Vec<u64> {
        bump_instance(&env);
        let ids_key = DataKey::InvoiceIds;
        let ids: Vec<u64> = env
            .storage()
            .persistent()
            .get(&ids_key)
            .unwrap_or_else(|| Vec::new(&env));
        if !ids.is_empty() {
            bump_persistent(&env, &ids_key);
        }
        ids
    }

    pub fn cancel_invoice(env: Env, invoice_id: u64) -> Result<(), SplitweirError> {
        let owner = read_owner(&env);
        owner.require_auth();
        bump_instance(&env);

        let key = DataKey::Invoice(invoice_id);
        let mut invoice: Invoice = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(SplitweirError::InvoiceNotFound)?;

        if invoice.status != InvoiceStatus::Open {
            return Err(SplitweirError::InvoiceNotOpen);
        }

        invoice.status = InvoiceStatus::Cancelled;
        env.storage().persistent().set(&key, &invoice);
        bump_persistent(&env, &key);

        InvoiceCancelled { invoice_id }.publish(&env);
        Ok(())
    }

    pub fn pay_invoice(
        env: Env,
        payer: Address,
        muxed_dest: MuxedAddress,
        token: Address,
        amount: i128,
    ) -> Result<(), SplitweirError> {
        payer.require_auth();
        bump_instance(&env);

        let self_addr = env.current_contract_address();
        if muxed_dest.address() != self_addr {
            return Err(SplitweirError::WrongDestination);
        }
        let invoice_id = muxed_dest.id().ok_or(SplitweirError::MissingMuxedId)?;

        let key = DataKey::Invoice(invoice_id);
        let mut invoice: Invoice = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(SplitweirError::InvoiceNotFound)?;

        let now = env.ledger().timestamp();
        ensure_open_and_unexpired(&invoice, now)?;
        if invoice.token != token {
            return Err(SplitweirError::TokenMismatch);
        }
        validate_payment_amount(&invoice, amount)?;

        let splits = invoice.splits.clone();
        // CEI: persist payment state before external token calls.
        record_payment(&env, &key, &mut invoice, amount)?;

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&payer, &muxed_dest, &amount);

        disburse_splits(&token_client, &self_addr, &splits, amount)?;

        InvoicePaid {
            invoice_id,
            token,
            actor: payer,
            amount,
            flow: 1,
            timestamp: now,
        }
        .publish(&env);

        Ok(())
    }

    // CAP-84 deposits run no contract code, so the `to_muxed_id` of a raw transfer exists only in the
    // token event. The contract cannot verify which invoice a deposit was for; the owner must attest it.
    pub fn settle_deposit(
        env: Env,
        invoice_id: u64,
        amount: i128,
    ) -> Result<(), SplitweirError> {
        let owner = read_owner(&env);
        owner.require_auth();
        bump_instance(&env);

        let key = DataKey::Invoice(invoice_id);
        let mut invoice: Invoice = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(SplitweirError::InvoiceNotFound)?;

        let now = env.ledger().timestamp();
        ensure_open_and_unexpired(&invoice, now)?;
        validate_payment_amount(&invoice, amount)?;

        let self_addr = env.current_contract_address();
        let token = invoice.token.clone();
        let splits = invoice.splits.clone();
        let token_client = token::Client::new(&env, &token);
        if token_client.balance(&self_addr) < amount {
            return Err(SplitweirError::InsufficientBalance);
        }

        // CEI: persist payment state before external token calls.
        record_payment(&env, &key, &mut invoice, amount)?;

        disburse_splits(&token_client, &self_addr, &splits, amount)?;

        InvoicePaid {
            invoice_id,
            token,
            actor: owner,
            amount,
            flow: 2,
            timestamp: now,
        }
        .publish(&env);

        Ok(())
    }

    pub fn sweep_unassigned(
        env: Env,
        token: Address,
        recipient: Address,
        amount: i128,
    ) -> Result<(), SplitweirError> {
        let owner = read_owner(&env);
        owner.require_auth();
        bump_instance(&env);

        if amount <= 0 {
            return Err(SplitweirError::InvalidAmount);
        }

        let self_addr = env.current_contract_address();
        if recipient == self_addr {
            return Err(SplitweirError::WrongDestination);
        }

        let token_client = token::Client::new(&env, &token);
        if token_client.balance(&self_addr) < amount {
            return Err(SplitweirError::InsufficientBalance);
        }

        let dest = MuxedAddress::from(&recipient);
        token_client.transfer(&self_addr, &dest, &amount);

        UnassignedSwept {
            token,
            recipient,
            amount,
        }
        .publish(&env);

        Ok(())
    }
}

fn read_owner(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&DataKey::Owner)
        .expect("owner not initialized")
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

fn bump_persistent(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, PERSISTENT_LIFETIME_THRESHOLD, PERSISTENT_BUMP_AMOUNT);
}

fn ensure_open_and_unexpired(invoice: &Invoice, now: u64) -> Result<(), SplitweirError> {
    if invoice.status != InvoiceStatus::Open {
        return Err(SplitweirError::InvoiceNotOpen);
    }
    if invoice.expires_at > 0 && now > invoice.expires_at {
        return Err(SplitweirError::InvoiceExpired);
    }
    Ok(())
}

fn validate_splits(env: &Env, splits: &Vec<SplitRule>) -> Result<(), SplitweirError> {
    let len = splits.len();
    if len == 0 || len > MAX_SPLITS {
        return Err(SplitweirError::InvalidSplits);
    }

    let self_addr = env.current_contract_address();
    let mut sum: u32 = 0;

    for i in 0..len {
        let split = splits.get(i).ok_or(SplitweirError::InvalidSplits)?;
        if split.bps == 0 || split.recipient == self_addr {
            return Err(SplitweirError::InvalidSplits);
        }
        if split.role.len() > MAX_ROLE_LEN {
            return Err(SplitweirError::InvalidMetadata);
        }
        sum = sum
            .checked_add(split.bps)
            .ok_or(SplitweirError::ArithmeticOverflow)?;
    }

    if sum != BPS_DENOMINATOR {
        return Err(SplitweirError::InvalidSplits);
    }

    Ok(())
}

fn validate_payment_amount(invoice: &Invoice, amount: i128) -> Result<(), SplitweirError> {
    if invoice.amount > 0 {
        if amount != invoice.amount {
            return Err(SplitweirError::AmountMismatch);
        }
    } else if amount <= 0 {
        return Err(SplitweirError::InvalidAmount);
    }
    Ok(())
}

// Integer-division dust is assigned deterministically to splits[0].
fn disburse_splits(
    token_client: &token::Client,
    self_addr: &Address,
    splits: &Vec<SplitRule>,
    amount: i128,
) -> Result<(), SplitweirError> {
    let len = splits.len();
    let mut non_primary_sum: i128 = 0;

    for i in 1..len {
        let split = splits.get(i).ok_or(SplitweirError::InvalidSplits)?;
        let share = amount
            .checked_mul(i128::from(split.bps))
            .ok_or(SplitweirError::ArithmeticOverflow)?
            .checked_div(i128::from(BPS_DENOMINATOR))
            .ok_or(SplitweirError::ArithmeticOverflow)?;
        non_primary_sum = non_primary_sum
            .checked_add(share)
            .ok_or(SplitweirError::ArithmeticOverflow)?;
        if share > 0 {
            let dest = MuxedAddress::from(&split.recipient);
            token_client.transfer(self_addr, &dest, &share);
        }
    }

    let primary = splits.get(0).ok_or(SplitweirError::InvalidSplits)?;
    let primary_share = amount
        .checked_sub(non_primary_sum)
        .ok_or(SplitweirError::ArithmeticOverflow)?;
    if primary_share > 0 {
        let dest = MuxedAddress::from(&primary.recipient);
        token_client.transfer(self_addr, &dest, &primary_share);
    }

    Ok(())
}

fn record_payment(
    env: &Env,
    key: &DataKey,
    invoice: &mut Invoice,
    amount: i128,
) -> Result<(), SplitweirError> {
    invoice.total_paid = invoice
        .total_paid
        .checked_add(amount)
        .ok_or(SplitweirError::ArithmeticOverflow)?;
    invoice.payment_count = invoice
        .payment_count
        .checked_add(1)
        .ok_or(SplitweirError::ArithmeticOverflow)?;
    if invoice.amount > 0 {
        invoice.status = InvoiceStatus::Paid;
    }
    env.storage().persistent().set(key, invoice);
    bump_persistent(env, key);
    Ok(())
}

#[cfg(test)]
mod test;
