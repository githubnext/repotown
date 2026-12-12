import { sameSecret } from "../room/server.mjs";

// A tunnel can connect from loopback on behalf of a remote player.
export function directLoopback(req) {
  return req.socket.localAddress === "127.0.0.1" && req.socket.remoteAddress === "127.0.0.1" &&
    !Object.keys(req.headers).some(name => name === "forwarded" || name.startsWith("x-forwarded-") || name === "x-real-ip");
}

// serve.mjs also checks Host against the bound port. Each API supplies its own launch key.
export function localAccessError(req, key) {
  if (!directLoopback(req)) return { status: 403, error: "A direct loopback connection is required." };
  const { origin, host, authorization, "sec-fetch-site": site } = req.headers;
  if ((req.method === "POST" || origin !== undefined) && origin !== `http://${host}` || site && site !== "same-origin")
    return { status: 403, error: "Same-origin request required." };
  const bearer = /^Bearer\s+(\S+)$/i.exec(authorization || "")?.[1];
  if (!key || !sameSecret(bearer, key)) return { status: 401, error: "Open the private link printed by the local server." };
  return null;
}
