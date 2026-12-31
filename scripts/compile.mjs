import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const solc = require('solc');

export function compile() {
  const input = {
    language: 'Solidity',
    sources: { 'Inked2026.sol': { content: readFileSync(new URL('../contracts/Inked2026.sol', import.meta.url), 'utf8') } },
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } } },
  };
  const out = JSON.parse(solc.compile(JSON.stringify(input), { import: (p) => ({ contents: readFileSync(require.resolve(p), 'utf8') }) }));
  const errors = (out.errors ?? []).filter((e) => e.severity === 'error');
  if (errors.length) throw new Error(errors.map((e) => e.formattedMessage).join('\n'));
  for (const w of out.errors ?? []) console.warn(w.formattedMessage);
  const c = out.contracts['Inked2026.sol'].Inked2026;
  return { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}`, size: c.evm.deployedBytecode.object.length / 2 };
}
