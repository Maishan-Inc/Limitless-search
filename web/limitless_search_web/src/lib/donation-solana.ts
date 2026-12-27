import { Connection, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import bs58 from "bs58";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import type { Payment } from "./donation";

export type LegacySolana = {
  connect(): Promise<{ publicKey: PublicKey }>;
  signAndSendTransaction(tx: Transaction): Promise<{ signature: string }>;
};
const chain = "solana:mainnet";
type Connect = { connect(): Promise<{ accounts: WalletAccount[] }> };
type Send = { signAndSendTransaction(input: { account: WalletAccount; chain: typeof chain; transaction: Uint8Array }): Promise<{ signature: Uint8Array }[]> };

export function buildSolanaTransfer({ network, asset, units }: Payment, payer: PublicKey, recentBlockhash: string) {
  if (network.id !== "solana" || !network.assets.includes(asset)) throw Error("network");
  const receiver = new PublicKey(network.recipient);
  const tx = new Transaction({ feePayer: payer, recentBlockhash });
  if (!asset.contract) return tx.add(SystemProgram.transfer({ fromPubkey: payer, toPubkey: receiver, lamports: units }));
  const mint = new PublicKey(asset.contract);
  const source = getAssociatedTokenAddressSync(mint, payer);
  const target = getAssociatedTokenAddressSync(mint, receiver);
  return tx.add(createAssociatedTokenAccountIdempotentInstruction(payer, target, receiver, mint),
    createTransferCheckedInstruction(source, mint, target, payer, units, asset.decimals));
}

export async function sendSolana(wallet: Wallet | LegacySolana, payment: Payment) {
  const standard = "features" in wallet;
  const account = standard ? (await (wallet.features["standard:connect"] as Connect).connect()).accounts.find(a =>
    a.chains.includes(chain) && a.features.includes("solana:signAndSendTransaction")) : undefined;
  if (standard && !account) throw Error("network");
  const payer = new PublicKey(standard ? account!.address : (await wallet.connect()).publicKey.toString());
  const rpc = new Connection(process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://solana-rpc.publicnode.com", {
    commitment: "confirmed", disableRetryOnRateLimit: true,
    fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(12000) }),
  });
  const [genesis, { blockhash }] = await Promise.all([rpc.getGenesisHash(), rpc.getLatestBlockhash()]);
  if (genesis !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") throw Error("network");
  const tx = buildSolanaTransfer(payment, payer, blockhash);
  const signature = standard ? bs58.encode((await (wallet.features["solana:signAndSendTransaction"] as Send).signAndSendTransaction({
    account: account!, chain, transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
  }))[0].signature) : (await wallet.signAndSendTransaction(tx)).signature;
  if (bs58.decode(signature).length !== 64) throw Error("receipt");
  return signature;
}
