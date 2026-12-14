// Roda so a sonda de portas (`tests/e2e/net-leak.spec.ts`, criterio D19).
//
// Os cenarios levam dezenas de minutos, por isso ficam fora do `test:e2e` de
// sempre e so ligam com `ZOI_E2E_LEAK=1`. Wrapper em Node pelo mesmo motivo do
// `e2e-watchme.mjs`: variavel de ambiente inline muda de sintaxe entre cmd e sh.
import { spawn } from 'node:child_process'

const child = spawn('npx', ['playwright', 'test', 'net-leak', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, ZOI_E2E_LEAK: '1' }
})

child.on('exit', (code) => process.exit(code ?? 1))
