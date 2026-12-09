import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const config = JSON.parse(read('apps/desktop/src-tauri/tauri.conf.json'))
test('MDMaster is the product shown by each platform and desktop translation', () => {
  assert.equal(config.productName, 'MDMaster')
  assert.match(read('apps/desktop/index.html'), /<title>MDMaster<\/title>/)
  assert.match(read('apps/android/src/main/AndroidManifest.xml'), /android:label="MDMaster"/)
  assert.match(read('apps/ios/Info.plist'), /<key>CFBundleDisplayName<\/key>\s*<string>MDMaster<\/string>/)
  for (const locale of ['en', 'es', 'fr-FR', 'ja', 'zh-CN']) {
    assert.equal(JSON.parse(read('locales/' + locale + '.json')).app_name, config.productName)
  }
})
test('the rename does not orphan deep links, preferences or Markdown associations', () => {
  assert.equal(config.identifier, 'com.supersynergy.mdviewy')
  assert.ok(config.plugins['deep-link'].desktop.schemes.includes('mdviewy'))
  assert.ok(config.plugins['deep-link'].desktop.schemes.includes('mdmaster'))
  assert.match(read('apps/desktop/src-tauri/src/app/conf.rs'), /"mdviewy\.conf\.json"/)
  const suffixes = config.bundle.fileAssociations.flatMap(a => a.ext.map(e => e.replace(/^\./, '')))
  for (const suffix of ['md', 'markdown', 'mdown', 'mkdn', 'mkd']) assert.ok(suffixes.includes(suffix))
})
