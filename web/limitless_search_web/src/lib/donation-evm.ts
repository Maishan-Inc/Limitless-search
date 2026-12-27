import { getAddress, Interface, toQuantity } from "ethers";
import type { Payment } from "./donation";

export type Provider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  providers?: Provider[];
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isRabby?: boolean;
};

const token = new Interface(["function transfer(address recipient,uint256 amount) returns (bool)"]);

export async function sendEvm(provider: Provider, { network, asset, units }: Payment) {
  if (!network.chainId || !network.assets.includes(asset)) throw Error("network");
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  if (!Array.isArray(accounts) || !accounts[0]) throw Error("account");
  const from = getAddress(accounts[0]);
  const chain = () => provider.request({ method: "eth_chainId" });
  if (await chain() !== network.chainId) {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: network.chainId }] });
  }
  const active = await provider.request({ method: "eth_accounts" });
  if (!Array.isArray(active) || !active[0] || getAddress(active[0]) !== from || await chain() !== network.chainId) throw Error("network");
  const tx = asset.contract ? {
    to: getAddress(asset.contract), data: token.encodeFunctionData("transfer", [network.recipient, units]),
  } : { to: getAddress(network.recipient), value: toQuantity(units) };
  const hash = await provider.request({ method: "eth_sendTransaction", params: [{ ...tx, from, chainId: network.chainId }] });
  if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash)) throw Error("receipt");
  return hash;
}
