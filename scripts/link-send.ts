/**
 * link-send.ts - Build Before Q-Day registration proof transfer.
 *
 * Sends a 1 uqor self-transfer on the QoreChain testnet (qorechain-diana)
 * carrying the registration link memo, using the official kit's SDK path
 * (EthNativeSigner.bankSend, which forwards `memo` into the TxBody).
 *
 * If the account's ML-DSA-87 key is not registered yet, it first performs
 * the kit's bootstrap registration (the same flow as `pnpm window register`:
 * MsgRegisterPQCKey signed classically), then sends hybrid.
 *
 * Usage: pnpm tsx --env-file=.env scripts/link-send.ts
 * (run via the package's tsx, same as `pnpm window`)
 */
import { StargateClient } from "@cosmjs/stargate";
import {
  EthNativeSigner,
  buildRegisterPqcKeyMsg,
  deriveUnifiedAccount,
  fetchPqcStatus,
  isRegisteredPqcKey,
  isValidRecoveryCode,
  signProofOfPossession,
  unifiedAccountFromSeed,
  type UnifiedAccount,
} from "@qorechain/sdk";

const CHAIN_ID = "qorechain-diana";
const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EXPECTED_ADDRESS = "qor18nyd088tkanh6cfgwx602xrmqv2quctevk89ge";
const MEMO = "bbqd-link:HkIwOEQvBeOL";
const AMOUNT = [{ denom: "uqor", amount: "1" }];
/** Same native-lane fee as scripts/window.ts (hybrid txs are large). */
const FEE = { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" };

async function account(): Promise<UnifiedAccount> {
  const mnemonic = process.env.QORE_MNEMONIC?.trim();
  if (mnemonic) return deriveUnifiedAccount(mnemonic, 0);
  const key = process.env.PRIVATE_KEY?.trim();
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("Set QORE_MNEMONIC, or PRIVATE_KEY as 0x followed by 64 hex characters, in .env");
  }
  const recoveryCode = process.env.QORE_PQC_RECOVERY_CODE?.trim();
  if (!recoveryCode) throw new Error("Set QORE_PQC_RECOVERY_CODE in .env");
  if (!isValidRecoveryCode(recoveryCode)) throw new Error("QORE_PQC_RECOVERY_CODE is not a valid QRC1 recovery code");
  return unifiedAccountFromSeed(Uint8Array.from(Buffer.from(key.slice(2), "hex")), { recoveryCode });
}

async function accountSequence(address: string): Promise<{ accountNumber: bigint; sequence: bigint }> {
  const res = await fetch(`${REST}/cosmos/auth/v1beta1/accounts/${address}`);
  if (res.status === 404) throw new Error(`${address} does not exist on chain yet: send it some QOR first`);
  if (!res.ok) throw new Error(`account query failed: HTTP ${res.status}`);
  const body = (await res.json()) as { account?: Record<string, unknown> };
  const acc = (body.account?.base_account ?? body.account ?? {}) as Record<string, string>;
  return { accountNumber: BigInt(acc.account_number ?? "0"), sequence: BigInt(acc.sequence ?? "0") };
}

async function balanceUqor(address: string): Promise<bigint> {
  const res = await fetch(`${REST}/cosmos/bank/v1beta1/balances/${address}`);
  if (!res.ok) throw new Error(`balance query failed: HTTP ${res.status}`);
  const body = (await res.json()) as { balances?: { denom: string; amount: string }[] };
  const entry = (body.balances ?? []).find((b) => b.denom === "uqor");
  return BigInt(entry?.amount ?? "0");
}

type Messages = Parameters<EthNativeSigner["sign"]>[0]["messages"];

async function broadcast(acc: UnifiedAccount, mode: "hybrid" | "classical", messages: Messages, memo?: string): Promise<string> {
  const { accountNumber, sequence } = await accountSequence(acc.cosmos);
  const signer = new EthNativeSigner(acc, { signMode: mode, rest: REST });
  const transport = await StargateClient.connect(RPC);
  try {
    const res = await signer.signAndBroadcast(transport, {
      chainId: CHAIN_ID,
      accountNumber,
      sequence,
      fee: FEE,
      messages,
      memo,
    });
    if (res.code !== 0) throw new Error(`broadcast failed with code ${res.code}: ${res.rawLog ?? ""}`);
    return res.transactionHash;
  } finally {
    transport.disconnect();
  }
}

async function main(): Promise<void> {
  const acc = await account();
  if (acc.cosmos !== EXPECTED_ADDRESS) {
    throw new Error(`derived address ${acc.cosmos} does not match expected ${EXPECTED_ADDRESS}; aborting`);
  }
  console.log(`account: ${acc.cosmos}`);

  const bal = await balanceUqor(acc.cosmos);
  console.log(`balance: ${bal} uqor`);
  if (bal < 300_000n) throw new Error("balance too low for registration + send fees; faucet funds not confirmed");

  // Step 1: register the ML-DSA-87 key if needed (kit bootstrap flow).
  const pqc = await fetchPqcStatus({ rest: REST, address: acc.cosmos });
  if (!pqc.registered) {
    const proofOfPossession = signProofOfPossession({ chainId: CHAIN_ID, account: acc.cosmos, keypair: acc.pqc });
    const msg = buildRegisterPqcKeyMsg(acc.cosmos, { pqcKeypair: acc.pqc, proofOfPossession });
    const hash = await broadcast(acc, "classical", [msg]);
    console.log(`REGISTER_TX_HASH: ${hash}`);
  } else {
    const mine = isRegisteredPqcKey(pqc, acc.pqc.publicKey);
    if (mine === false) throw new Error("a different PQC key is registered for this account; aborting");
    console.log("PQC key already registered; skipping registration.");
  }

  // Step 2: the proof self-transfer, 1 uqor, with the link memo (hybrid).
  const { accountNumber, sequence } = await accountSequence(acc.cosmos);
  const signer = new EthNativeSigner(acc, { signMode: "hybrid", rest: REST });
  const transport = await StargateClient.connect(RPC);
  try {
    const res = await signer.bankSend(transport, acc.cosmos, AMOUNT, {
      chainId: CHAIN_ID,
      accountNumber,
      sequence,
      fee: FEE,
      memo: MEMO,
    });
    if (res.code !== 0) throw new Error(`bank send failed with code ${res.code}`);
    console.log(`SEND_TX_HASH: ${res.transactionHash}`);
  } finally {
    transport.disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
