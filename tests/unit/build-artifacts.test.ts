// Artefatos de build (Feature 13.2): roda depois dos builds; a parte que le
// `out/renderer` e pulada quando o build do PC nao existe.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../..')
const OUT_RENDERER = join(ROOT, 'out/renderer')

function listFiles(dir: string): string[] {
  const files: string[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) files.push(...listFiles(path))
    else files.push(path)
  }
  return files
}

describe('artefatos de build', () => {
  it.skipIf(!existsSync(OUT_RENDERER))('out/renderer (bundle do PC) nao contem Capacitor', () => {
    const offenders = listFiles(OUT_RENDERER).filter((file) =>
      readFileSync(file, 'latin1').toLowerCase().includes('capacitor')
    )
    expect(offenders).toEqual([])
  })

  it('android/app/build.gradle le a versao do package.json da raiz', () => {
    const gradle = readFileSync(join(ROOT, 'android/app/build.gradle'), 'utf8')
    expect(gradle).toMatch(/JsonSlurper\(\)\.parse\(file\('\.\.\/\.\.\/package\.json'\)\)/)
    expect(gradle).toMatch(/versionName zoiPackage\.version/)
  })
})
