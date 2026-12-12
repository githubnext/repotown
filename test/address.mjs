import assert from "node:assert/strict";

/** @param {import("node:net").Server} server */
export function tcpAddress(server) {
  const address = server.address();
  assert.ok(address && typeof address === "object", "expected a listening TCP server");
  return address;
}
