const assert = require('node:assert/strict')
const test = require('node:test')

const { installMetaMaskConnect } = require('../src/metamask-connect')

// Message shapes copied from MetaMask Connect as shipped by 48.club. It has no
// timeout on these, so an unanswered request leaves the dapp on "Opening MetaMask…".
const origin = 'https://app.example'
const address = '0x0000000000000000000000000000000000000001'

function setup() {
  const requests = []
  const posted = []
  const listeners = {}
  let listener
  const window = {
    location: { origin },
    addEventListener: (type, handler) => (listener = handler),
    postMessage: (message) => posted.push(message)
  }
  const provider = {
    on: (event, handler) => (listeners[event] = handler),
    request: async (payload) => {
      requests.push(payload)
      if (payload.method === 'personal_sign') throw Object.assign(Error('no'), { code: 4001 })
      return payload.method === 'eth_requestAccounts' ? [address] : null
    }
  }
  installMetaMaskConnect(window, provider)
  const send = async (name, data, overrides = {}) => {
    posted.length = 0
    await listener({
      source: window,
      origin,
      data: { target: 'metamask-contentscript', data: { name, data } },
      ...overrides
    })
    if (!posted.length) return undefined
    assert.equal(posted[0].target, 'metamask-inpage')
    assert.equal(posted[0].data.name, name)
    return posted[0].data.data
  }
  return { send, requests, posted, listeners }
}

const multichain = 'metamask-multichain-provider'
const scopes = { 'eip155:56': {}, 'eip155:1': {} }

test('creates a session in the requested scope order and never prompts to read it', async () => {
  const { send, requests, listeners, posted } = setup()

  const before = await send(multichain, { id: 1, method: 'wallet_getSession' })
  assert.deepEqual(before.result, { sessionScopes: {} })
  assert.equal(requests.length, 0)
  assert.deepEqual(Object.keys(listeners), [])

  const created = await send(multichain, {
    id: 2,
    method: 'wallet_createSession',
    params: { optionalScopes: scopes }
  })
  assert.equal(created.id, 2)
  assert.deepEqual(Object.keys(created.result.sessionScopes), ['eip155:56', 'eip155:1'])
  assert.deepEqual(created.result.sessionScopes['eip155:56'].accounts, [`eip155:56:${address}`])

  posted.length = 0
  listeners.chainChanged('0x1')
  assert.deepEqual(posted[0].data.data, {
    jsonrpc: '2.0',
    method: 'metamask_chainChanged',
    params: { chainId: '0x1' }
  })
})

test('signs on the scope chain and keeps the rejection code', async () => {
  const { send, requests } = setup()
  const reply = await send(multichain, {
    id: 3,
    method: 'wallet_invokeMethod',
    params: { scope: 'eip155:56', request: { method: 'personal_sign', params: ['0x', address] } }
  })
  assert.deepEqual(requests, [
    { method: 'personal_sign', params: ['0x', address], chainId: '0x38' }
  ])
  assert.equal(reply.error.code, 4001)
})

test('passes EIP-1193 requests through and ignores foreign messages', async () => {
  const { send, requests } = setup()
  const reply = await send('metamask-provider', { id: '4', method: 'eth_accounts', params: [] })
  assert.equal(reply.id, '4')
  assert.equal('method' in reply, false)

  const request = { id: 5, method: 'eth_accounts' }
  assert.equal(await send(multichain, request, { origin: 'https://evil.example' }), undefined)
  assert.equal(await send(multichain, request, { source: {} }), undefined)
  assert.equal(await send('other', request), undefined)
  assert.equal(requests.length, 1)
})
