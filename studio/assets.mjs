import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
const copy = (from, to) => copyFileSync('node_modules/' + from, 'public/' + to)
const ta = '@huggingface/transformers/',
  bar = '@fontsource/barlow-condensed/',
  inter = '@fontsource-variable/inter/',
  aac = '@mediabunny/aac-encoder/'
copy(ta + 'dist/transformers.min.js', 'transformers.mjs')
for (const ext of ['mjs', 'wasm']) {
  const file = 'ort-wasm-simd-threaded.jsep.' + ext
  copy(ta + 'dist/' + file, file)
}
copy(bar + 'files/barlow-condensed-latin-800-italic.woff2', 'display.woff2')
copy(bar + 'files/barlow-condensed-latin-800-normal.woff2', 'strong.woff2')
copy(inter + 'files/inter-latin-wght-normal.woff2', 'text.woff2')
copy(bar + 'LICENSE', 'barlow-OFL.txt')
copy(inter + 'LICENSE', 'inter-OFL.txt')
copy(ta + 'LICENSE', 'transformers-LICENSE.txt')
copy('mediabunny/LICENSE', 'mediabunny-MPL.txt')
copy(aac + 'LICENSE', 'aac-MPL.txt')
copy(aac + 'licenses/ffmpeg/COPYING.LGPLv2.1', 'aac-license.txt')
copy(aac + 'licenses/ffmpeg/LICENSE.md', 'aac-FFmpeg.txt')
copy(aac + 'README.md', 'aac-source.txt')
copyFileSync(
  'node_modules/mediabunny/dist/bundles/mediabunny.min.mjs',
  'app/mediabunny.mjs',
)
const ext = readFileSync(
  'node_modules/' + aac + 'dist/bundles/mediabunny-aac-encoder.min.mjs',
  'utf8',
)
writeFileSync(
  'app/aac.mjs',
  ext.replaceAll('from"mediabunny"', 'from"./mediabunny.mjs"'),
)
