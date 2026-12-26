#![no_std]

use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, xdr::ToXdr, Address, BytesN,
    ContractExecutable, Env, Vec,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const INSTANCE_LIFETIME_THRESHOLD: u32 = DAY_IN_LEDGERS;
const INSTANCE_BUMP_AMOUNT: u32 = 7 * DAY_IN_LEDGERS;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 7 * DAY_IN_LEDGERS;
const PERSISTENT_BUMP_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    SplitterWasmHash,
    TotalDeployed,
    MerchantContracts(Address),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MerchantDeployed {
    #[topic]
    pub owner: Address,
    #[topic]
    pub contract: Address,
}

#[contract]
pub struct SplitweirFactory;

#[contractimpl]
impl SplitweirFactory {
    pub fn __constructor(env: Env, splitter_wasm_hash: BytesN<32>) {
        env.storage()
            .instance()
            .set(&DataKey::SplitterWasmHash, &splitter_wasm_hash);
        env.storage().instance().set(&DataKey::TotalDeployed, &0u32);
        bump_instance(&env);
    }

    pub fn deploy_merchant(env: Env, owner: Address, salt: BytesN<32>) -> Address {
        owner.require_auth();
        bump_instance(&env);

        let wasm_hash: BytesN<32> = env
            .storage()
            .instance()
            .get(&DataKey::SplitterWasmHash)
            .expect("wasm hash not set");

        let mut preimage = owner.clone().to_xdr(&env);
        preimage.append(&salt.to_xdr(&env));
        let derived_salt: BytesN<32> = env.crypto().sha256(&preimage).into();

        let deployed = env
            .deployer()
            .with_current_contract(derived_salt)
            .deploy_contract(ContractExecutable::Wasm(wasm_hash), (owner.clone(),));

        let key = DataKey::MerchantContracts(owner.clone());
        let mut list: Vec<Address> = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| Vec::new(&env));
        list.push_back(deployed.clone());
        env.storage().persistent().set(&key, &list);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_LIFETIME_THRESHOLD, PERSISTENT_BUMP_AMOUNT);

        let total: u32 = env
            .storage()
            .instance()
            .get(&DataKey::TotalDeployed)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(
                &DataKey::TotalDeployed,
                &(total.checked_add(1).expect("deployed count overflow")),
            );

        MerchantDeployed {
            owner,
            contract: deployed.clone(),
        }
        .publish(&env);

        deployed
    }

    pub fn get_merchants(env: Env, owner: Address) -> Vec<Address> {
        bump_instance(&env);
        let key = DataKey::MerchantContracts(owner);
        let list: Vec<Address> = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| Vec::new(&env));
        if !list.is_empty() {
            env.storage()
                .persistent()
                .extend_ttl(&key, PERSISTENT_LIFETIME_THRESHOLD, PERSISTENT_BUMP_AMOUNT);
        }
        list
    }

    pub fn get_wasm_hash(env: Env) -> BytesN<32> {
        bump_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::SplitterWasmHash)
            .expect("wasm hash not set")
    }

    pub fn total_deployed(env: Env) -> u32 {
        bump_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::TotalDeployed)
            .unwrap_or(0)
    }
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

#[cfg(test)]
mod test;
