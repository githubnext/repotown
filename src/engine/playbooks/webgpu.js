import { bound, preference, transform, validateModel, widths } from "./inference.js";

function shader(model, precision) {
  const dims = widths(model);
  let offset = 0;
  const layers = dims.slice(1).map((width, l) => {
    const n = dims[l], start = offset;
    offset += width * (n + 1);
    return `
    for (var j = 0u; j < ${width}u; j++) {
      let base = ${start}u + j * ${n + 1}u;
      var value = ${precision}(weights[base]);
      for (var k = 0u; k < ${n}u; k++) {
        value += x[k] * ${precision}(weights[base + k + 1u]);
      }
      y[j] = ${l === dims.length - 2 ? "value" : `max(${precision}(0), value)`};
    }
    for (var j = 0u; j < ${width}u; j++) { x[j] = y[j]; }`;
  });
  return `${precision === "f16" ? "enable f16;" : ""}
    @group(0) @binding(0) var<storage, read> inputs: array<f32>;
    @group(0) @binding(1) var<storage, read> weights: array<f32>;
    @group(0) @binding(2) var<storage, read_write> outputs: array<f32>;
    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id) id: vec3<u32>) {
      if (id.x >= arrayLength(&outputs)) { return; }
      var x: array<${precision}, ${Math.max(...dims)}>;
      var y: array<${precision}, ${Math.max(...dims)}>;
      let start = id.x * ${dims[0] + 1}u;
      for (var k = 0u; k < ${dims[0]}u; k++) { x[k] = ${precision}(inputs[start + k]); }
      ${layers.join("\n")}
      outputs[id.x] = tanh(f32(x[0]) + inputs[start + ${dims[0]}u]) * f32(${bound(model)});
    }`;
}

async function gpuBatch(device, pipeline, weights, model, vectors) {
  const usage = globalThis["GPUBufferUsage"], size = vectors.length * 4;
  const packed = Float32Array.from(vectors.flatMap(f => [...transform(model.transform, f), preference(model, f)]));
  const input = device.createBuffer({ size: packed.byteLength, usage: usage.STORAGE | usage.COPY_DST });
  const output = device.createBuffer({ size, usage: usage.STORAGE | usage.COPY_SRC });
  const read = device.createBuffer({ size, usage: usage.MAP_READ | usage.COPY_DST });
  try {
    device.queue.writeBuffer(input, 0, packed);
    const binding = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0),
      entries: [input, weights, output].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, binding);
    pass.dispatchWorkgroups(Math.ceil(vectors.length / 64));
    pass.end();
    encoder.copyBufferToBuffer(output, 0, read, 0, size);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(globalThis["GPUMapMode"].READ);
    return [...new Float32Array(read.getMappedRange())];
  } finally {
    input.destroy(); output.destroy(); read.destroy();
  }
}

export async function webgpu(cases) {
  const adapter = await navigator["gpu"]?.requestAdapter();
  if (!adapter) throw new Error("No WebGPU adapter");
  const half = adapter.features.has("shader-f16");
  const device = await adapter.requestDevice({ requiredFeatures: half ? ["shader-f16"] : [] });
  const outputs = [], usage = globalThis["GPUBufferUsage"];
  try {
    for (const { model, vectors, batches } of cases) {
      validateModel(model);
      const values = Float32Array.from(model.weights);
      const weights = device.createBuffer({ size: values.byteLength, usage: usage.STORAGE | usage.COPY_DST });
      device.queue.writeBuffer(weights, 0, values);
      const results = [];
      for (const precision of half ? ["f32", "f16"] : ["f32"]) {
        const module = device.createShaderModule({ code: shader(model, precision) });
        const pipeline = await device.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "main" } });
        for (const batch of batches) {
          device.pushErrorScope("validation");
          const output = [], start = performance.now();
          for (let i = 0; i < vectors.length; i += batch)
            output.push(...await gpuBatch(device, pipeline, weights, model, vectors.slice(i, i + batch)));
          const error = await device.popErrorScope();
          if (error) throw new Error(error.message);
          results.push({ precision, batch, output, durationMs: performance.now() - start });
        }
      }
      weights.destroy();
      outputs.push(results);
    }
    const { vendor, architecture, device: name, description, isFallbackAdapter } = adapter.info ?? {};
    return { outputs, half, softwareAdapter: isFallbackAdapter ?? null,
      adapter: { vendor: vendor || null, architecture: architecture || null, device: name || null, description: description || null } };
  } finally {
    device.destroy();
  }
}
