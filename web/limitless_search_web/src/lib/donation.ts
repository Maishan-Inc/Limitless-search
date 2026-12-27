// Recipients are fixed by the site. Token contracts are never supplied by a URL or wallet.
const evmRecipient = "0x82347473cbda908cBB2BDeF48E03Df2f10D7a9aD";
export type Asset = { symbol: string; decimals: number; contract?: string };
export type Network = {
  id: "ethereum" | "base" | "solana";
  name: string;
  logo: string;
  recipient: string;
  chainId?: string;
  explorer: string;
  assets: Asset[];
};

// Uniswap default token list (Ethereum and Base), Solana SPL token registry.
export const networks: Network[] = [
  { id: "ethereum", name: "Ethereum", logo: "/img/network-ethereum.png", chainId: "0x1", recipient: evmRecipient, explorer: "https://etherscan.io/tx/", assets: [
    { symbol: "ETH", decimals: 18 },
    { symbol: "USDC", decimals: 6, contract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
    { symbol: "USDT", decimals: 6, contract: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
    { symbol: "DAI", decimals: 18, contract: "0x6B175474E89094C44Da98b954EedeAC495271d0F" },
    { symbol: "WETH", decimals: 18, contract: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2" },
    { symbol: "WBTC", decimals: 8, contract: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599" },
  ] },
  { id: "solana", name: "Solana", logo: "/img/network-solana.svg", recipient: "6M83CC7fUjgtPyJoJP5bynf5HHpwzuPDMQ8osWLMReha", explorer: "https://solscan.io/tx/", assets: [
    { symbol: "SOL", decimals: 9 },
    { symbol: "USDC", decimals: 6, contract: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
    { symbol: "USDT", decimals: 6, contract: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" },
  ] },
  { id: "base", name: "Base", logo: "/img/network-base.svg", chainId: "0x2105", recipient: evmRecipient, explorer: "https://basescan.org/tx/", assets: [
    { symbol: "ETH", decimals: 18 },
    { symbol: "USDC", decimals: 6, contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
    { symbol: "DAI", decimals: 18, contract: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb" },
    { symbol: "WETH", decimals: 18, contract: "0x4200000000000000000000000000000000000006" },
    { symbol: "cbBTC", decimals: 8, contract: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf" },
  ] },
];

export function donationUnits(value: string, network: Network, asset: Asset) {
  if (!network.assets.includes(asset) || value.length > 80 || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > asset.decimals) return null;
  const units = BigInt(whole + fraction.padEnd(asset.decimals, "0"));
  const limit = BigInt(1) << BigInt(network.id === "solana" ? 64 : 256);
  return units > BigInt(0) && units < limit ? units : null;
}

export type Payment = { network: Network; asset: Asset; units: bigint };
export type DonationWallet = { name: string; send: (payment: Payment) => Promise<string> };
