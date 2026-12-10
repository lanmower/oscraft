export function proxyPacArgs(env) {
  const httpProxy = env.HTTP_PROXY || env.http_proxy;
  if (!httpProxy) return [];
  const hostPort = new URL(httpProxy).host;
  const script = `function FindProxyForURL(url, host) { if (host === "127.0.0.1" || host === "localhost" || host === "[::1]") return "DIRECT"; return "PROXY ${hostPort}"; }`;
  return [`--proxy-pac-url=data:application/x-ns-proxy-autoconfig,${encodeURIComponent(script)}`];
}
