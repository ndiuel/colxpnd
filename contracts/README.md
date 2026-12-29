# ColxpndAdapter — Soroban contract

Thin application-specific adapter over an existing **Blend v2** pool on Stellar testnet. It holds
no funds, contains no lending logic, oracle, liquidation engine, or custody, and never stores
private keys. Every state-changing operation builds Blend `Request` values and executes them
atomically through `Pool::submit(from, spender, to, requests)`.

- Source: `contracts/colxpnd-adapter/src/lib.rs`
- Crate / WASM name: `colxpnd_adapter`
- Soroban SDK: `30`
- Deployed testnet contract: `CBTMWD2MPOJFQB35OFT2C4EFVNT34OORV4PXGGWN2SVDMGAG2GHA4ILT`
  (WASM hash `8c075f494b6b20be60ebe6ce9d1b7f5a7618e4262443c51a38cf0ad0d0cdb95d`)
- Deployed WASM size: 9,190 bytes
- Self-registration entry point: `register_merchant(merchant)` (requires `merchant.require_auth()`)

> **Current deployment: testnet only.** Hosting COLXPND on Stellar mainnet is the eventual goal;
> a mainnet adapter deployment requires an independent audit and mainnet pool/USDC configuration
> first.

---

## Storage

| Storage | Key | Value | Purpose |
|---|---|---|---|
| Instance | `DataKey::Config` | `Config { admin, pool, usdc, attestor, paused }` | Adapter configuration |
| Persistent | `DataKey::Merchant(Address)` | `bool` | Registered merchant allow-list |
| Persistent | `DataKey::Settled(BytesN<32>)` | `bool` | Order hash already settled (replay/double-pay protection) |

TTL policy: `extend_ttl(threshold = 200_000, extend_to = 1_000_000)` ledgers (~11.5 days threshold,
~57.9 days extension) on the instance config and on each persistent merchant / settled-order entry
touched by a mutation. The constructor intentionally does not call `extend_ttl` (avoids a simulation
trap during deployment); the first admin mutation extends the instance TTL.

`attestor` is the raw 32-byte Ed25519 public key of the COLXPND intent signer (not a `G...` address).

---

## Interface

### Constructor

```rust
__constructor(e, admin: Address, pool: Address, usdc: Address, attestor: BytesN<32>)
```

Requires `admin.require_auth()`; stores `Config` with `paused = false`.

### Admin functions (require `config.admin.require_auth()`)

| Function | Description |
|---|---|
| `set_merchant(e, merchant: Address, allowed: bool)` | Register, override, or revoke a merchant wallet |
| `set_attestor(e, attestor: BytesN<32>)` | Rotate the intent attestor public key |
| `set_paused(e, paused: bool)` | Pause/unpause all user operations and merchant self-registration (views still work) |

### Merchant self-registration

| Function | Auth | Description |
|---|---|---|
| `register_merchant(e, merchant: Address)` | `merchant.require_auth()` | Adds the caller's own wallet to the merchant allow-list (idempotent), bumps TTLs, and emits `merchant_registered`. Rejected with `Paused` while the adapter is paused. |

Admin `set_merchant(merchant, false)` remains able to revoke any merchant, including one that
self-registered. The off-chain developer console builds this call for the connected wallet, and
activates the merchant in the database only after verifying the `merchant_registered` event in a
successful transaction whose source is that wallet.

### Views

| Function | Returns |
|---|---|
| `get_config(e)` | `Config` |
| `is_merchant(e, merchant)` | `bool` |
| `order_hash(e, merchant, order_id)` | `BytesN<32>` — SHA-256 of `"COLXPND_ORDER_V1|" + merchant + "|" + order_id` |
| `is_order_settled(e, order_hash)` | `bool` |

### User operations (require `user.require_auth()`, fail with `Paused` when paused)

| Function | Blend requests submitted (in order) | Funds destination |
|---|---|---|
| `quick_borrow(e, user, collateral_asset, collateral_amount, borrow_amount)` | optional `SupplyCollateral(collateral_asset, collateral_amount)`; `Borrow(usdc, borrow_amount)` | `to = user` |
| `borrow_and_pay(e, user, merchant, amount, order_id, collateral_asset, collateral_amount, expiry, nonce, signature)` | optional `SupplyCollateral(collateral_asset, collateral_amount)`; `Borrow(usdc, amount)` | `to = merchant` |
| `repay(e, user, amount)` | `Repay(usdc, amount)` | `to = user` |
| `withdraw_collateral(e, user, asset, amount)` | `WithdrawCollateral(asset, amount)` | `to = user` |
| `repay_and_withdraw(e, user, repay_amount, asset, withdraw_amount)` | `Repay(usdc, repay_amount)`; `WithdrawCollateral(asset, withdraw_amount)` | `to = user` |

Rules and validation:

- Blend v2 request type discriminants: supply collateral = 2, withdraw collateral = 3, borrow = 4,
  repay = 5.
- `borrow_amount`, `amount`, `repay_amount`, `withdraw_amount` must be `> 0`; `collateral_amount`
  must be `>= 0` (zero omits the supply request). Violations raise `InvalidAmount` (2).
- `order_id` must be 1–64 bytes (`InvalidOrderId`, 8).
- `expiry` must be strictly greater than the current ledger timestamp (`IntentExpired`, 4).
- `borrow_and_pay` requires `merchant` to be registered (`MerchantNotAllowed`, 3).
- The attestor signature must verify over the exact message below (`InvalidSignature`, 5).
- `(merchant, order_id)` maps to `order_hash`; a settled hash is rejected with
  `OrderAlreadySettled` (6).

---

## `borrow_and_pay` intent signature

The off-chain backend signs the exact byte string with the attestor Ed25519 key. The on-chain
builder is `build_intent_message`; the off-chain mirror is
`src/lib/stellar/intent.ts` (`INTENT_DOMAIN`, `buildIntentMessage`).

```
"COLXPND_INTENT_V2|"                18 bytes domain
+ adapter_address as StrKey         56 bytes (binds this deployment)
+ "|"                               1 byte
+ network_id                        32 bytes = SHA-256(network passphrase)
+ "|"                               1 byte
+ user as StrKey                    56 bytes
+ "|"                               1 byte
+ merchant as StrKey                56 bytes
+ "|"                               1 byte
+ amount (i128, 16 bytes, big-endian)
+ expiry (u64, 8 bytes, big-endian)
+ nonce (32 bytes)
+ "|"                               1 byte
+ order_id (1–64 raw bytes)
```

Verification uses `e.crypto().ed25519_verify(&config.attestor, &message, &signature)`.

Checks-effects-interactions: `borrow_and_pay` writes the `Settled(order_hash)` marker and bumps
TTLs **before** calling Blend `submit`. If the pool call reverts, the whole transaction reverts,
including the marker. Once the transaction succeeds, any replay of the same
`(merchant, order_id)` fails permanently.

Testnet network id: `SHA-256("Test SDF Network ; September 2015")`.

---

## Events

| Event | Topics | Data |
|---|---|---|
| `quick_borrow` | `("quick_borrow", user)` | `(collateral_asset, collateral_amount, borrow_amount)` |
| `borrow_pay` | `("borrow_pay", user, merchant)` | `(amount, order_hash, collateral_asset, collateral_amount, expiry)` |
| `repay` | `("repay", user)` | `amount` |
| `withdraw` | `("withdraw", user)` | `(asset, amount)` |
| `repay_withdraw` | `("repay_withdraw", user)` | `(repay_amount, asset, withdraw_amount)` |
| `merchant_registered` | `("merchant_registered", merchant)` | `true` |

The backend independently verifies these events (by contract id and exact fields) and, where
value moves, the matching USDC SAC `transfer` event before marking a transaction `success` or a
payment `paid`.

---

## Error codes

| Code | Variant | Meaning |
|---|---|---|
| 1 | `NotAuthorized` | Config missing / admin auth requirement |
| 2 | `InvalidAmount` | Non-positive amount, or negative collateral |
| 3 | `MerchantNotAllowed` | Merchant not registered on-chain |
| 4 | `IntentExpired` | `expiry <= ledger.timestamp()` |
| 5 | `InvalidSignature` | Attestor Ed25519 signature did not verify |
| 6 | `OrderAlreadySettled` | Order hash already used |
| 7 | `Paused` | Adapter paused |
| 8 | `InvalidOrderId` | Empty or >64-byte order id |
| 9 | `InvalidExpiry` | Reserved/invalid expiry |

---

## Build and test

Rust with the Soroban/WASM target is required for contract tests and builds. On Windows, use
WSL (Ubuntu) with `cargo` in `~/.cargo/bin`; on Linux/macOS, use your local Rust toolchain.

```bash
# From repo root (runs scripts/test-contracts.sh via bash; on Windows use WSL)
npm run test:contracts

# Or directly
cd contracts/colxpnd-adapter
cargo test
cargo build --target wasm32v1-none --release
```

The 16 unit tests cover config initialization, request construction for quick borrow (with and
without new collateral), borrow-and-pay settlement to merchant and settled marker, duplicate order
rejection, unregistered merchant rejection, merchant self-registration, admin revocation of a
self-registered merchant, paused-adapter registration rejection, expiry rejection, signature
rejection for a different amount, zero/negative amount rejection, batched repay/withdraw, pause
behavior, order hash merchant binding, and intent message adapter/network binding layout. Tests use
a mock Blend pool that records `submit` arguments and a real Ed25519 signing key.

---

## Deploy / initialize (testnet)

The deployed contract was built with `soroban-sdk 30` and deployed with the Stellar CLI. Testnet
identities used during the build live outside version control (`.secrets/`); create your own if
redeploying.

```bash
# Build optimized WASM
cargo build --target wasm32v1-none --release
# → target/wasm32v1-none/release/colxpnd_adapter.wasm

# Deploy (attestor is raw 32-byte hex, not a G... address)
stellar contract deploy \
  --wasm target/wasm32v1-none/release/colxpnd_adapter.wasm \
  --source <admin-identity> \
  --network testnet \
  -- \
  --admin <ADMIN_G_ADDRESS> \
  --pool CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF \
  --usdc CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU \
  --attestor <64-HEX-CHAR-ATTESTOR-PUBLIC-KEY>

# Option A: merchant wallet self-registers (requires the merchant's own signature)
stellar contract invoke \
  --id <DEPLOYED_ADAPTER_ID> \
  --source <merchant-identity> \
  --network testnet \
  -- register_merchant \
  --merchant GBG6KJAUXNKOQDTWYNUWOC7RQI24GBE2L2OQVTUGQVS66GQUVQHWND6S

# Option B: admin registers, overrides, or revokes a merchant
stellar contract invoke \
  --id <DEPLOYED_ADAPTER_ID> \
  --source <admin-identity> \
  --network testnet \
  -- set_merchant \
  --merchant GBG6KJAUXNKOQDTWYNUWOC7RQI24GBE2L2OQVTUGQVS66GQUVQHWND6S \
  --allowed true
```

Verify:

```bash
stellar contract invoke --id <DEPLOYED_ADAPTER_ID> --network testnet -- get_config
stellar contract invoke --id <DEPLOYED_ADAPTER_ID> --network testnet -- is_merchant \
  --merchant GBG6KJAUXNKOQDTWYNUWOC7RQI24GBE2L2OQVTUGQVS66GQUVQHWND6S
```

Then set `COLXPND_ADAPTER_ADDRESS` to the deployed contract id and point
`INTENT_SIGNER_SECRET` at the attestor key in `.env.local` / Railway variables.

### Current testnet deployment

| Parameter | Value |
|---|---|
| Adapter | `CBTMWD2MPOJFQB35OFT2C4EFVNT34OORV4PXGGWN2SVDMGAG2GHA4ILT` |
| WASM hash | `8c075f494b6b20be60ebe6ce9d1b7f5a7618e4262443c51a38cf0ad0d0cdb95d` |
| Admin | `GAOSKVBSITNPEWMZQ2KOXJBCBI7WPKC74R6RTSPXOTSWBZHJEAAMPFTK` |
| Pool | `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF` |
| USDC SAC | `CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU` |
| Attestor | `GBWGILTI4ZLUDEPMR2ZYVK5N6JAARPL5Y5ADPC5LALBAJMPX2HOMQKWD` |
| Registered merchant | `GBG6KJAUXNKOQDTWYNUWOC7RQI24GBE2L2OQVTUGQVS66GQUVQHWND6S` (self-registered on this deployment; tx `409c846c440e3a2097727169a1d2044a6873105bed6bb6e15efb8ea7ebab600d`) |
| Verified flows | Quick Borrow tx `e5e09d05…`; Borrow & Pay tx `162f6ce6…` (both `SUCCESS`, adapter + USDC events verified) |

See [`ARCHITECTURE.md`](../ARCHITECTURE.md) for the off-chain security model and
[`README.md`](../README.md) for local setup and Railway deployment.
