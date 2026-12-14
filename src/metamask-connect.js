// MetaMask Connect (wagmi's `metaMask()` connector) ignores the announced EIP-1193 provider. It talks
// to MetaMask's content script with window.postMessage and waits forever if nothing answers.
const MULTICHAIN = 'metamask-multichain-provider'
const EIP1193 = 'metamask-provider'
const SCOPE = /^eip155:([1-9]\d*)$/u
const toHex = (scope) => `0x${BigInt(SCOPE.exec(scope)[1]).toString(16)}`

function installMetaMaskConnect(target, provider) {
  let sessionScopes = {}
  let watching = false

  const post = (name, data) =>
    target.postMessage({ target: 'metamask-inpage', data: { name, data } }, target.location.origin)
  const notify = (method, params) => post(MULTICHAIN, { jsonrpc: '2.0', method, params })

  function watch() {
    if (watching) return
    watching = true
    provider.on('accountsChanged', (accounts) => notify('metamask_accountsChanged', accounts))
    provider.on('chainChanged', (chainId) => notify('metamask_chainChanged', { chainId }))
  }

  async function createSession({ requiredScopes, optionalScopes } = {}) {
    const scopes = Object.keys({ ...requiredScopes, ...optionalScopes }).filter((s) =>
      SCOPE.test(s)
    )
    const accounts = await provider.request({ method: 'eth_requestAccounts' })
    // The SDK reuses a session only if its keys match the request, and reads the first as current.
    sessionScopes = Object.fromEntries(
      scopes.map((scope) => [
        scope,
        {
          methods: [],
          notifications: [],
          accounts: accounts.map((address) => `${scope}:${address}`)
        }
      ])
    )
    watch()
    return { sessionScopes }
  }

  async function multichain({ method, params }) {
    if (method === 'wallet_getSession') return { sessionScopes }
    if (method === 'wallet_createSession') return createSession(params)
    if (method === 'wallet_revokeSession') {
      sessionScopes = {}
      return true
    }
    if (method === 'wallet_invokeMethod' && SCOPE.test(params?.scope)) {
      const { method, params: args } = params.request
      return provider.request({ method, params: args, chainId: toHex(params.scope) })
    }
    throw Object.assign(Error(`Unsupported method: ${method}`), { code: -32601 })
  }

  target.addEventListener('message', async (event) => {
    if (event.source !== target || event.origin !== target.location.origin) return
    if (event.data?.target !== 'metamask-contentscript') return
    const { name, data: request } = event.data.data || {}
    if ((name !== MULTICHAIN && name !== EIP1193) || typeof request?.method !== 'string') return

    const reply = { jsonrpc: '2.0', id: request.id }
    try {
      reply.result =
        name === MULTICHAIN ? await multichain(request) : await provider.request(request)
    } catch (error) {
      reply.error = { code: error.code ?? -32603, message: error.message, data: error.data }
    }
    post(name, reply)
  })
}

module.exports = { installMetaMaskConnect }
