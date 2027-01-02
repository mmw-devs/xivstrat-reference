import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildIconsBundle } from '../../../scripts/build-icons.ts'

test('buildIconsBundle 能生成可复现的图床产物与 manifest，并能检出篡改与多余文件', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xivstrat-icons-bundle-'))
  try {
    const buildResult = buildIconsBundle({ outDir: tmpDir })
    assert.equal(buildResult.ok, true)
    assert.ok(buildResult.manifest.fileCount >= 134)
    assert.ok(fs.existsSync(path.join(tmpDir, 'manifest.json')))
    assert.ok(fs.existsSync(path.join(tmpDir, 'files')))

    const checkOk = buildIconsBundle({ outDir: tmpDir, check: true })
    assert.equal(checkOk.ok, true)
    assert.deepEqual(checkOk.errors, [])

    const firstFile = buildResult.manifest.files[0]
    assert.ok(firstFile)
    const targetFile = path.join(tmpDir, 'files', firstFile.path)
    const original = fs.readFileSync(targetFile)

    fs.writeFileSync(targetFile, Buffer.from('tampered'))
    const checkTampered = buildIconsBundle({ outDir: tmpDir, check: true })
    assert.equal(checkTampered.ok, false)
    assert.ok(checkTampered.errors.some((err) => err.includes(firstFile.path)))

    fs.writeFileSync(targetFile, original)
    const extraFile = path.join(tmpDir, 'files', 'extra-stale.webp')
    fs.writeFileSync(extraFile, 'stale')
    const checkExtra = buildIconsBundle({ outDir: tmpDir, check: true })
    assert.equal(checkExtra.ok, false)
    assert.ok(checkExtra.errors.some((err) => err.includes('extra-stale.webp')))
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
