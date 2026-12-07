import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emailOk,
  inviteCoachLine,
  inviteShareText,
  inviteUrl,
  peekInvite,
  rememberInvite,
  splitEmails,
  takeInvite,
} from './invite.js'

test('an invite splits google accounts and skips a bad address', () => {
  assert.deepEqual(splitEmails(' Coach@Gmail.com, coach@gmail.com\nPal@club.org; '), [
    'coach@gmail.com',
    'pal@club.org',
  ])
  assert.equal(emailOk('coach@gmail.com'), true)
  assert.equal(emailOk('not an email'), false)
  assert.equal(inviteCoachLine('WEST'), 'WEST')
  assert.equal(inviteCoachLine(''), 'NO COACH YET')
})

test('a shared invite names the season and keeps the other accounts off the text', () => {
  const text = inviteShareText('fall')
  assert.equal(text, 'JOIN fall ON NINE INNINGS. OPEN THIS WITH THE GOOGLE ACCOUNT YOU WERE INVITED ON.')
  assert.equal(text.includes('@'), false)
  assert.equal(
    inviteUrl('abc', 'https://stoneheart101.github.io', '/NineInnings/'),
    'https://stoneheart101.github.io/NineInnings/#/invite/abc',
  )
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
