// AC-A24: nada de chave de assinatura nem senha versionada. Le a lista do
// proprio git (`git ls-files`), sem tocar em nada.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../..')
const SIGNING_VARS = [
  'ZOI_ANDROID_KEYSTORE_PATH',
  'ZOI_ANDROID_KEYSTORE_PASSWORD',
  'ZOI_ANDROID_KEY_ALIAS',
  'ZOI_ANDROID_KEY_PASSWORD'
]

function trackedFiles(): string[] {
  return execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0')
    .filter((path) => path.length > 0)
}

describe('varredura de segredos (AC-A24)', () => {
  it('nenhum keystore nem keystore.properties versionado', () => {
    const offenders = trackedFiles().filter((path) =>
      /(\.jks|\.keystore|(^|\/)keystore\.properties)$/i.test(path)
    )
    expect(offenders).toEqual([])
  })

  it('nenhuma das 4 variaveis de assinatura com valor atribuido em arquivo versionado', () => {
    // `NOME=valor` ou `NOME: valor` com valor literal; leitura por
    // `System.getenv('NOME')` e mencao em texto nao contam.
    const assignment = new RegExp(`\\b(${SIGNING_VARS.join('|')})\\s*[=:]\\s*['"]?[^\\s'"$%<{]`)
    const offenders: string[] = []
    for (const path of trackedFiles()) {
      if (path === 'tests/unit/secrets-scan.test.ts') continue
      let text: string
      try {
        text = readFileSync(join(ROOT, path), 'utf8')
      } catch {
        continue
      }
      if (text.includes('\0')) continue
      text.split(/\r?\n/).forEach((line, index) => {
        if (assignment.test(line)) offenders.push(`${path}:${index + 1}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
