import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const svg = readFileSync(join(root, '..', 'assets', 'icon.svg'), 'utf-8')

mkdirSync(join(root, 'build'), { recursive: true })

for (const size of [256, 512]) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()
  const name = size === 512 ? 'icon.png' : `icon-${size}.png`
  writeFileSync(join(root, 'build', name), png)
  console.log(`build/${name} (${size}x${size}, ${png.length} bytes)`)
}
