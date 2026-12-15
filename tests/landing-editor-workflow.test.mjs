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

test('landing editor exposes every narrative block and manages repeatable tiles', async () => {
  const page = await source('../components/LandingPage.vue')
  const editor = await source('../composables/useLandingEditor.ts')
  const css = await source('../assets/css/main.css')
  const landingCss = await source('../assets/css/legacy-landing.css')

  for (const key of [
    'content.about.eyebrow',
    'content.about.bodySupplement',
    'content.about.quote',
    'content.features.subtitle',
    'content.broadcasts.title',
    'content.broadcasts.subtitle',
    'content.miracles.title',
    'content.miracles.subtitle',
    'content.community.eyebrow',
    'content.spiritual.supplement',
    'content.cta.reference',
    'content.contacts.eyebrow',
    'content.footer.tagline',
  ]) assert.ok(page.includes(`data-editor-key="${key}"`), `missing editable text: ${key}`)

  assert.match(page, /data-editor-key="`content\.features\.items\.\$\{item\.id\}\.icon`"/)
  assert.match(page, /data-editor-key="`content\.community\.items\.\$\{item\.id\}\.body`"/)
  assert.match(page, /@click="addTile\('features'\)"/)
  assert.match(page, /@click="addTile\('community'\)"/)
  assert.match(page, /@click="removeTile\('features', item\.id\)"/)
  assert.match(editor, /const setContentItems =/)
  assert.match(page, /<Transition name="editor-toolbar-slide">/)
  assert.match(page, /<Transition name="editor-handle-slide">/)
  assert.match(css, /\.editor-toolbar-handle \{[^}]*top: 50%;[^}]*right: 0;/)
  assert.match(css, /\.editor-toolbar-slide-leave-to \{[^}]*translateX\(calc\(100% \+ 36px\)\)/)
  assert.match(css, /\.editor-handle-slide-enter-from[^}]*translate\(100%, -50%\)/)
  assert.match(landingCss, /\.cms-tile-add \{/)
})

test('landing media editor uses the blue interface and supports emoji icons from a left panel', async () => {
  const pageEditor = [
    await source('../components/landing/LandingInlineEditor.vue'),
    await source('../components/landing/LandingTextActions.vue'),
    await source('../shared/landing/image-controls.ts'),
  ].join('\n')
  const editor = await source('../composables/useLandingEditor.ts')
  const css = await source('../assets/css/main.css')
  const landingCss = await source('../assets/css/legacy-landing.css')

  assert.match(pageEditor, /const emojiOptions = \[/)
  assert.match(pageEditor, /aria-label="Поставить эмодзи"/)
  assert.match(pageEditor, /aria-label="Загрузить изображение"/)
  assert.match(pageEditor, /document\.body\.append\(controls\)/)
  assert.match(pageEditor, /editor\.setItemEmoji\(binding\.key, binding\.pendingEmoji\)/)
  assert.match(editor, /const setItemEmoji =/)
  assert.match(editor, /iconAssetId: null/)
  assert.match(css, /\.inline-image-actions \{[^}]*position: fixed;[^}]*left: 18px;/)
  assert.match(css, /\.inline-text-actions \{[^}]*top: 50% !important;[^}]*left: 18px !important;[^}]*flex-direction: column;/)
  assert.match(css, /\.inline-image-actions \.inline-action-menu, \.inline-text-actions \.inline-action-menu \{[^}]*flex-direction: column;/)
  assert.match(css, /\.editor-toolbar \{[^}]*--editor-blue: #465d9d;[^}]*background: rgba\(255, 255, 255, \.98\);/)
  assert.doesNotMatch(css, /:root\[data-theme='warm'\] \.inline-image-actions/)
  assert.match(landingCss, /\.feature-icon > span \{[^}]*width: 30px;[^}]*height: 30px;/)
  assert.match(landingCss, /\.community-card-icon > span \{[^}]*width: 44px;[^}]*height: 44px;/)
})
