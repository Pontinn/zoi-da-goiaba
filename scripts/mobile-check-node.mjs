// Pre-requisitos do build do viewer movel (Capacitor 9).
//
// Falha cedo com mensagem clara em vez de deixar o `cap sync`/Gradle quebrar
// la na frente. Variaveis de ambiente sao checadas por NOME (existe ou nao);
// os valores nunca sao impressos.
//
// Uso: `node scripts/mobile-check-node.mjs` (checa so o Node, para o bundle web)
//      `node scripts/mobile-check-node.mjs --android` (checa tambem JDK e SDK)
const MIN_NODE_MAJOR = 24
const ANDROID_ENV_NAMES = ['JAVA_HOME', 'ANDROID_HOME']

const problems = []

const nodeMajor = Number.parseInt(process.versions.node.split('.')[0], 10)
if (!Number.isFinite(nodeMajor) || nodeMajor < MIN_NODE_MAJOR) {
  problems.push(
    `Capacitor 9 exige Node ${MIN_NODE_MAJOR} ou mais novo (encontrado: ${process.versions.node}).`
  )
}

if (process.argv.includes('--android')) {
  for (const name of ANDROID_ENV_NAMES) {
    const value = process.env[name]
    if (typeof value !== 'string' || value.trim() === '') {
      problems.push(`Variavel de ambiente ${name} nao definida (necessaria para gerar o APK).`)
    }
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`[mobile-check] ${problem}`)
  process.exit(1)
}

console.log('[mobile-check] pre-requisitos ok')
