# Q-Day Hybrid Proof — Build Before Q-Day (Quantum Pass)

A small app that sends a **hybrid post-quantum transaction** on the QoreChain
testnet (`qorechain-diana`) and reads the chain's verdict back from the public
REST API: one transaction, signed twice — classically with secp256k1 and
post-quantum with **ML-DSA-87 (NIST FIPS 204)** — and verified on chain.

## What it does

1. Registers the account's ML-DSA-87 key on chain (one-time, with proof of
   possession), using the official `@qorechain/sdk` flow from the
   `create-qorechain-dapp` Hardhat kit.
2. Sends a hybrid-signed self-transfer (`scripts/link-send.ts`,
   `EthNativeSigner.bankSend` in hybrid sign mode) and opens the EVM
   authorisation window with a second hybrid-signed message
   (`pnpm window open`).
3. Deploys the kit's `Counter` contract inside that window
   (`pnpm deploy:testnet`), then calls `increment()` and reads the count
   before and after the confirmed EVM transaction.
4. Reads the hybrid transactions back from
   `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/<HASH>` and checks the
   proof: `code` 0, the `PQCHybridSignature` extension (a 4,627-byte ML-DSA-87
   signature next to the 64-byte secp256k1 one), and the
   `pqc_hybrid_verify` event with `status` = `verified`
   (`scripts/verify-hybrid.sh`).

## On-chain proof (testnet, qorechain-diana)

| Item | Value | Result |
| --- | --- | --- |
| Account (Cosmos) | `qor18nyd088tkanh6cfgwx602xrmqv2quctevk89ge` | |
| Account (EVM) | `0x3cC8d79cebB7677D612871B4F5187B03140E6179` | |
| PQC key registration tx | [`B595517D6B8E3996362AE0086EBDCA2166832BC0909ABFE842E652B56EB8AF5D`](evidence/B595517D6B8E3996362AE0086EBDCA2166832BC0909ABFE842E652B56EB8AF5D.json) | Code 0. Classical-only by design, with no hybrid verification event. |
| Hybrid proof transfer tx (registration link) | [`7BC0D6E7F8AD8804A782C7B202E1346A84070B63B0B062812ED80CF4CD8C5D26`](evidence/7BC0D6E7F8AD8804A782C7B202E1346A84070B63B0B062812ED80CF4CD8C5D26.json) | Memo `bbqd-link:HkIwOEQvBeOL`. `pqc_hybrid_verify` = `verified`. |
| Hybrid self-transfer tx (this run) | [`451E21753C6659F3D58987512B0DF1169686B7F5DF56DEBFC41ACDAE153BC5FE`](evidence/451E21753C6659F3D58987512B0DF1169686B7F5DF56DEBFC41ACDAE153BC5FE.json) | Memo `bbqd-link:HkIwOEQvBeOL`. `pqc_hybrid_verify` = `verified`. |
| EVM window open tx (hybrid) | [`6AB4BA1765D7A675366D3E0DABBFD10B87918F773DA6225D9B0335D60344DF8D`](evidence/6AB4BA1765D7A675366D3E0DABBFD10B87918F773DA6225D9B0335D60344DF8D.json) | `pqc_hybrid_verify` = `verified`. |
| Counter contract | `0xF2B8b3DE7EA262D4256bFA467DF4bfBF69F60997` | Deployed on EVM testnet (chain ID 9800). |
| Counter increment EVM tx | `0x251620b01d1e0eab839834d83bf2356c551e0c072be0cba8bb9dae607c9bf72d` | Successful at block 11088353. Count changed from 0 to 1. |

Switch to **Testnet** in the [QoreChain Explorer](https://explore.qore.network/)
and search by transaction hash. The hybrid transaction page shows the signature
security as quantum-safe, verified on chain, with ML-DSA-87 (FIPS 204).
The linked JSON files contain the saved REST responses.

## How it was built

- Scaffolded with the official kit, exactly as in Workshop 1 of the fest
  docs: `npx create-qorechain-dapp@latest qday-demo -t hardhat --network testnet --package-manager pnpm`
  (the generated project is this repository, structure unchanged).
- Solidity `Counter` contract from the kit, Hardhat 3 + viem toolbox,
  `@qorechain/sdk` / `@qorechain/evm` ^0.14.0.
- `scripts/link-send.ts` (added for this project): registers the ML-DSA-87
  key if needed, then sends the memo-carrying hybrid self-transfer.
- `scripts/verify-hybrid.sh` (added): fetches a transaction from the public
  REST endpoint and extracts the `pqc_hybrid_verify` event.
- `scripts/increment-counter.mjs` calls `increment()` on the deployed
  Counter and reads its state before and after the transaction.

Measured on 2026-12-01: `pnpm test` (2 passing), `pnpm build` (exit 0),
and `pnpm typecheck` (exit 0).

## Run it

Use Node.js 22 or later and pnpm. Create a throwaway testnet account as
described in the [scaffold reference](#kit-readme-scaffold-reference) and
fund it from the [testnet faucet](https://dashboard.qorechain.io/faucet).
Set `EXPECTED_ADDRESS` to your Cosmos address and `MEMO` to your chosen
memo in `scripts/link-send.ts`.

```sh
pnpm install
pnpm test
pnpm build
pnpm typecheck
pnpm window status
pnpm tsx --env-file=.env scripts/link-send.ts
pnpm window open
# Allow about 10 seconds for the window-open transaction to settle.
pnpm deploy:testnet
```

Verify the saved demo transaction using its hash. To verify your own run,
use the hybrid transaction hash printed by the send script.

```sh
bash scripts/verify-hybrid.sh 451E21753C6659F3D58987512B0DF1169686B7F5DF56DEBFC41ACDAE153BC5FE
```

For the increment demo, set `COUNTER` in `scripts/increment-counter.mjs` to
your deployed testnet contract address. With the funded deployer's
`PRIVATE_KEY` in your local `.env` and an active window, run
`node --env-file=.env scripts/increment-counter.mjs`.

Never commit `.env`, private keys or QRC1 recovery codes. This project uses a
throwaway testnet account only; test QOR has no value.

## Licence

Apache-2.0. See [LICENSE](LICENSE).

## Kit README (scaffold reference)

A [Hardhat 3](https://hardhat.org) project for the QoreChain EVM, using the
viem toolbox: a `Counter` contract, tests on Hardhat's simulated network, an
Ignition deploy module, and a small helper that opens the EVM authorisation
window your deployer needs.

| Network | EVM chain id | Hardhat network | RPC |
| --- | --- | --- | --- |
| Testnet (`qorechain-diana`) | 9800 | `qorechainTestnet` | `https://evm-testnet.qore.host` |
| Mainnet (`qorechain-vladi`) | 9801 | `qorechain` | `https://evm.qore.host` |

### Prerequisites

- Node.js 22 or later (Hardhat 3 requires it).
- A funded account on the network you deploy to.

### Setup

```sh
pnpm install
cp .env.example .env   # the scaffolder already did this
```

Put the deployer's key in `.env` (`PRIVATE_KEY`), or store it encrypted with
`npx hardhat keystore set PRIVATE_KEY`. Never commit `.env`.

### Build and test

```sh
pnpm build    # hardhat build
pnpm test     # hardhat test, on the simulated network
```

### Before you deploy: open an EVM window

QoreChain admits an EVM transaction only when the sender has:

1. a registered **ML-DSA-87** key, and
2. a live **EVM authorisation window**.

Both are set up on QoreChain's native lane. Registration uses a classical
signature and ML-DSA-87 proof of possession. Opening the window requires a
hybrid-signed message, so EVM spending requires prior authorisation from the
post-quantum key. A deploy from an account without both prerequisites is
refused, so do this first:

```sh
pnpm window status     # account, PQC key, window
pnpm window register   # once per account: registers its ML-DSA-87 key
pnpm window open       # opens a window: 600 blocks, 5 transactions
```

With `QORE_MNEMONIC` set, the helper derives the account and its ML-DSA-87 key
from the mnemonic. Otherwise it uses `PRIVATE_KEY` for the account and a PQC
recovery code, `QORE_PQC_RECOVERY_CODE`, for the ML-DSA-87 key; it stops with a
message if the code is missing. Create a code once and put it in `.env`:

```sh
pnpm window recovery-code   # prints a new QRC1 code (generatePqcRecoveryCode)
```

Keep a copy of the code apart from the private key and keep using the same
one: a different code gives the account a different ML-DSA-87 key. If the
account already has a key registered by another wallet, open the window from
that wallet instead. An account registered with this helper before SDK 0.13.0
has a different key registered; `pnpm window status` then shows
"registered, but NOT this key". Rotate it to the recovery-code key with
`rotatePqcKeyMsg` (MsgRotatePQCKey), loading the old key with
`unifiedAccountFromSeed(seed, { legacySeedDerivation: true })` (see the
`@qorechain/sdk` README).

- The window bounds blocks, EVM transactions, and the total they may spend:
  value **plus** the maximum fee (gas limit x fee cap) of each transaction.
  `pnpm window open` sizes it for transactions of up to 3,000,000 gas at a
  250 gwei fee cap; set `QORE_WINDOW_MAX_UQOR` to choose the total yourself.
- `blocks` is a block count, not a duration.
- Opening a window **advances the account's nonce**. Open it first, then
  deploy. Hardhat Ignition waits for 5 confirmations of the account's last
  transaction, so give the window about 10 seconds to settle before
  `pnpm deploy:testnet`; otherwise it stops with HHE10402 and you run it again.
- Opening replaces any earlier window.

### Deploy

```sh
pnpm window open
pnpm deploy:testnet
# = hardhat ignition deploy ignition/modules/Counter.ts --network qorechainTestnet
```

Pass `--parameters` to Ignition to change the initial count.

Contract verification: Sourcify does not list chain ids 9800 and 9801 yet.

### Project layout

```
contracts/Counter.sol          the contract
test/Counter.ts                tests (node:test + viem)
ignition/modules/Counter.ts    the deploy module
scripts/window.ts              the EVM window helper (pnpm window)
hardhat.config.ts              compiler settings and the QoreChain networks
```
