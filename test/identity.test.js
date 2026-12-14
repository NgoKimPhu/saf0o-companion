const assert = require('node:assert/strict')
const test = require('node:test')

// Dapps such as app.realfi.co and 48.club pick MetaMask by EIP-6963 rdns and
// ignore `isMetaMask`, so the MetaMask choice must announce io.metamask.
function announced(stored) {
  const original = [global.window, global.document, global.CustomEvent]
  const details = []
  global.CustomEvent = class {
    constructor(type, options) {
      this.type = type
      this.detail = options?.detail
    }
  }
  global.window = {
    addEventListener() {},
    dispatchEvent(event) {
      if (event.type === 'eip6963:announceProvider') details.push(event.detail)
    },
    localStorage: { getItem: () => stored }
  }
  global.document = { currentScript: { dataset: {}, removeAttribute() {} } }
  try {
    delete require.cache[require.resolve('../src/frame')]
    require('../src/frame')
    return details
  } finally {
    delete require.cache[require.resolve('../src/frame')]
    ;[global.window, global.document, global.CustomEvent] = original
  }
}

const saf0o = 'io.github.ngokimphu.saf0o'

test('announces the ticked identities, including values stored by older versions', () => {
  for (const [stored, expected] of [
    [null, [saf0o, 'io.metamask']],
    ['"both"', [saf0o, 'io.metamask']],
    ['"saf0o"', [saf0o]],
    ['false', [saf0o]],
    ['"metamask"', ['io.metamask']],
    ['true', ['io.metamask']],
    ['garbage', [saf0o, 'io.metamask']]
  ]) {
    const rdns = announced(stored).map(({ info }) => info.rdns)
    assert.deepEqual(rdns, expected, String(stored))
  }
})

test('gives each identity its own uuid, because dapp stores drop repeated uuids', () => {
  const [first, second] = announced(null)
  assert.notEqual(first.info.uuid, second.info.uuid)
  assert.equal(first.provider, second.provider)
})
