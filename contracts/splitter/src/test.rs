#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger as _, MockAuth, MockAuthInvoke, MuxedAddress as _},
    token::{Client as TokenClient, StellarAssetClient},
    Address, Env, IntoVal, MuxedAddress, String, Vec,
};

fn setup_token(
    env: &Env,
    admin: &Address,
) -> (Address, TokenClient<'static>, StellarAssetClient<'static>) {
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let addr = sac.address();
    let token_client = TokenClient::new(env, &addr);
    let admin_client = StellarAssetClient::new(env, &addr);
    (addr, token_client, admin_client)
}

fn setup_splitter(env: &Env, owner: &Address) -> (Address, MerchantSplitterClient<'static>) {
    let contract_id = env.register(MerchantSplitter, (owner.clone(),));
    let client = MerchantSplitterClient::new(env, &contract_id);
    (contract_id, client)
}

fn s(env: &Env, val: &str) -> String {
    String::from_str(env, val)
}

#[test]
fn test_flow_a_atomic_split_with_muxed_address_and_dust() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let tax = Address::generate(&env);
    let collab = Address::generate(&env);
    let payer = Address::generate(&env);

    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &1_000);

    let splits = Vec::from_array(
        &env,
        [
            SplitRule {
                recipient: owner.clone(),
                bps: 3334,
                role: s(&env, "Lead Studio"),
            },
            SplitRule {
                recipient: tax.clone(),
                bps: 3333,
                role: s(&env, "Tax Reserve"),
            },
            SplitRule {
                recipient: collab.clone(),
                bps: 3333,
                role: s(&env, "Collaborator"),
            },
        ],
    );

    let created = splitter.create_invoice(
        &1001,
        &token_addr,
        &1_000,
        &splits,
        &s(&env, "Design Sprint #1001"),
        &0,
    );
    assert_eq!(created.id, 1001);
    assert_eq!(created.status, InvoiceStatus::Open);
    assert_eq!(created.splits.get(0).unwrap().role, s(&env, "Lead Studio"));

    let muxed_dest = MuxedAddress::new(splitter_addr.clone(), 1001);
    splitter.pay_invoice(&payer, &muxed_dest, &token_addr, &1_000);

    assert_eq!(token_client.balance(&tax), 333);
    assert_eq!(token_client.balance(&collab), 333);
    assert_eq!(token_client.balance(&owner), 334);
    assert_eq!(token_client.balance(&splitter_addr), 0);
    assert_eq!(token_client.balance(&payer), 0);

    let inv = splitter.get_invoice(&1001);
    assert_eq!(inv.status, InvoiceStatus::Paid);
    assert_eq!(inv.total_paid, 1_000);
    assert_eq!(inv.payment_count, 1);

    let err = splitter.try_pay_invoice(&payer, &muxed_dest, &token_addr, &1_000);
    assert_eq!(err, Err(Ok(SplitweirError::InvoiceNotOpen)));
}

#[test]
fn test_flow_a_open_amount_accepts_multiple_payments() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let team = Address::generate(&env);
    let payer = Address::generate(&env);

    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &500);

    let splits = Vec::from_array(
        &env,
        [
            SplitRule {
                recipient: owner.clone(),
                bps: 8000,
                role: s(&env, "Owner"),
            },
            SplitRule {
                recipient: team.clone(),
                bps: 2000,
                role: s(&env, "Team"),
            },
        ],
    );

    splitter.create_invoice(&2001, &token_addr, &0, &splits, &s(&env, "Tip Jar"), &0);

    let muxed_dest = MuxedAddress::new(splitter_addr.clone(), 2001);
    splitter.pay_invoice(&payer, &muxed_dest, &token_addr, &200);
    splitter.pay_invoice(&payer, &muxed_dest, &token_addr, &300);

    assert_eq!(token_client.balance(&owner), 400);
    assert_eq!(token_client.balance(&team), 100);
    assert_eq!(token_client.balance(&splitter_addr), 0);

    let inv = splitter.get_invoice(&2001);
    assert_eq!(inv.status, InvoiceStatus::Open);
    assert_eq!(inv.total_paid, 500);
    assert_eq!(inv.payment_count, 2);
}

#[test]
fn test_flow_b_direct_deposit_and_owner_settle() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let tax = Address::generate(&env);
    let payer = Address::generate(&env);

    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &5_000);

    let splits = Vec::from_array(
        &env,
        [
            SplitRule {
                recipient: owner.clone(),
                bps: 7500,
                role: s(&env, "Studio"),
            },
            SplitRule {
                recipient: tax.clone(),
                bps: 2500,
                role: s(&env, "Tax"),
            },
        ],
    );

    splitter.create_invoice(
        &1002,
        &token_addr,
        &5_000,
        &splits,
        &s(&env, "Direct CLI Deposit #1002"),
        &0,
    );

    let muxed_dest = MuxedAddress::new(splitter_addr.clone(), 1002);
    token_client.transfer(&payer, &muxed_dest, &5_000);

    assert_eq!(token_client.balance(&splitter_addr), 5_000);
    assert_eq!(token_client.balance(&owner), 0);
    assert_eq!(token_client.balance(&tax), 0);

    splitter.settle_deposit(&1002, &5_000);

    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, owner);

    assert_eq!(token_client.balance(&splitter_addr), 0);
    assert_eq!(token_client.balance(&owner), 3_750);
    assert_eq!(token_client.balance(&tax), 1_250);

    let inv = splitter.get_invoice(&1002);
    assert_eq!(inv.status, InvoiceStatus::Paid);
    assert_eq!(inv.total_paid, 5_000);
    assert_eq!(inv.payment_count, 1);
}

#[test]
fn test_sweep_unassigned_recovers_stray_funds() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let recovery = Address::generate(&env);
    let payer = Address::generate(&env);

    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &777);
    let raw_dest = MuxedAddress::from(&splitter_addr);
    token_client.transfer(&payer, &raw_dest, &777);

    assert_eq!(token_client.balance(&splitter_addr), 777);
    splitter.sweep_unassigned(&token_addr, &recovery, &777);
    assert_eq!(token_client.balance(&splitter_addr), 0);
    assert_eq!(token_client.balance(&recovery), 777);
}

#[test]
fn test_validation_rejects_bad_splits_and_wrong_dest() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let other_token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let other_contract = Address::generate(&env);
    let payer = Address::generate(&env);

    let (token_addr, _, token_admin_client) = setup_token(&env, &token_admin);
    let (other_token_addr, _, _) = setup_token(&env, &other_token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &1_000);

    assert_eq!(
        splitter.try_create_invoice(&1, &token_addr, &100, &Vec::new(&env), &s(&env, "bad"), &0),
        Err(Ok(SplitweirError::InvalidSplits))
    );

    let bad_sum = Vec::from_array(
        &env,
        [SplitRule {
            recipient: owner.clone(),
            bps: 9_999,
            role: s(&env, ""),
        }],
    );
    assert_eq!(
        splitter.try_create_invoice(&2, &token_addr, &100, &bad_sum, &s(&env, "bad"), &0),
        Err(Ok(SplitweirError::InvalidSplits))
    );

    let zero_bps = Vec::from_array(
        &env,
        [
            SplitRule {
                recipient: owner.clone(),
                bps: 10_000,
                role: s(&env, ""),
            },
            SplitRule {
                recipient: payer.clone(),
                bps: 0,
                role: s(&env, ""),
            },
        ],
    );
    assert_eq!(
        splitter.try_create_invoice(&3, &token_addr, &100, &zero_bps, &s(&env, "bad"), &0),
        Err(Ok(SplitweirError::InvalidSplits))
    );

    let self_split = Vec::from_array(
        &env,
        [SplitRule {
            recipient: splitter_addr.clone(),
            bps: 10_000,
            role: s(&env, ""),
        }],
    );
    assert_eq!(
        splitter.try_create_invoice(&4, &token_addr, &100, &self_split, &s(&env, "bad"), &0),
        Err(Ok(SplitweirError::InvalidSplits))
    );

    let good_split = Vec::from_array(
        &env,
        [SplitRule {
            recipient: owner.clone(),
            bps: 10_000,
            role: s(&env, "Main"),
        }],
    );
    splitter.create_invoice(&10, &token_addr, &500, &good_split, &s(&env, "good"), &0);

    assert_eq!(
        splitter.try_create_invoice(&10, &token_addr, &500, &good_split, &s(&env, "dup"), &0),
        Err(Ok(SplitweirError::InvoiceExists))
    );

    let unmuxed = MuxedAddress::from(&splitter_addr);
    assert_eq!(
        splitter.try_pay_invoice(&payer, &unmuxed, &token_addr, &500),
        Err(Ok(SplitweirError::MissingMuxedId))
    );

    let wrong_dest = MuxedAddress::new(other_contract, 10);
    assert_eq!(
        splitter.try_pay_invoice(&payer, &wrong_dest, &token_addr, &500),
        Err(Ok(SplitweirError::WrongDestination))
    );

    let good_dest = MuxedAddress::new(splitter_addr.clone(), 10);
    assert_eq!(
        splitter.try_pay_invoice(&payer, &good_dest, &other_token_addr, &500),
        Err(Ok(SplitweirError::TokenMismatch))
    );

    assert_eq!(
        splitter.try_pay_invoice(&payer, &good_dest, &token_addr, &499),
        Err(Ok(SplitweirError::AmountMismatch))
    );

    assert_eq!(
        splitter.try_settle_deposit(&10, &500),
        Err(Ok(SplitweirError::InsufficientBalance))
    );

    splitter.cancel_invoice(&10);
    assert_eq!(
        splitter.try_pay_invoice(&payer, &good_dest, &token_addr, &500),
        Err(Ok(SplitweirError::InvoiceNotOpen))
    );
    assert_eq!(splitter.list_invoice_ids().len(), 1);
}

#[test]
fn test_non_owner_cannot_misattribute_flow_b_deposit() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let victim = Address::generate(&env);
    let attacker = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);
    token_admin_client.mint(&payer, &500);

    let pay_all_to = |recipient: &Address| {
        Vec::from_array(
            &env,
            [SplitRule {
                recipient: recipient.clone(),
                bps: 10_000,
                role: s(&env, ""),
            }],
        )
    };
    splitter.create_invoice(&1, &token_addr, &500, &pay_all_to(&victim), &s(&env, "A"), &0);
    splitter.create_invoice(&2, &token_addr, &0, &pay_all_to(&attacker), &s(&env, "B"), &0);
    token_client.transfer(&payer, &MuxedAddress::new(splitter_addr.clone(), 1), &500);

    let settle_as = |signer: &Address, invoice_id: u64| {
        splitter
            .mock_auths(&[MockAuth {
                address: signer,
                invoke: &MockAuthInvoke {
                    contract: &splitter_addr,
                    fn_name: "settle_deposit",
                    args: (invoice_id, 500i128).into_val(&env),
                    sub_invokes: &[],
                },
            }])
            .try_settle_deposit(&invoice_id, &500)
    };

    assert!(settle_as(&attacker, 2).is_err());
    assert!(settle_as(&attacker, 1).is_err());
    assert_eq!(token_client.balance(&splitter_addr), 500);
    assert_eq!(token_client.balance(&attacker), 0);
    assert_eq!(splitter.get_invoice(&2).payment_count, 0);

    assert_eq!(settle_as(&owner, 1), Ok(Ok(())));
    assert_eq!(token_client.balance(&victim), 500);
    assert_eq!(token_client.balance(&attacker), 0);
}

#[test]
fn test_expired_invoice_rejected_on_create_pay_and_settle() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = 1_000;
    });

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &1_000);
    let splits = Vec::from_array(
        &env,
        [SplitRule {
            recipient: owner.clone(),
            bps: 10_000,
            role: s(&env, "Owner"),
        }],
    );

    assert_eq!(
        splitter.try_create_invoice(&1, &token_addr, &100, &splits, &s(&env, "past"), &1_000),
        Err(Ok(SplitweirError::InvoiceExpired))
    );

    splitter.create_invoice(&2, &token_addr, &500, &splits, &s(&env, "soon"), &2_000);
    let dest = MuxedAddress::new(splitter_addr.clone(), 2);
    token_client.transfer(&payer, &dest, &500);

    env.ledger().with_mut(|l| {
        l.timestamp = 2_001;
    });

    assert_eq!(
        splitter.try_pay_invoice(&payer, &dest, &token_addr, &500),
        Err(Ok(SplitweirError::InvoiceExpired))
    );
    assert_eq!(
        splitter.try_settle_deposit(&2, &500),
        Err(Ok(SplitweirError::InvoiceExpired))
    );
}

#[test]
fn test_overlong_role_and_label_rejected() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let (token_addr, _, _) = setup_token(&env, &token_admin);
    let (_, splitter) = setup_splitter(&env, &owner);

    let bad_role = Vec::from_array(
        &env,
        [SplitRule {
            recipient: owner.clone(),
            bps: 10_000,
            role: s(&env, "123456789012345678901234567890123"),
        }],
    );
    assert_eq!(
        splitter.try_create_invoice(&1, &token_addr, &100, &bad_role, &s(&env, "ok"), &0),
        Err(Ok(SplitweirError::InvalidMetadata))
    );

    let good_role = Vec::from_array(
        &env,
        [SplitRule {
            recipient: owner.clone(),
            bps: 10_000,
            role: s(&env, "ok"),
        }],
    );
    let long_memo = "a".repeat(65);
    assert_eq!(
        splitter.try_create_invoice(&2, &token_addr, &100, &good_role, &s(&env, &long_memo), &0),
        Err(Ok(SplitweirError::InvalidMetadata))
    );
}

#[test]
fn test_unauthorized_owner_actions_fail() {
    let env = Env::default();
    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let recovery = Address::generate(&env);
    let (token_addr, _, _) = setup_token(&env, &token_admin);
    let (_, splitter) = setup_splitter(&env, &owner);

    let splits = Vec::from_array(
        &env,
        [SplitRule {
            recipient: owner.clone(),
            bps: 10_000,
            role: s(&env, ""),
        }],
    );

    assert!(splitter
        .try_create_invoice(&1, &token_addr, &100, &splits, &s(&env, "x"), &0)
        .is_err());
    assert!(splitter.try_cancel_invoice(&1).is_err());
    assert!(splitter.try_settle_deposit(&1, &100).is_err());
    assert!(splitter.try_sweep_unassigned(&token_addr, &recovery, &100).is_err());
}

#[test]
fn test_unauthorized_payer_fails() {
    let env = Env::default();
    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, _, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    {
        env.mock_all_auths();
        token_admin_client.mint(&payer, &500);
        let splits = Vec::from_array(
            &env,
            [SplitRule {
                recipient: owner.clone(),
                bps: 10_000,
                role: s(&env, ""),
            }],
        );
        splitter.create_invoice(&77, &token_addr, &500, &splits, &s(&env, "auth"), &0);
    }

    env.mock_auths(&[]);
    let muxed_dest = MuxedAddress::new(splitter_addr, 77);
    assert!(splitter
        .try_pay_invoice(&payer, &muxed_dest, &token_addr, &500)
        .is_err());
}

#[test]
fn test_max_splits_boundary_10_ok_11_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &10_000);

    let mut ten: Vec<SplitRule> = Vec::new(&env);
    for _ in 0..10 {
        ten.push_back(SplitRule {
            recipient: Address::generate(&env),
            bps: 1_000,
            role: s(&env, "Member"),
        });
    }
    splitter.create_invoice(&10, &token_addr, &10_000, &ten, &s(&env, "ten"), &0);

    let muxed_dest = MuxedAddress::new(splitter_addr.clone(), 10);
    splitter.pay_invoice(&payer, &muxed_dest, &token_addr, &10_000);
    assert_eq!(token_client.balance(&splitter_addr), 0);
    for i in 0..10 {
        assert_eq!(token_client.balance(&ten.get(i).unwrap().recipient), 1_000);
    }

    let mut eleven: Vec<SplitRule> = Vec::new(&env);
    for _ in 0..9 {
        eleven.push_back(SplitRule {
            recipient: Address::generate(&env),
            bps: 1_000,
            role: s(&env, ""),
        });
    }
    eleven.push_back(SplitRule {
        recipient: Address::generate(&env),
        bps: 500,
        role: s(&env, ""),
    });
    eleven.push_back(SplitRule {
        recipient: Address::generate(&env),
        bps: 500,
        role: s(&env, ""),
    });

    assert_eq!(
        splitter.try_create_invoice(&11, &token_addr, &10_000, &eleven, &s(&env, "eleven"), &0),
        Err(Ok(SplitweirError::InvalidSplits))
    );
}

#[test]
fn test_one_stroop_dust_conservation() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let primary = Address::generate(&env);
    let second = Address::generate(&env);
    let third = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &primary);

    token_admin_client.mint(&payer, &1);

    let splits = Vec::from_array(
        &env,
        [
            SplitRule {
                recipient: primary.clone(),
                bps: 3334,
                role: s(&env, "P"),
            },
            SplitRule {
                recipient: second.clone(),
                bps: 3333,
                role: s(&env, "S"),
            },
            SplitRule {
                recipient: third.clone(),
                bps: 3333,
                role: s(&env, "T"),
            },
        ],
    );

    splitter.create_invoice(&1, &token_addr, &1, &splits, &s(&env, "dust"), &0);
    let muxed_dest = MuxedAddress::new(splitter_addr.clone(), 1);
    splitter.pay_invoice(&payer, &muxed_dest, &token_addr, &1);

    assert_eq!(token_client.balance(&primary), 1);
    assert_eq!(token_client.balance(&second), 0);
    assert_eq!(token_client.balance(&third), 0);
    assert_eq!(token_client.balance(&splitter_addr), 0);
}

#[test]
fn test_arithmetic_overflow_returns_error() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let other = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, _, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &i128::MAX);

    let splits = Vec::from_array(
        &env,
        [
            SplitRule {
                recipient: owner.clone(),
                bps: 5_000,
                role: s(&env, ""),
            },
            SplitRule {
                recipient: other,
                bps: 5_000,
                role: s(&env, ""),
            },
        ],
    );

    splitter.create_invoice(&1, &token_addr, &0, &splits, &s(&env, "ovf"), &0);
    let muxed_dest = MuxedAddress::new(splitter_addr, 1);
    assert_eq!(
        splitter.try_pay_invoice(&payer, &muxed_dest, &token_addr, &i128::MAX),
        Err(Ok(SplitweirError::ArithmeticOverflow))
    );
}

#[test]
fn test_negative_and_zero_amounts_rejected() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, _, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &1_000);
    let splits = Vec::from_array(
        &env,
        [SplitRule {
            recipient: owner.clone(),
            bps: 10_000,
            role: s(&env, ""),
        }],
    );

    assert_eq!(
        splitter.try_create_invoice(&1, &token_addr, &-10, &splits, &s(&env, "neg"), &0),
        Err(Ok(SplitweirError::InvalidAmount))
    );

    splitter.create_invoice(&2, &token_addr, &0, &splits, &s(&env, "open"), &0);
    let muxed_dest = MuxedAddress::new(splitter_addr.clone(), 2);
    assert_eq!(
        splitter.try_pay_invoice(&payer, &muxed_dest, &token_addr, &0),
        Err(Ok(SplitweirError::InvalidAmount))
    );
    assert_eq!(
        splitter.try_pay_invoice(&payer, &muxed_dest, &token_addr, &-1),
        Err(Ok(SplitweirError::InvalidAmount))
    );

    assert_eq!(
        splitter.try_sweep_unassigned(&token_addr, &owner, &0),
        Err(Ok(SplitweirError::InvalidAmount))
    );
    assert_eq!(
        splitter.try_sweep_unassigned(&token_addr, &owner, &-5),
        Err(Ok(SplitweirError::InvalidAmount))
    );
    assert_eq!(
        splitter.try_sweep_unassigned(&token_addr, &splitter_addr, &10),
        Err(Ok(SplitweirError::WrongDestination))
    );
    assert_eq!(
        splitter.try_sweep_unassigned(&token_addr, &owner, &10),
        Err(Ok(SplitweirError::InsufficientBalance))
    );
}

#[test]
fn test_missing_invoice_and_paid_cancel_rejected() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (splitter_addr, splitter) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &1_000);

    let missing_dest = MuxedAddress::new(splitter_addr.clone(), 999);
    assert_eq!(
        splitter.try_get_invoice(&999),
        Err(Ok(SplitweirError::InvoiceNotFound))
    );
    assert_eq!(
        splitter.try_cancel_invoice(&999),
        Err(Ok(SplitweirError::InvoiceNotFound))
    );
    assert_eq!(
        splitter.try_pay_invoice(&payer, &missing_dest, &token_addr, &100),
        Err(Ok(SplitweirError::InvoiceNotFound))
    );
    assert_eq!(
        splitter.try_settle_deposit(&999, &100),
        Err(Ok(SplitweirError::InvoiceNotFound))
    );

    let splits = Vec::from_array(
        &env,
        [SplitRule {
            recipient: owner.clone(),
            bps: 10_000,
            role: s(&env, ""),
        }],
    );
    splitter.create_invoice(&50, &token_addr, &500, &splits, &s(&env, "flowb"), &0);
    let dest_50 = MuxedAddress::new(splitter_addr.clone(), 50);
    token_client.transfer(&payer, &dest_50, &500);

    assert_eq!(
        splitter.try_settle_deposit(&50, &499),
        Err(Ok(SplitweirError::AmountMismatch))
    );

    splitter.settle_deposit(&50, &500);
    assert_eq!(
        splitter.try_cancel_invoice(&50),
        Err(Ok(SplitweirError::InvoiceNotOpen))
    );
}

#[test]
fn test_composable_contract_as_recipient() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let payer = Address::generate(&env);
    let (token_addr, token_client, token_admin_client) = setup_token(&env, &token_admin);
    let (parent_addr, parent) = setup_splitter(&env, &owner);
    let (child_addr, _) = setup_splitter(&env, &owner);

    token_admin_client.mint(&payer, &1_000);

    let splits = Vec::from_array(
        &env,
        [
            SplitRule {
                recipient: owner.clone(),
                bps: 7_000,
                role: s(&env, "Studio"),
            },
            SplitRule {
                recipient: child_addr.clone(),
                bps: 3_000,
                role: s(&env, "Sub-Team Weir"),
            },
        ],
    );

    parent.create_invoice(&42, &token_addr, &1_000, &splits, &s(&env, "nested"), &0);
    let muxed_dest = MuxedAddress::new(parent_addr.clone(), 42);
    parent.pay_invoice(&payer, &muxed_dest, &token_addr, &1_000);

    assert_eq!(token_client.balance(&owner), 700);
    assert_eq!(token_client.balance(&child_addr), 300);
    assert_eq!(token_client.balance(&parent_addr), 0);
}
