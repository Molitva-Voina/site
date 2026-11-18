import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = async path => await readFile(new URL(path, import.meta.url), 'utf8')

test('saving a landing edit updates a draft without publishing it', async () => {
  const api = await source('../shared/api/cms.ts')
  const editor = await source('../composables/useLandingEditor.ts')

  assert.match(api, /export const saveLandingDraft/)
  assert.match(api, /page-revisions\/\$\{revision\.id\}`[^]*method: 'PATCH'/)
  assert.doesNotMatch(api, /export const publishLandingUpdate/)
  assert.match(editor, /saveLandingDraft\(auth\.accessToken\.value, revision\.value, desiredContent\)/)
})

test('publishing follows the review workflow explicitly', async () => {
  const api = await source('../shared/api/cms.ts')
  const editor = await source('../composables/useLandingEditor.ts')

  assert.match(api, /page-revisions\/\$\{revisionId\}\/submit/)
  assert.match(api, /page-revisions\/\$\{revisionId\}\/publish/)
  assert.match(editor, /submitLandingRevision\(auth\.accessToken\.value, current\.id\)/)
  assert.match(editor, /publishLandingRevision\(auth\.accessToken\.value, current\.id\)/)
})

test('public CMS bootstrap runs during SSR and the page consumes the complete fixed content schema', async () => {
  const editor = await source('../composables/useLandingEditor.ts')
  const page = await source('../components/LandingPage.vue')

  assert.doesNotMatch(editor, /bootstrap[^]*import\.meta\.server\) return/)
  assert.match(page, /await landingEditor\.bootstrap\(\)/)
  for (const binding of [
    "cmsLinks('header', 'navigation')",
    "cmsLinks('hero', 'actions')",
    "cmsFeatures('features')",
    "cmsFeatures('community')",
    "cmsLinks('community', 'actions')",
    "cmsFeatures('spiritual')",
    "cmsLinks('cta', 'actions')",
    "cmsBoolean('contacts', 'showContactChannels', true)",
    "cmsLinks('footer', 'navigation')",
    "sectionAssetUrl('header', 'logoAssetId')",
    "sectionAssetUrl('about', 'imageAssetId')",
    "sectionAssetUrl('community', 'imageAssetId')",
    "sectionAssetUrl('cta', 'backgroundAssetId')",
  ]) assert.ok(page.includes(binding), `missing CMS binding: ${binding}`)
})
