// Room endpoints carry JSON only. Keep game pictures out of city rows and their revision clock.
const WATCH = "/cracktro.city.v1.TownByte/Watch", COMMAND = "/cracktro.city.v1.TownByte/Command";
const channels = new WeakMap();

export function bindTownByteChannel(client, channel) {
  channels.set(client, { channel, serial: 0 });
}

export function watchGame(client, item, receive, unavailable) {
  const service = channels.get(client);
  if (!service) throw new Error("No TownByte worker for this connection.");
  const subscription = ++service.serial, revision = item.sourceRevision;
  let closed = false, generation = 0, seq = 0, received = 0;
  const stream = service.channel.call(WATCH, { subscription, id: item.id, revision, repo: client.model.name }, {
    onMessage(data) {
      if (closed || data.revision !== revision || data.seq <= received || data.generation < generation) return;
      generation = data.generation;
      received = data.seq;
      if (data.pixels) data.pixels = Uint8Array.from(atob(data.pixels), c => c.charCodeAt(0));
      receive(data);
    },
  });
  function close() {
    closed = true;
    stream.cancel?.();
  }
  function fail(err) {
    if (closed) return;
    close();
    unavailable(err.status === "UNIMPLEMENTED" ? "No TownByte worker for this connection." : err.message);
  }
  stream.catch(fail);
  return { close, send(type, mask) {
    if (!closed) service.channel.call(COMMAND, { subscription, generation, seq: ++seq, type, mask }).catch(fail);
  } };
}

// Scoped to one served connection. Only the worker installs these methods.
export function gameMethods(subscribe, as) {
  const ports = new Map();
  return {
    [WATCH]: { stream: true, handler(request, ctx) {
      const { subscription } = as(request);
      if (!Number.isSafeInteger(subscription) || subscription < 1 || ports.has(subscription)) throw new Error("Invalid TownByte subscription");
      let seq = 0;
      const port = {
        onmessage: null,
        postMessage(data) {
          seq = data.seq;
          ctx.stream.send({ ...data, pixels: data.pixels && btoa(String.fromCharCode(...data.pixels)) });
        },
        close() { ports.delete(subscription); },
      };
      ports.set(subscription, port);
      ctx.onCancel(() => {
        port.onmessage?.({ data: { type: "close" } });
        ports.delete(subscription);
      });
      ctx.stream.onAck = () => port.onmessage({ data: { type: "ack", seq } });
      subscribe(request, port);
    } },
    [COMMAND]: { handler(request) {
      const port = ports.get(as(request).subscription);
      if (!port) return;
      if (!["input", "release", "restart", "pause", "resume", "step"].includes(request.type)) throw new Error("Invalid TownByte command");
      port.onmessage({ data: request });
    } },
  };
}
