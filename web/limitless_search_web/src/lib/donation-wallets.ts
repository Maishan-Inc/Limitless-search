import { getWallets } from "@wallet-standard/app";
import type { DonationWallet, Network } from "./donation";
import type { Provider } from "./donation-evm";
import type { LegacySolana } from "./donation-solana";

type Injected = Window & {
  ethereum?: Provider;
  solana?: LegacySolana;
  phantom?: { solana?: LegacySolana };
  solflare?: LegacySolana;
  okxwallet?: { solana?: LegacySolana };
};

// Discovery only. No account or signing requests until a wallet is selected.
export function watchWallets(id: Network["id"], update: (wallets: DonationWallet[]) => void) {
  const injected = window as Injected;
  if (id === "solana") {
    const adapter = import("./donation-solana");
    void adapter.catch(() => {}); // The checkout reports load failures on payment.
    const registry = getWallets();
    const refresh = () => {
      const available: DonationWallet[] = [];
      for (const w of registry.get()) {
        if (w.chains.includes("solana:mainnet") && w.features["standard:connect"] && w.features["solana:signAndSendTransaction"]) {
          available.push({ name: w.name, send: async payment => (await adapter).sendSolana(w, payment) });
        }
      }
      const seen = new Set<LegacySolana>();
      const add = (name: string, w?: LegacySolana) => {
        if (!w || seen.has(w) || typeof w.signAndSendTransaction !== "function" || typeof w.connect !== "function") return;
        seen.add(w);
        if (!available.some(a => a.name === name)) available.push({ name, send: async payment => (await adapter).sendSolana(w, payment) });
      };
      add("Phantom", injected.phantom?.solana);
      add("Solflare", injected.solflare);
      add("OKX Wallet", injected.okxwallet?.solana);
      if (!available.length) add("Solana Wallet", injected.solana);
      update(available);
    };
    const off = [registry.on("register", refresh), registry.on("unregister", refresh)];
    refresh();
    return () => off.forEach(unsubscribe => unsubscribe());
  }
  const adapter = import("./donation-evm");
  void adapter.catch(() => {});
  const announced = new Map<Provider, string>();
  const refresh = () => {
    const providers = new Map(announced);
    const fallback = injected.ethereum;
    for (const w of fallback?.providers ?? (fallback && !announced.size ? [fallback] : [])) {
      if (!providers.has(w) && typeof w.request === "function") providers.set(w,
        w.isRabby ? "Rabby" : w.isCoinbaseWallet ? "Coinbase Wallet" : w.isMetaMask ? "MetaMask" : "EVM Wallet");
    }
    update(Array.from(providers, ([w, name]) => ({ name, send: async payment => (await adapter).sendEvm(w, payment) })));
  };
  const announce = (event: Event) => {
    const detail = (event as CustomEvent<{ provider: Provider; info: { name: string } }>).detail;
    if (typeof detail?.provider?.request !== "function" || typeof detail.info?.name !== "string") return;
    announced.set(detail.provider, detail.info.name.slice(0, 60));
    refresh();
  };
  window.addEventListener("eip6963:announceProvider", announce);
  window.addEventListener("ethereum#initialized", refresh);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  refresh();
  return () => {
    window.removeEventListener("eip6963:announceProvider", announce);
    window.removeEventListener("ethereum#initialized", refresh);
  };
}
