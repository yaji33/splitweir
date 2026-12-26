#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, MuxedAddress as _},
    token::{Client as TokenClient, StellarAssetClient},
    Address, BytesN, Env, MuxedAddress, String, Vec,
};

mod splitter_wasm {
    soroban_sdk::contractimport!(
        file = "../../target/wasm32v1-none/release/splitweir_splitter.wasm"
    );
}

#[test]
fn test_factory_deploys_merchant_and_executes_flow_a() {
    let env = Env::default();
    env.mock_all_auths();

    let splitter_wasm_hash = env.deployer().upload_contract_wasm(splitter_wasm::WASM);
    let factory_id = env.register(SplitweirFactory, (splitter_wasm_hash.clone(),));
    let factory = SplitweirFactoryClient::new(&env, &factory_id);

    assert_eq!(factory.get_wasm_hash(), splitter_wasm_hash);
    assert_eq!(factory.total_deployed(), 0);

    let merchant = Address::generate(&env);
    let tax = Address::generate(&env);
    let payer = Address::generate(&env);
    let token_admin = Address::generate(&env);

    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let token_addr = sac.address();
    let token_client = TokenClient::new(&env, &token_addr);
    let token_admin_client = StellarAssetClient::new(&env, &token_addr);
    token_admin_client.mint(&payer, &10_000);

    let salt = BytesN::from_array(&env, &[7u8; 32]);
    let splitter_addr = factory.deploy_merchant(&merchant, &salt);

    assert_eq!(factory.total_deployed(), 1);
    let list = factory.get_merchants(&merchant);
    assert_eq!(list.len(), 1);
    assert_eq!(list.get(0).unwrap(), splitter_addr);

    let splitter = splitter_wasm::Client::new(&env, &splitter_addr);
    assert_eq!(splitter.owner(), merchant);

    let splits = Vec::from_array(
        &env,
        [
            splitter_wasm::SplitRule {
                recipient: merchant.clone(),
                bps: 8000,
                role: String::from_str(&env, "Merchant"),
            },
            splitter_wasm::SplitRule {
                recipient: tax.clone(),
                bps: 2000,
                role: String::from_str(&env, "Tax"),
            },
        ],
    );

    splitter.create_invoice(
        &1001,
        &token_addr,
        &10_000,
        &splits,
        &String::from_str(&env, "Factory E2E #1001"),
        &0,
    );

    let muxed_dest = MuxedAddress::new(splitter_addr.clone(), 1001);
    splitter.pay_invoice(&payer, &muxed_dest, &token_addr, &10_000);

    assert_eq!(token_client.balance(&merchant), 8_000);
    assert_eq!(token_client.balance(&tax), 2_000);
    assert_eq!(token_client.balance(&splitter_addr), 0);

    let inv = splitter.get_invoice(&1001);
    assert_eq!(inv.status, splitter_wasm::InvoiceStatus::Paid);
    assert_eq!(inv.total_paid, 10_000);
    assert_eq!(inv.payment_count, 1);
}

#[test]
fn test_factory_same_salt_different_owners_isolated() {
    let env = Env::default();
    env.mock_all_auths();

    let wasm_hash = env.deployer().upload_contract_wasm(splitter_wasm::WASM);
    let factory_id = env.register(SplitweirFactory, (wasm_hash,));
    let factory = SplitweirFactoryClient::new(&env, &factory_id);

    let alice = Address::generate(&env);
    let bob = Address::generate(&env);
    let salt = BytesN::from_array(&env, &[9u8; 32]);

    let alice_splitter = factory.deploy_merchant(&alice, &salt);
    let bob_splitter = factory.deploy_merchant(&bob, &salt);

    assert_ne!(alice_splitter, bob_splitter);
    assert_eq!(factory.total_deployed(), 2);
}

#[test]
fn test_factory_duplicate_owner_salt_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let wasm_hash = env.deployer().upload_contract_wasm(splitter_wasm::WASM);
    let factory_id = env.register(SplitweirFactory, (wasm_hash,));
    let factory = SplitweirFactoryClient::new(&env, &factory_id);

    let alice = Address::generate(&env);
    let salt = BytesN::from_array(&env, &[5u8; 32]);

    let _ = factory.deploy_merchant(&alice, &salt);
    assert!(factory.try_deploy_merchant(&alice, &salt).is_err());
    assert_eq!(factory.total_deployed(), 1);
}

#[test]
fn test_factory_unauthorized_deploy_fails() {
    let env = Env::default();

    let wasm_hash = env.deployer().upload_contract_wasm(splitter_wasm::WASM);
    let factory_id = env.register(SplitweirFactory, (wasm_hash,));
    let factory = SplitweirFactoryClient::new(&env, &factory_id);

    let alice = Address::generate(&env);
    let salt = BytesN::from_array(&env, &[3u8; 32]);

    assert!(factory.try_deploy_merchant(&alice, &salt).is_err());
}
