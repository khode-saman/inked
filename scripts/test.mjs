// Runs the contract on a local chain and checks that it draws exactly what the site draws.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createPublicClient, createWalletClient, custom, toFunctionSelector } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { ink } from 'viem/chains';
import { compile } from './compile.mjs';
import { image, packDays, packLevels, tierOf } from '../lib/blot.ts';
import { blotDomain, blotTypes, forChain } from '../lib/nft.ts';

const hre = createRequire(import.meta.url)('hardhat');
const { abi, bytecode, size } = compile();
assert(size < 24576, `contract is ${size} bytes`);
const transport = custom(hre.network.provider);
const read = createPublicClient({ chain: ink, transport });
const wallet = createWalletClient({ chain: ink, transport });
const [owner, alice, bob] = await wallet.getAddresses();
const signer = privateKeyToAccount(generatePrivateKey());

const hash = await wallet.deployContract({ abi, bytecode, account: owner, args: [signer.address] });
const { contractAddress: address } = await read.waitForTransactionReceipt({ hash });
const c = { abi, address };
const sign = (who, s, by = signer) =>
  by.signTypedData({ domain: blotDomain(address), types: blotTypes, primaryType: 'Blot', message: { wallet: who, ...s } });
const mint = async (account, s, sig, value = 0n) => {
  const { request } = await read.simulateContract({ ...c, functionName: 'mint', args: [s, sig], account, value });
  return read.waitForTransactionReceipt({ hash: await wallet.writeContract(request) });
};
// The in-process chain reports custom errors by selector.
const fails = (p, name) => assert.rejects(p, (e) => (assert.match(String(e), new RegExp(toFunctionSelector(name))), true));

const rnd = (n) => Math.floor(Math.random() * n);
const make = (rank, total) => {
  const weeks = Array.from({ length: 52 }, () => (rnd(4) ? rnd(2 ** rnd(12)) : 0));
  return forChain({
    levels: packLevels(weeks),
    calendar: packDays(Array.from({ length: 365 }, () => rnd(5))),
    txs: rank === 1 ? 1 : rnd(3) ? rnd(3000) : 1000000 + rnd(9) * 1007,
    since: 1735603200 + rnd(1e7),
    activeDays: rank === 1 ? 1 : 1 + rnd(364),
    streak: 1 + rnd(60),
    activeWeeks: weeks.filter(Boolean).length,
    rank,
    total,
  });
};

// Same picture, including on either side of every tier boundary
for (const rank of [1, 999, 1000, 1001, 5000, 5001, 20000, 20001, 50000, 50001, 100000]) {
  const s = make(rank, 100000);
  const drawn = await read.readContract({ ...c, functionName: 'image', args: [s] });
  assert.equal(drawn, image({ ...s, txs: Number(s.txs) }));
}

const s = make(1234, 100000);
const sig = await sign(alice, s);
await fails(mint(bob, s, sig), 'BadSignature()'); // someone else's stats
await fails(mint(alice, { ...s, rank: 1 }, sig), 'BadSignature()'); // inflated rank
await fails(mint(alice, { ...s, calendar: [0n, ...s.calendar.slice(1)] }, sig), 'BadSignature()'); // altered days
await fails(mint(alice, s, await sign(alice, s, privateKeyToAccount(generatePrivateKey()))), 'BadSignature()');
await fails(mint(alice, s, sig, 1n), 'WrongPrice()');
const r = await mint(alice, s, sig);
await fails(mint(alice, s, sig), 'AlreadyMinted()');
assert.equal(await read.readContract({ ...c, functionName: 'ownerOf', args: [1n] }), alice);

const uri = await read.readContract({ ...c, functionName: 'tokenURI', args: [1n] });
console.log(`tokenURI: ${await read.estimateContractGas({ ...c, functionName: 'tokenURI', args: [1n], account: bob })} gas to read, ${uri.length} characters`);
const meta = JSON.parse(Buffer.from(uri.split(',')[1], 'base64').toString());
assert.deepEqual(meta.attributes.map((a) => a.value), [tierOf(1234, 100000).name, s.rank, Number(s.txs), s.activeDays, s.streak, s.activeWeeks, Number(s.since)]);
assert.equal(Buffer.from(meta.image.split(',')[1], 'base64').toString(), image({ ...s, txs: Number(s.txs) }));

await fails(read.simulateContract({ ...c, functionName: 'setPrice', args: [5n], account: bob }), 'OwnableUnauthorizedAccount(address)');
await wallet.writeContract({ ...c, functionName: 'setPrice', args: [5n], account: owner });
const s2 = make(7, 100000);
await fails(mint(bob, s2, await sign(bob, s2)), 'WrongPrice()');
await mint(bob, s2, await sign(bob, s2), 5n);
await fails(read.simulateContract({ ...c, functionName: 'withdraw', args: [bob], account: bob }), 'OwnableUnauthorizedAccount(address)');
await wallet.writeContract({ ...c, functionName: 'withdraw', args: ['0x000000000000000000000000000000000000bEEF'], account: owner });
assert.equal(await read.getBalance({ address: '0x000000000000000000000000000000000000bEEF' }), 5n);

if (process.env.SAVE_SVG) (await import('node:fs')).writeFileSync(process.env.SAVE_SVG, image({ ...s, txs: Number(s.txs) }));
console.log(`All passed. Contract ${size} bytes, one mint uses ${r.gasUsed} gas.`);
process.exit(0);
