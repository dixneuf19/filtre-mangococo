import { STYLE } from "./config.js";
import { toMp4InSoftware } from "./mp4-software.js";

// Loaded only when filming: the libraries weigh about 2 MB.
let library;
export function loadMp4Library() {
  library ??= import("mediabunny").catch((e) => {
    library = undefined; // allow another try
    throw e;
  });
  return library;
}

// Turns a recording into a plain MP4 (H.264 and AAC) that WhatsApp and phones accept.
// Firefox only records WebM, so it is re-encoded. Chrome and Safari already record
// MP4, so its content is copied as is, only repackaged.
export async function toMp4(blob, onProgress) {
  const mb = await loadMp4Library();
  const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target });
  try {
    const audio = await input.getPrimaryAudioTrack();
    if (audio && (await audio.getCodec()) !== "aac" && !(await mb.canEncodeAudio("aac"))) {
      const { registerAacEncoder } = await import("./vendor/mediabunny/mediabunny-aac-encoder.min.mjs");
      registerAacEncoder();
    }
    const video = await input.getPrimaryVideoTrack();
    if ((await video?.getCodec()) !== "avc" && !(await mb.canEncodeVideo("avc"))) {
      return await toMp4InSoftware(mb, input, blob, onProgress);
    }
    const conversion = await mb.Conversion.init({
      input,
      output,
      video: async (track) =>
        (await track.getCodec()) === "avc"
          ? {}
          : { codec: "avc", frameRate: 30, quality: new mb.Quality({ bitrate: STYLE.videoBitrate }) },
      audio: async (track) =>
        (await track.getCodec()) === "aac" ? {} : { codec: "aac", quality: new mb.Quality({ bitrate: STYLE.audioBitrate }) },
    });
    // Better the original file than an MP4 without picture or sound
    if (!conversion.isValid || conversion.discardedTracks.length) {
      throw new Error(`Cannot convert: ${conversion.discardedTracks.map((t) => t.reason).join(", ")}`);
    }
    conversion.onProgress = onProgress;
    await conversion.execute();
    return new Blob([target.buffer], { type: "video/mp4" });
  } finally {
    input.dispose();
  }
}
