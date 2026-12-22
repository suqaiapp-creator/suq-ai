export function createServerClient() {
  return { auth: { getUser: async () => ({ data: { user: globalThis.__zt.user }, error: null }) }, rpc: async (n, a) => (globalThis.__zt.userRpc ? globalThis.__zt.userRpc(n, a) : { data: null, error: { message: "no rpc" } }) };
}
