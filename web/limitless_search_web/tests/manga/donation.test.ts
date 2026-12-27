import { test } from "node:test";
import assert from "node:assert/strict";
import { getAddress, Interface } from "ethers";
import { PublicKey, SystemInstruction } from "@solana/web3.js";
import { decodeTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { donationUnits, networks } from "../../src/lib/donation";
import { sendEvm, type Provider } from "../../src/lib/donation-evm";
import { buildSolanaTransfer } from "../../src/lib/donation-solana";

const from = "0x1234567890123456789012345678901234567890";
const recipient = "0x82347473cbda908cBB2BDeF48E03Df2f10D7a9aD";
const owner = new PublicKey("6M83CC7fUjgtPyJoJP5bynf5HHpwzuPDMQ8osWLMReha");
const payer = new PublicKey("So11111111111111111111111111111111111111112");
const transfer = new Interface(["function transfer(address,uint256)"]);

for (const network of networks) for (const asset of network.assets) {
  test(`${network.name} ${asset.symbol} sends the exact amount to the configured recipient`, async () => {
    const units = donationUnits("1.234567", network, asset);
    assert.equal(units, BigInt(1234567) * BigInt(10) ** BigInt(asset.decimals - 6));
    const payment = { network, asset, units };
    if (network.id === "solana") {
      const tx = buildSolanaTransfer(payment, payer, PublicKey.default.toBase58());
      assert.equal(tx.feePayer?.toBase58(), payer.toBase58());
      if (!asset.contract) {
        assert.equal(tx.instructions.length, 1);
        const sol = SystemInstruction.decodeTransfer(tx.instructions[0]);
        assert.equal(sol.toPubkey.toBase58(), owner.toBase58());
        assert.equal(sol.lamports, units);
      } else {
        assert.equal(tx.instructions.length, 2);
        const mint = new PublicKey(asset.contract);
        const target = getAssociatedTokenAddressSync(mint, owner);
        const { data, keys } = decodeTransferCheckedInstruction(tx.instructions[1]);
        assert.ok(keys.destination.pubkey.equals(target));
        assert.ok(keys.source.pubkey.equals(getAssociatedTokenAddressSync(mint, payer)));
        assert.ok(keys.mint.pubkey.equals(mint));
        assert.equal(data.amount, units);
        assert.equal(data.decimals, asset.decimals);
      }
      return;
    }
    let chainId = "0x5", submitted = 0;
    const provider: Provider = { async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [from];
      if (method === "eth_chainId") return chainId;
      if (method === "wallet_switchEthereumChain") {
        chainId = network.id === "base" ? "0x2105" : "0x1";
        assert.deepEqual(params, [{ chainId }]);
        return;
      }
      assert.equal(method, "eth_sendTransaction");
      const tx = params?.[0] as Record<string, string>;
      if (asset.contract) {
        assert.equal(tx.to, getAddress(asset.contract));
        assert.equal(tx.value, undefined);
        const [to, value] = transfer.decodeFunctionData("transfer", tx.data);
        assert.equal(to, recipient);
        assert.equal(value, units);
      } else {
        assert.equal(tx.to, recipient);
        assert.equal(BigInt(tx.value), units);
        assert.equal(tx.data, undefined);
      }
      assert.equal(tx.chainId, chainId);
      assert.equal(tx.from, from);
      submitted++;
      return "0x" + "a".repeat(64);
    } };
    await sendEvm(provider, payment);
    assert.equal(submitted, 1);
  });
}

test("invalid amounts, overflow and cross-network assets are rejected", () => {
  const [eth, sol, base] = networks;
  for (const input of ["", "-1", "1e4", "1.1234567", "0", "0.00", "1,000", "9".repeat(79)]) {
    assert.equal(donationUnits(input, eth, eth.assets[1]), null);
  }
  assert.equal(donationUnits("18446744073.709551616", sol, sol.assets[0]), null);
  assert.equal(donationUnits("0.000000000000000001", eth, eth.assets[0]), BigInt(1));
  assert.equal(donationUnits("1", base, eth.assets[1]), null);
});

test("a failed chain switch or changed account never issues a send request", async () => {
  const network = networks[2];
  for (const changed of [true, false]) {
    const provider: Provider = { async request({ method }) {
      if (method === "eth_requestAccounts") return [from];
      if (method === "eth_chainId") return changed ? network.chainId : "0x1";
      if (method === "eth_accounts") return [changed ? recipient : from];
      assert.equal(method, "wallet_switchEthereumChain");
    } };
    await assert.rejects(sendEvm(provider, { network, asset: network.assets[0], units: BigInt(1) }), /^Error: network$/);
  }
});
