#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, panic_with_error, Address,
    Bytes, BytesN, Env, Map, Symbol, Vec,
};

/// Request type discriminants used by Blend v2 pools.
const REQUEST_SUPPLY_COLLATERAL: u32 = 2;
const REQUEST_WITHDRAW_COLLATERAL: u32 = 3;
const REQUEST_BORROW: u32 = 4;
const REQUEST_REPAY: u32 = 5;

const INTENT_DOMAIN: &[u8] = b"COLXPND_INTENT_V2|";
const ORDER_DOMAIN: &[u8] = b"COLXPND_ORDER_V1|";
const MAX_ORDER_ID_LEN: u32 = 64;

/// Storage TTL policy (ledgers; ~5s each). Instance state (config) and
/// persistent entries (merchant registry + settled order markers) are extended
/// so they cannot expire and silently reset replay protection.
const TTL_THRESHOLD: u32 = 200_000; // ~11.5 days
const TTL_EXTEND_TO: u32 = 1_000_000; // ~57.9 days

/// A request against a Blend pool. Field names and layout match Blend v2.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Request {
    pub request_type: u32,
    pub address: Address,
    pub amount: i128,
}

/// Blend v2 user positions. Field names and layout match Blend v2.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Positions {
    pub liabilities: Map<u32, i128>,
    pub collateral: Map<u32, i128>,
    pub supply: Map<u32, i128>,
}

/// Minimal Blend pool interface used by the adapter.
#[contractclient(name = "BlendPoolClient")]
pub trait BlendPool {
    fn submit(
        e: Env,
        from: Address,
        spender: Address,
        to: Address,
        requests: Vec<Request>,
    ) -> Positions;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub pool: Address,
    pub usdc: Address,
    /// Ed25519 public key of the COLXPND intent attestor (32 bytes).
    pub attestor: BytesN<32>,
    pub paused: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Config,
    Merchant(Address),
    Settled(BytesN<32>),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AdapterError {
    NotAuthorized = 1,
    InvalidAmount = 2,
    MerchantNotAllowed = 3,
    IntentExpired = 4,
    InvalidSignature = 5,
    OrderAlreadySettled = 6,
    Paused = 7,
    InvalidOrderId = 8,
    InvalidExpiry = 9,
}

/// COLXPND adapter: a thin application layer over an existing Blend v2 pool.
///
/// It never holds user funds, never custodies assets, and contains no lending
/// logic or oracle. All collateral, borrowing, repayment and withdrawal actions
/// are executed by Blend's `submit` in the same transaction.
#[contract]
pub struct ColxpndAdapter;

#[contractimpl]
impl ColxpndAdapter {
    pub fn __constructor(
        e: Env,
        admin: Address,
        pool: Address,
        usdc: Address,
        attestor: BytesN<32>,
    ) {
        admin.require_auth();
        let config = Config {
            admin,
            pool,
            usdc,
            attestor,
            paused: false,
        };
        e.storage().instance().set(&DataKey::Config, &config);
    }

    // ───────────────────────────── Admin ─────────────────────────────

    pub fn set_merchant(e: Env, merchant: Address, allowed: bool) {
        let config = load_config(&e);
        config.admin.require_auth();
        let key = DataKey::Merchant(merchant);
        if allowed {
            e.storage().persistent().set(&key, &true);
            bump_persistent(&e, &key);
        } else {
            e.storage().persistent().remove(&key);
        }
        bump_instance(&e);
    }

    /// Self-serve merchant onboarding: a wallet authorizes its own registration.
    /// Admin `set_merchant` can still pause, override or revoke any merchant.
    /// Registration is rejected while the adapter is paused.
    pub fn register_merchant(e: Env, merchant: Address) {
        let _config = load_active_config(&e);
        merchant.require_auth();
        let key = DataKey::Merchant(merchant.clone());
        e.storage().persistent().set(&key, &true);
        bump_persistent(&e, &key);
        bump_instance(&e);
        e.events()
            .publish((Symbol::new(&e, "merchant_registered"), merchant), true);
    }

    pub fn set_attestor(e: Env, attestor: BytesN<32>) {
        let mut config = load_config(&e);
        config.admin.require_auth();
        config.attestor = attestor;
        e.storage().instance().set(&DataKey::Config, &config);
        bump_instance(&e);
    }

    pub fn set_paused(e: Env, paused: bool) {
        let mut config = load_config(&e);
        config.admin.require_auth();
        config.paused = paused;
        e.storage().instance().set(&DataKey::Config, &config);
        bump_instance(&e);
    }

    // ───────────────────────────── Views ─────────────────────────────

    pub fn get_config(e: Env) -> Config {
        load_config(&e)
    }

    pub fn is_merchant(e: Env, merchant: Address) -> bool {
        e.storage()
            .persistent()
            .get(&DataKey::Merchant(merchant))
            .unwrap_or(false)
    }

    pub fn order_hash(e: Env, merchant: Address, order_id: Bytes) -> BytesN<32> {
        compute_order_hash(&e, &merchant, &order_id)
    }

    pub fn is_order_settled(e: Env, order_hash: BytesN<32>) -> bool {
        e.storage()
            .persistent()
            .get(&DataKey::Settled(order_hash))
            .unwrap_or(false)
    }

    // ───────────────────────── Core operations ───────────────────────

    /// Borrow USDC against eligible collateral and send it to the user's wallet.
    /// If `collateral_amount` is greater than zero, collateral is supplied to
    /// Blend in the same atomic `submit` call as the borrow.
    pub fn quick_borrow(
        e: Env,
        user: Address,
        collateral_asset: Address,
        collateral_amount: i128,
        borrow_amount: i128,
    ) {
        let config = load_active_config(&e);
        user.require_auth();
        require_positive(&e, borrow_amount);
        require_nonnegative(&e, collateral_amount);

        let mut requests = Vec::new(&e);
        if collateral_amount > 0 {
            requests.push_back(Request {
                request_type: REQUEST_SUPPLY_COLLATERAL,
                address: collateral_asset.clone(),
                amount: collateral_amount,
            });
        }
        requests.push_back(Request {
            request_type: REQUEST_BORROW,
            address: config.usdc.clone(),
            amount: borrow_amount,
        });

        BlendPoolClient::new(&e, &config.pool).submit(&user, &user, &user, &requests);
        bump_instance(&e);

        e.events().publish(
            (Symbol::new(&e, "quick_borrow"), user),
            (collateral_asset, collateral_amount, borrow_amount),
        );
    }

    /// Borrow USDC and pay a registered merchant in one atomic transaction.
    ///
    /// The payment intent must be signed by the configured attestor over:
    /// `INTENT_DOMAIN | adapter | "|" | network_id (32 bytes) | "|" | user |
    ///  "|" | merchant | "|" | amount (i128 BE) | expiry (u64 BE) |
    ///  nonce (32 bytes) | "|" | order_id`.
    ///
    /// If `collateral_amount` is greater than zero, collateral is supplied in
    /// the same `submit` call. Borrowed USDC is transferred by Blend directly
    /// from the pool to the merchant.
    #[allow(clippy::too_many_arguments)]
    pub fn borrow_and_pay(
        e: Env,
        user: Address,
        merchant: Address,
        amount: i128,
        order_id: Bytes,
        collateral_asset: Address,
        collateral_amount: i128,
        expiry: u64,
        nonce: BytesN<32>,
        signature: BytesN<64>,
    ) {
        let config = load_active_config(&e);
        user.require_auth();
        require_positive(&e, amount);
        require_nonnegative(&e, collateral_amount);

        if order_id.is_empty() || order_id.len() > MAX_ORDER_ID_LEN {
            panic_with_error!(&e, AdapterError::InvalidOrderId);
        }
        if expiry <= e.ledger().timestamp() {
            panic_with_error!(&e, AdapterError::IntentExpired);
        }
        if !Self::is_merchant(e.clone(), merchant.clone()) {
            panic_with_error!(&e, AdapterError::MerchantNotAllowed);
        }

        let message = build_intent_message(
            &e,
            &e.current_contract_address(),
            &user,
            &merchant,
            amount,
            expiry,
            &nonce,
            &order_id,
        );
        e.crypto()
            .ed25519_verify(&config.attestor, &message, &signature);

        let order_hash = compute_order_hash(&e, &merchant, &order_id);
        let settled_key = DataKey::Settled(order_hash.clone());
        if e.storage()
            .persistent()
            .get::<_, bool>(&settled_key)
            .unwrap_or(false)
        {
            panic_with_error!(&e, AdapterError::OrderAlreadySettled);
        }

        // Checks-effects-interactions: reserve the order reference before the
        // external pool call. A failed submit reverts this write atomically, so
        // a re-entrant call can never observe a settled order as unsettled.
        e.storage().persistent().set(&settled_key, &true);
        bump_persistent(&e, &settled_key);
        bump_persistent(&e, &DataKey::Merchant(merchant.clone()));
        bump_instance(&e);

        let mut requests = Vec::new(&e);
        if collateral_amount > 0 {
            requests.push_back(Request {
                request_type: REQUEST_SUPPLY_COLLATERAL,
                address: collateral_asset.clone(),
                amount: collateral_amount,
            });
        }
        requests.push_back(Request {
            request_type: REQUEST_BORROW,
            address: config.usdc.clone(),
            amount,
        });

        // The merchant receives the borrowed USDC straight from Blend. If this
        // transfer (or any request) fails, the whole transaction reverts,
        // including the settled marker above.
        BlendPoolClient::new(&e, &config.pool).submit(&user, &user, &merchant, &requests);

        e.events().publish(
            (Symbol::new(&e, "borrow_pay"), user, merchant),
            (
                amount,
                order_hash,
                collateral_asset,
                collateral_amount,
                expiry,
            ),
        );
    }

    /// Repay USDC debt to Blend.
    pub fn repay(e: Env, user: Address, amount: i128) {
        let config = load_active_config(&e);
        user.require_auth();
        require_positive(&e, amount);

        let requests = Vec::from_array(
            &e,
            [Request {
                request_type: REQUEST_REPAY,
                address: config.usdc.clone(),
                amount,
            }],
        );
        BlendPoolClient::new(&e, &config.pool).submit(&user, &user, &user, &requests);
        bump_instance(&e);

        e.events()
            .publish((Symbol::new(&e, "repay"), user), amount);
    }

    /// Withdraw supplied collateral from Blend.
    pub fn withdraw_collateral(e: Env, user: Address, asset: Address, amount: i128) {
        let config = load_active_config(&e);
        user.require_auth();
        require_positive(&e, amount);

        let requests = Vec::from_array(
            &e,
            [Request {
                request_type: REQUEST_WITHDRAW_COLLATERAL,
                address: asset.clone(),
                amount,
            }],
        );
        BlendPoolClient::new(&e, &config.pool).submit(&user, &user, &user, &requests);
        bump_instance(&e);

        e.events()
            .publish((Symbol::new(&e, "withdraw"), user), (asset, amount));
    }

    /// Repay USDC and withdraw collateral in one atomic Blend `submit`.
    pub fn repay_and_withdraw(
        e: Env,
        user: Address,
        repay_amount: i128,
        asset: Address,
        withdraw_amount: i128,
    ) {
        let config = load_active_config(&e);
        user.require_auth();
        require_positive(&e, repay_amount);
        require_positive(&e, withdraw_amount);

        let requests = Vec::from_array(
            &e,
            [
                Request {
                    request_type: REQUEST_REPAY,
                    address: config.usdc.clone(),
                    amount: repay_amount,
                },
                Request {
                    request_type: REQUEST_WITHDRAW_COLLATERAL,
                    address: asset.clone(),
                    amount: withdraw_amount,
                },
            ],
        );
        BlendPoolClient::new(&e, &config.pool).submit(&user, &user, &user, &requests);
        bump_instance(&e);

        e.events().publish(
            (Symbol::new(&e, "repay_withdraw"), user),
            (repay_amount, asset, withdraw_amount),
        );
    }
}

fn load_config(e: &Env) -> Config {
    e.storage()
        .instance()
        .get(&DataKey::Config)
        .unwrap_or_else(|| panic_with_error!(e, AdapterError::NotAuthorized))
}

fn load_active_config(e: &Env) -> Config {
    let config = load_config(e);
    if config.paused {
        panic_with_error!(e, AdapterError::Paused);
    }
    config
}

fn bump_instance(e: &Env) {
    e.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn bump_persistent(e: &Env, key: &DataKey) {
    e.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn require_positive(e: &Env, amount: i128) {
    if amount <= 0 {
        panic_with_error!(e, AdapterError::InvalidAmount);
    }
}

fn require_nonnegative(e: &Env, amount: i128) {
    if amount < 0 {
        panic_with_error!(e, AdapterError::InvalidAmount);
    }
}

fn compute_order_hash(e: &Env, merchant: &Address, order_id: &Bytes) -> BytesN<32> {
    let mut payload = Bytes::from_slice(e, ORDER_DOMAIN);
    payload.append(&merchant.to_string().to_bytes());
    payload.append(&Bytes::from_slice(e, b"|"));
    payload.append(order_id);
    e.crypto().sha256(&payload).to_bytes()
}

/// Intent message bound to this exact contract deployment and network:
///   `COLXPND_INTENT_V2|` + adapter address + `|` + network id (32 bytes) + `|`
///   + user + `|` + merchant + `|` + amount (i128 BE) + expiry (u64 BE)
///   + nonce (32 bytes) + `|` + order_id
///
/// Binding the adapter address and network id prevents a signature produced
/// for one deployment/network from being replayed on another.
fn build_intent_message(
    e: &Env,
    adapter: &Address,
    user: &Address,
    merchant: &Address,
    amount: i128,
    expiry: u64,
    nonce: &BytesN<32>,
    order_id: &Bytes,
) -> Bytes {
    let mut msg = Bytes::from_slice(e, INTENT_DOMAIN);
    msg.append(&adapter.to_string().to_bytes());
    msg.append(&Bytes::from_slice(e, b"|"));
    msg.append(&e.ledger().network_id().into());
    msg.append(&Bytes::from_slice(e, b"|"));
    msg.append(&user.to_string().to_bytes());
    msg.append(&Bytes::from_slice(e, b"|"));
    msg.append(&merchant.to_string().to_bytes());
    msg.append(&Bytes::from_slice(e, b"|"));
    msg.append(&Bytes::from_slice(e, &amount.to_be_bytes()));
    msg.append(&Bytes::from_slice(e, &expiry.to_be_bytes()));
    msg.append(&nonce.clone().into());
    msg.append(&Bytes::from_slice(e, b"|"));
    msg.append(order_id);
    msg
}

/// Expose the exact payload builder for off-chain SDK parity tests.
pub fn intent_message_for_test(
    e: &Env,
    adapter: &Address,
    user: &Address,
    merchant: &Address,
    amount: i128,
    expiry: u64,
    nonce: &BytesN<32>,
    order_id: &Bytes,
) -> Bytes {
    build_intent_message(e, adapter, user, merchant, amount, expiry, nonce, order_id)
}

#[cfg(test)]
mod test {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use soroban_sdk::testutils::{Address as _, Ledger};
    use soroban_sdk::{Error as SdkError, IntoVal, Vec};

    fn contract_error(err: AdapterError) -> SdkError {
        SdkError::from_contract_error(err as u32)
    }

    #[contract]
    pub struct MockPool;

    #[contracttype]
    #[derive(Clone, Debug, Eq, PartialEq)]
    pub struct LastSubmit {
        pub from: Address,
        pub spender: Address,
        pub to: Address,
        pub requests: Vec<Request>,
        pub calls: u32,
    }

    #[contractimpl]
    impl MockPool {
        pub fn submit(
            e: Env,
            from: Address,
            spender: Address,
            to: Address,
            requests: Vec<Request>,
        ) -> Positions {
            let prev_calls: u32 = e
                .storage()
                .instance()
                .get(&Symbol::new(&e, "calls"))
                .unwrap_or(0);
            e.storage()
                .instance()
                .set(&Symbol::new(&e, "calls"), &(prev_calls + 1));
            let last = LastSubmit {
                from,
                spender,
                to,
                requests,
                calls: prev_calls + 1,
            };
            e.storage()
                .instance()
                .set(&Symbol::new(&e, "last"), &last);
            Positions {
                liabilities: Map::new(&e),
                collateral: Map::new(&e),
                supply: Map::new(&e),
            }
        }

        pub fn last(e: Env) -> LastSubmit {
            e.storage()
                .instance()
                .get(&Symbol::new(&e, "last"))
                .unwrap()
        }
    }

    struct Setup {
        e: Env,
        adapter: Address,
        pool: Address,
        usdc: Address,
        admin: Address,
        user: Address,
        merchant: Address,
        attestor_pk: BytesN<32>,
        signing_key: SigningKey,
    }

    fn setup() -> Setup {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(1_000);
        let admin = Address::generate(&e);
        let user = Address::generate(&e);
        let merchant = Address::generate(&e);
        let usdc = Address::generate(&e);
        let xlm = Address::generate(&e);
        let pool = e.register(MockPool, ());
        let signing_key = SigningKey::from_bytes(&[7u8; 32]);
        let attestor_pk = BytesN::from_array(&e, &signing_key.verifying_key().to_bytes());
        let adapter = e.register(
            ColxpndAdapter,
            (admin.clone(), pool.clone(), usdc.clone(), attestor_pk.clone()),
        );
        let client = ColxpndAdapterClient::new(&e, &adapter);
        client.set_merchant(&merchant, &true);
        Setup {
            e,
            adapter,
            pool,
            usdc,
            admin,
            user,
            merchant,
            attestor_pk,
            signing_key,
        }
    }

    fn sign_intent(
        s: &Setup,
        amount: i128,
        expiry: u64,
        nonce: &BytesN<32>,
        order_id: &Bytes,
    ) -> BytesN<64> {
        let msg = build_intent_message(
            &s.e,
            &s.adapter,
            &s.user,
            &s.merchant,
            amount,
            expiry,
            nonce,
            order_id,
        );
        let mut buf = [0u8; 512];
        let len = msg.len() as usize;
        msg.copy_into_slice(&mut buf[..len]);
        let sig = s.signing_key.sign(&buf[..len]);
        BytesN::from_array(&s.e, &sig.to_bytes())
    }

    #[test]
    fn quick_borrow_builds_supply_and_borrow_requests() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        client.quick_borrow(&s.user, &asset, &50_0000000, &10_0000000);
        let last = MockPoolClient::new(&s.e, &s.pool).last();
        assert_eq!(last.from, s.user);
        assert_eq!(last.spender, s.user);
        assert_eq!(last.to, s.user);
        assert_eq!(last.requests.len(), 2);
        assert_eq!(last.requests.get(0).unwrap().request_type, REQUEST_SUPPLY_COLLATERAL);
        assert_eq!(last.requests.get(0).unwrap().amount, 50_0000000);
        assert_eq!(last.requests.get(1).unwrap().request_type, REQUEST_BORROW);
        assert_eq!(last.requests.get(1).unwrap().address, s.usdc);
        assert_eq!(last.requests.get(1).unwrap().amount, 10_0000000);
    }

    #[test]
    fn quick_borrow_without_new_collateral_only_borrows() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        client.quick_borrow(&s.user, &asset, &0, &10_0000000);
        let last = MockPoolClient::new(&s.e, &s.pool).last();
        assert_eq!(last.requests.len(), 1);
        assert_eq!(last.requests.get(0).unwrap().request_type, REQUEST_BORROW);
    }

    #[test]
    fn borrow_and_pay_sends_usdc_to_merchant_and_settles_order() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let order_id = Bytes::from_slice(&s.e, b"ORDER-1001");
        let nonce = BytesN::from_array(&s.e, &[3u8; 32]);
        let expiry = 2_000;
        let sig = sign_intent(&s, 2_5000000, expiry, &nonce, &order_id);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        client.borrow_and_pay(
            &s.user,
            &s.merchant,
            &2_5000000,
            &order_id,
            &asset,
            &0,
            &expiry,
            &nonce,
            &sig,
        );
        let last = MockPoolClient::new(&s.e, &s.pool).last();
        assert_eq!(last.from, s.user);
        assert_eq!(last.spender, s.user);
        assert_eq!(last.to, s.merchant);
        assert_eq!(last.requests.len(), 1);
        assert_eq!(last.requests.get(0).unwrap().request_type, REQUEST_BORROW);
        let hash = client.order_hash(&s.merchant, &order_id);
        assert!(client.is_order_settled(&hash));
    }

    #[test]
    fn duplicate_order_is_rejected() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let order_id = Bytes::from_slice(&s.e, b"ORDER-DUP");
        let nonce = BytesN::from_array(&s.e, &[4u8; 32]);
        let expiry = 2_000;
        let sig = sign_intent(&s, 1_0000000, expiry, &nonce, &order_id);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        client.borrow_and_pay(
            &s.user,
            &s.merchant,
            &1_0000000,
            &order_id,
            &asset,
            &0,
            &expiry,
            &nonce,
            &sig,
        );
        let res = client.try_borrow_and_pay(
            &s.user,
            &s.merchant,
            &1_0000000,
            &order_id,
            &asset,
            &0,
            &expiry,
            &nonce,
            &sig,
        );
        assert_eq!(res, Err(Ok(contract_error(AdapterError::OrderAlreadySettled))));
    }

    #[test]
    fn unregistered_merchant_is_rejected() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let other = Address::generate(&s.e);
        let order_id = Bytes::from_slice(&s.e, b"ORDER-X");
        let nonce = BytesN::from_array(&s.e, &[5u8; 32]);
        let expiry = 2_000;
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        let res = client.try_borrow_and_pay(
            &s.user,
            &other,
            &1_0000000,
            &order_id,
            &asset,
            &0,
            &expiry,
            &nonce,
            &BytesN::from_array(&s.e, &[0u8; 64]),
        );
        assert_eq!(res, Err(Ok(contract_error(AdapterError::MerchantNotAllowed))));
    }

    #[test]
    fn expired_intent_is_rejected() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let order_id = Bytes::from_slice(&s.e, b"ORDER-EXP");
        let nonce = BytesN::from_array(&s.e, &[6u8; 32]);
        let expiry = 1_000; // equals current ledger time
        let sig = sign_intent(&s, 1_0000000, expiry, &nonce, &order_id);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        let res = client.try_borrow_and_pay(
            &s.user,
            &s.merchant,
            &1_0000000,
            &order_id,
            &asset,
            &0,
            &expiry,
            &nonce,
            &sig,
        );
        assert_eq!(res, Err(Ok(contract_error(AdapterError::IntentExpired))));
    }

    #[test]
    fn signature_for_different_amount_is_rejected() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let order_id = Bytes::from_slice(&s.e, b"ORDER-SIG");
        let nonce = BytesN::from_array(&s.e, &[7u8; 32]);
        let expiry = 2_000;
        let sig = sign_intent(&s, 1_0000000, expiry, &nonce, &order_id);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        let res = client.try_borrow_and_pay(
            &s.user,
            &s.merchant,
            &9_0000000,
            &order_id,
            &asset,
            &0,
            &expiry,
            &nonce,
            &sig,
        );
        // Host error from ed25519_verify (not our custom error).
        assert!(res.is_err());
    }

    #[test]
    fn merchant_can_self_register() {
        let s = setup();
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        let fresh = Address::generate(&s.e);
        assert!(!client.is_merchant(&fresh));
        client.register_merchant(&fresh);
        assert!(client.is_merchant(&fresh));
    }

    #[test]
    fn admin_can_revoke_self_registered_merchant() {
        let s = setup();
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        let fresh = Address::generate(&s.e);
        client.register_merchant(&fresh);
        assert!(client.is_merchant(&fresh));
        client.set_merchant(&fresh, &false);
        assert!(!client.is_merchant(&fresh));
    }

    #[test]
    fn paused_adapter_rejects_self_registration() {
        let s = setup();
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        let fresh = Address::generate(&s.e);
        client.set_paused(&true);
        let res = client.try_register_merchant(&fresh);
        assert_eq!(res, Err(Ok(contract_error(AdapterError::Paused))));
    }

    #[test]
    fn repay_and_withdraw_are_batched() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        client.repay_and_withdraw(&s.user, &5_0000000, &asset, &1_0000000);
        let last = MockPoolClient::new(&s.e, &s.pool).last();
        assert_eq!(last.requests.len(), 2);
        assert_eq!(last.requests.get(0).unwrap().request_type, REQUEST_REPAY);
        assert_eq!(last.requests.get(1).unwrap().request_type, REQUEST_WITHDRAW_COLLATERAL);
        assert_eq!(last.to, s.user);
    }

    #[test]
    fn paused_adapter_rejects_operations() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        client.set_paused(&true);
        let res = client.try_quick_borrow(&s.user, &asset, &0, &1_0000000);
        assert_eq!(res, Err(Ok(contract_error(AdapterError::Paused))));
    }

    #[test]
    fn zero_and_negative_amounts_are_rejected() {
        let s = setup();
        let asset = Address::generate(&s.e);
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        let res = client.try_quick_borrow(&s.user, &asset, &0, &0);
        assert_eq!(res, Err(Ok(contract_error(AdapterError::InvalidAmount))));
        let res = client.try_repay(&s.user, &-1);
        assert_eq!(res, Err(Ok(contract_error(AdapterError::InvalidAmount))));
    }

    #[test]
    fn intent_message_binds_adapter_and_network() {
        let s = setup();
        let order_id = Bytes::from_slice(&s.e, b"ORDER-1001");
        let nonce = BytesN::from_array(&s.e, &[3u8; 32]);
        let msg = build_intent_message(
            &s.e,
            &s.adapter,
            &s.user,
            &s.merchant,
            2_5000000,
            2_000,
            &nonce,
            &order_id,
        );
        // domain(18) + adapter(56) + '|' + network(32) + '|' + user(56) + '|'
        // + merchant(56) + '|' + i128(16) + u64(8) + nonce(32) + '|' + order(10)
        assert_eq!(msg.len(), 18 + 56 + 1 + 32 + 1 + 56 + 1 + 56 + 1 + 16 + 8 + 32 + 1 + 10);
    }

    #[test]
    fn order_reference_is_bound_to_merchant() {
        let s = setup();
        let client = ColxpndAdapterClient::new(&s.e, &s.adapter);
        let order_id = Bytes::from_slice(&s.e, b"ORDER-42");
        let other = Address::generate(&s.e);
        let h1 = client.order_hash(&s.merchant, &order_id);
        let h2 = client.order_hash(&other, &order_id);
        assert_ne!(h1, h2);
    }

    #[test]
    #[should_panic]
    fn config_requires_constructor() {
        let e = Env::default();
        let client = ColxpndAdapterClient::new(&e, &Address::generate(&e));
        client.get_config();
    }

    // Keep IntoVal imported for generated client testutils in some SDK builds.
    #[allow(dead_code)]
    fn _keep_import(v: i128) -> soroban_sdk::Val {
        v.into_val(&Env::default())
    }
}
