// increment-counter.mjs — interact with the deployed Counter inside the live
// EVM authorisation window: call increment() as a normal EVM transaction and
// read the count back. Run after `pnpm window open` and `pnpm deploy:testnet`.
// Usage: node --env-file=.env scripts/increment-counter.mjs
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const COUNTER = "0xF2B8b3DE7EA262D4256bFA467DF4bfBF69F60997";
const RPC = "https://evm-testnet.qore.host";
const abi = parseAbi(["function count() view returns (uint256)", "function increment()"]);

const chain = { id: 9800, name: "QoreChain Testnet", nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ account, chain, transport: http(RPC) });

console.log("counter:", COUNTER);
console.log("count before:", (await pub.readContract({ address: COUNTER, abi, functionName: "count" })).toString());
const hash = await wallet.writeContract({ address: COUNTER, abi, functionName: "increment" });
console.log("INCREMENT_TX_HASH:", hash);
const receipt = await pub.waitForTransactionReceipt({ hash });
console.log("receipt status:", receipt.status, "block:", receipt.blockNumber.toString());
console.log("count after:", (await pub.readContract({ address: COUNTER, abi, functionName: "count" })).toString());
