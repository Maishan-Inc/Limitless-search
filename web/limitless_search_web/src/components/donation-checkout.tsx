"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronRight, Copy, Wallet, X } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { getPublicCopy } from "@/lib/public-i18n";
import { donationUnits, networks, type DonationWallet } from "@/lib/donation";
import { donationCopy } from "@/lib/donation-copy";
import { watchWallets } from "@/lib/donation-wallets";
import { Select } from "./ui/select";
import "./donation-checkout.css";

const presets: Record<string, string[]> = {
  ETH: ["0.001", "0.005", "0.01"], SOL: ["0.01", "0.05", "0.1"], BTC: ["0.00005", "0.0001", "0.0005"],
};

export function DonationCheckout() {
  const { language, t } = useLanguage();
  const copy = donationCopy[language], ui = getPublicCopy(language);
  const [network, setNetwork] = useState(networks[0]);
  const [asset, setAsset] = useState(network.assets[0]);
  const [amount, setAmount] = useState("");
  const [copied, setCopied] = useState<"copied" | "manual">();
  const [review, setReview] = useState(false);
  const [wallets, setWallets] = useState<DonationWallet[]>([]);
  const [status, setStatus] = useState<"pending" | "failed" | "cancelled">();
  const [receipt, setReceipt] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const units = donationUnits(amount, network, asset);
  const busy = status === "pending";
  const choices = presets[asset.symbol.replace(/^W|^cb/, "")] ?? ["5", "10", "20"];

  useEffect(() => {
    if (review) return watchWallets(network.id, setWallets);
  }, [network.id, review]);

  function reset() {
    setAmount(""); setStatus(undefined); setCopied(undefined); setReceipt("");
  }
  async function send(wallet: DonationWallet) {
    if (!units || inFlight.current || receipt) return;
    inFlight.current = true;
    setStatus("pending");
    try {
      const hash = await wallet.send({ network, asset, units });
      setReceipt(network.explorer + hash);
      setStatus(undefined);
      dialog.current?.close();
    } catch (error) {
      setStatus((error as { code?: number } | null)?.code === 4001 ? "cancelled" : "failed");
    } finally { inFlight.current = false; }
  }
  const address = <div className="donation-address">
    <div>{copy.recipient}<button type="button" title={ui.copyAddress} aria-label={ui.copyAddress} onClick={async () => {
      try { await navigator.clipboard.writeText(network.recipient); setCopied("copied"); }
      catch { setCopied("manual"); }
    }}>{copied === "copied" ? <Check size={16} /> : <Copy size={16} />}</button></div>
    <code translate="no">{network.recipient}</code>
    <span role="status">{copied === "copied" ? ui.copiedAddress : copied && copy.manual}</span>
  </div>;

  return <div className="donation-checkout">
    <fieldset disabled={busy || !!receipt}>
      <legend>{copy.network}</legend>
      <div className="donation-networks">{networks.map(item => <button type="button" key={item.id} data-chain={item.id}
        aria-pressed={network === item} onClick={() => {
          if (network !== item) { reset(); setNetwork(item); setAsset(item.assets[0]); }
        }}><Image src={item.logo} alt="" width={18} height={18} unoptimized />{item.name}</button>)}</div>
      <div className="donation-amount">
        <label htmlFor="donation-value">{copy.amount}</label>
        <div><input id="donation-value" value={amount} inputMode="decimal" placeholder="0.00" autoComplete="off" maxLength={80}
          aria-invalid={!!amount && !units} aria-describedby="donation-validation" onChange={e => {
            setAmount(e.target.value); setStatus(undefined);
          }} />
          <Select aria-label={copy.currency} value={asset.symbol} onValueChange={symbol => {
            if (symbol !== asset.symbol) { reset(); setAsset(network.assets.find(a => a.symbol === symbol)!); }
          }}>{network.assets.map(a => <option key={a.symbol} value={a.symbol}>{a.symbol}</option>)}</Select>
        </div>
        <div className="donation-presets">{choices.map(n => <button type="button" key={n} aria-pressed={amount === n} onClick={() => {
          setAmount(n); setStatus(undefined);
        }}>{n}</button>)}</div>
      </div>
      <p id="donation-validation" role="status">{amount && !units && copy.invalid.replace("{n}", String(asset.decimals))}</p>
    </fieldset>
    {address}
    <p className="donation-note">{t.donate.networkOnly.replace("{network}", network.name + " Mainnet")}</p>
    {receipt ? <div className="donation-receipt" role="status"><p>{copy.sent}</p><a href={receipt} target="_blank" rel="noopener noreferrer">{copy.view}<ArrowUpRight size={16} /></a>
      <button type="button" onClick={reset}>{copy.again}</button></div> : <>
      <button className="donation-pay" type="button" disabled={!units} onClick={() => {
        setReview(true); dialog.current?.showModal();
      }}><Wallet size={19} />{busy ? copy.pending : copy.pay}</button>
      {!review && status && !busy && <p role="status">{copy[status]}</p>}
    </>}
    <dialog className="donation-review" aria-labelledby="donation-review-title" ref={dialog} onClose={() => { setReview(false); setWallets([]); }}>
      <div className="donation-review-title"><h3 id="donation-review-title">{copy.review}</h3><button type="button" aria-label={copy.close} onClick={() => dialog.current?.close()}><X size={20} /></button></div>
      <strong>{amount} {asset.symbol}</strong><p>{network.name} Mainnet</p>
      {address}
      <p>{copy.fee} {network.id === "solana" && asset.contract && copy.rent}</p>
      {wallets.length > 0 && <h4>{copy.choose}</h4>}
      {wallets.map((w, index) => <button className="donation-wallet" type="button" key={index} disabled={busy || !!receipt} onClick={() => send(w)}>
        <Wallet size={18} /><bdi>{w.name}</bdi><ChevronRight size={16} />
      </button>)}
      <p role="status">{status ? copy[status] : !wallets.length && copy.absent}</p>
    </dialog>
  </div>;
}
