import { STYLE } from "./config.js";

// Converts a WebM to MP4 without WebCodecs, which Firefox lacks on Android: its
// frames are decoded and re-encoded one by one in a worker.
export async function toMp4InSoftware(mb, input, blob, onProgress) {
  const videoTrack = await input.getPrimaryVideoTrack();
  const codec = await videoTrack?.getCodec();
  if (codec !== "vp8") throw new Error(`No decoder for ${codec}`);
  const audio = (await input.getPrimaryAudioTrack())
    ? await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer())
    : null;

  const recorded = await readPackets(mb, videoTrack);
  const buffer = await encodeInWorker(recorded, onProgress);

  const encoded = new mb.Input({ source: new mb.BufferSource(buffer), formats: mb.ALL_FORMATS });
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target });
  try {
    const track = await encoded.getPrimaryVideoTrack();
    const packets = await readPackets(mb, track);
    if (packets.length !== recorded.length) {
      throw new Error(`Encoded ${packets.length} frames out of ${recorded.length}`);
    }
    const videoSource = new mb.EncodedVideoPacketSource("avc");
    output.addVideoTrack(videoSource);
    let audioSource;
    if (audio) {
      audioSource = new mb.AudioBufferSource({ codec: "aac", quality: new mb.Quality({ bitrate: STYLE.audioBitrate }) });
      output.addAudioTrack(audioSource);
    }
    await output.start();

    const addVideo = async () => {
      const meta = { decoderConfig: await track.getDecoderConfig() };
      const start = recorded[0].timestamp;
      const end = Math.max(audio?.duration ?? 0, recorded.at(-1).timestamp - start + 1 / 30);
      // The encoder spaces frames evenly: put back the times they were filmed at
      for (const [i, packet] of packets.entries()) {
        const time = recorded[i].timestamp - start;
        const next = i + 1 < recorded.length ? recorded[i + 1].timestamp - start : end;
        await videoSource.add(new mb.EncodedPacket(packet.data, packet.type, time, next - time), meta);
      }
      videoSource.close();
    };
    const addAudio = async () => {
      if (!audio) return;
      await audioSource.add(audio);
      audioSource.close();
    };
    await Promise.all([addVideo(), addAudio()]);
    await output.finalize();
    return new Blob([target.buffer], { type: "video/mp4" });
  } finally {
    encoded.dispose();
  }
}

async function readPackets(mb, track) {
  const packets = [];
  for await (const packet of new mb.EncodedPacketSink(track).packets()) packets.push(packet);
  return packets;
}

async function encodeInWorker(packets, onProgress) {
  const worker = new Worker("h264-worker.js");
  try {
    return await new Promise((resolve, reject) => {
      worker.onerror = (e) => reject(new Error(e.message || "Encoder worker failed"));
      worker.onmessage = ({ data }) => {
        if (data.error) reject(new Error(data.error));
        else if (data.buffer) resolve(data.buffer);
        else onProgress(data.progress);
      };
      worker.postMessage({
        packets: packets.map((packet) => packet.data),
        settings: { frameRate: 30, kbps: STYLE.videoBitrate / 1000, speed: 10, groupOfPictures: 60 },
      });
    });
  } finally {
    worker.terminate();
  }
}
