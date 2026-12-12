// MediaRecorder uses the browser's native codec. Decode to Whisper's mono
// 16 kHz input after release, once the physical microphone is already off.
export async function record(recorder) {
  const parts = [];
  const stopped = new Promise((resolve, reject) => {
    recorder.ondataavailable = e => parts.push(e.data);
    recorder.onerror = () => reject(new Error("Recording failed. Check the microphone and retry."));
    recorder.onstop = resolve;
  });
  recorder.start();
  await stopped;
  const context = new OfflineAudioContext(1, 1, 16000);
  const buffer = await context.decodeAudioData(await new Blob(parts).arrayBuffer());
  const samples = buffer.getChannelData(0);
  if (samples.length < 3200 || !samples.some(sample => Math.abs(sample) > 0.01)) {
    throw new Error("No speech detected. Hold the microphone while speaking.");
  }
  return samples;
}
