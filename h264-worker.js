// Re-encodes VP8 frames to H.264 off the main thread, for browsers without WebCodecs.
importScripts("vendor/ogv/ogv-decoder-video-vp8-wasm.js", "vendor/h264-mp4-encoder/h264-mp4-encoder.web.js");

self.onmessage = async ({ data: { packets, settings } }) => {
  try {
    const decoder = await OGVDecoderVideoVP8W({
      locateFile: (file) => `vendor/ogv/${file}`,
      videoFormat: {}, // required, but the frames carry their own size
    });
    await new Promise((resolve) => decoder.init(resolve));
    const encoder = await HME.createH264MP4Encoder();
    let yuv;

    for (const [i, packet] of packets.entries()) {
      const decoded = await new Promise((resolve) => decoder.processFrame(packet, resolve));
      if (decoded && decoder.frameBuffer) {
        const frame = decoder.frameBuffer;
        if (!yuv) {
          // H.264 works in blocks of 16 pixels
          encoder.width = frame.format.cropWidth & ~15;
          encoder.height = frame.format.cropHeight & ~15;
          Object.assign(encoder, settings);
          encoder.initialize();
          yuv = new Uint8Array((encoder.width * encoder.height * 3) / 2);
        }
        packYuv(frame, encoder.width, encoder.height, yuv);
        decoder.recycleFrame(frame);
        decoder.frameBuffer = null;
      }
      if (!yuv) throw new Error("The first frame cannot be decoded");
      // A frame that cannot be decoded repeats the previous one, to keep the timing
      encoder.addFrameYuv(yuv);
      if (i % 5 === 0) self.postMessage({ progress: i / packets.length });
    }

    encoder.finalize();
    const { buffer } = encoder.FS.readFile(encoder.outputFilename).slice();
    self.postMessage({ buffer }, [buffer]);
  } catch (e) {
    self.postMessage({ error: String(e?.message ?? e) });
  }
};

// Copies the three planes one after the other, without the padding of their rows
function packYuv(frame, width, height, target) {
  let offset = 0;
  for (const [plane, w, h] of [
    [frame.y, width, height],
    [frame.u, width / 2, height / 2],
    [frame.v, width / 2, height / 2],
  ]) {
    for (let row = 0; row < h; row++) {
      target.set(plane.bytes.subarray(row * plane.stride, row * plane.stride + w), offset);
      offset += w;
    }
  }
}
