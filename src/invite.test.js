import assert from 'node:assert/strict'
import test from 'node:test'
import {
  INVITE_NOTE,
  canShareInvite,
  inviteCopyText,
  inviteShareText,
  inviteUrl,
  peekInvite,
  rememberInvite,
  takeInvite,
} from './invite.js'

test('a shared invite is the link, and a phone can open the share sheet', () => {
  const text = inviteShareText('fall')
  assert.equal(text, 'JOIN fall ON NINE INNINGS.')
  assert.equal(INVITE_NOTE, 'ANYONE WITH THIS LINK CAN JOIN.')
  assert.equal(text.includes('@'), false)
  const url = inviteUrl('abc', 'https://stoneheart101.github.io', '/NineInnings/')
  assert.equal(url, 'https://stoneheart101.github.io/NineInnings/#/invite/abc')
  assert.equal(inviteCopyText('fall', url), `${text} ${url}`)
  assert.equal(canShareInvite(null), false)
  assert.equal(canShareInvite({ share() {} }), true)
  assert.equal(canShareInvite({ share() {}, canShare() { return false } }), false)
})

test('a sign-in keeps the invite token until it is used', () => {
  const storage = new Map()
  const box = {
    setItem(key, value) { storage.set(key, value) },
    getItem(key) { return storage.has(key) ? storage.get(key) : null },
    removeItem(key) { storage.delete(key) },
  }
  assert.equal(rememberInvite('AbC', box), 'abc')
  assert.equal(peekInvite(box), 'abc')
  assert.equal(takeInvite(box), 'abc')
  assert.equal(peekInvite(box), '')
})
