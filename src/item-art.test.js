import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { HOME_PERKS, KID_PERKS } from './home-perk.js'
import { itemArtUrl } from './item-art.js'

const ITEMS = [
  ['extra_baseballs', 'extra-baseballs.png'],
  ['ice_pops', 'ice-pops.png'],
  ['borrowed_gloves', 'borrowed-gloves.png'],
  ['tarp_and_chalk', 'tarp-and-chalk.png'],
  ['metal_bat', 'metal-bat.png'],
  ['short_fence', 'short-fence.png'],
  ['fast_grass', 'fast-grass.png'],
  ['loud_block', 'loud-block.png'],
  ['high_sun', 'high-sun.png'],
  ['familiar_mound', 'familiar-mound.png'],
  ['moms_muffins', 'moms-muffins.png'],
  ['brothers_van', 'brothers-van.png'],
  ['sisters_sewing', 'sisters-sewing.png'],
  ['careful_raking', 'careful-raking.png'],
  ['mowed_grass', 'mowed-grass.png'],
]

test('each item picture is a 64 by 64 png under the site', () => {
  for (const [id, file] of ITEMS) {
    const bytes = readFileSync(new URL(`../public/items/${file}`, import.meta.url))
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(bytes.readUInt32BE(16), 64)
    assert.equal(bytes.readUInt32BE(20), 64)
    assert.equal(itemArtUrl(id, '/NineInnings/'), `/NineInnings/items/${file}`)
  }
  assert.equal(itemArtUrl('nope', '/'), '')
  assert.equal(itemArtUrl('extra_baseballs', '/'), '/items/extra-baseballs.png')
  for (const perk of [...HOME_PERKS, ...KID_PERKS]) {
    assert.equal(itemArtUrl(perk.id, '/').endsWith('.png'), true)
  }
})
