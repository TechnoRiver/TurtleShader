// ============================================================================
// TurtleNeuralSR — Standalone Zero-Server ONNX Neural Super-Resolution Engine
//
// Model:   Real-ESRGAN-General-x4v3 (SRVGGNetCompact, 4.65 MB FP32 ONNX)
// Runtime: ONNX Runtime Web (WASM SIMD — 100% file:// safe, bit-exact FP32!)
// Tiling:  128x128 -> 512x512 overlapping tiles with smooth cosine feathering.
// ============================================================================

(function () {
  "use strict";

  const TILE_IN = 128;
  const SCALE = 4;
  const TILE_OUT = TILE_IN * SCALE; // 512

  function nextFrame() {
    return new Promise((resolve) => requestAnimationFrame(resolve));
  }

  function decodeChunks(chunks, label) {
    if (!Array.isArray(chunks) || chunks.length === 0) {
      throw new Error(label + " chunks not loaded.");
    }
    for (let i = 0; i < chunks.length; i++) {
      if (typeof chunks[i] !== "string") {
        throw new Error("Missing " + label + " chunk index " + i);
      }
    }
    const bin = atob(chunks.join(""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function makeFeather1D(len, marginLeft, marginRight) {
    const w = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let a = 1.0;
      if (marginLeft > 0 && i < marginLeft) {
        a = 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / marginLeft);
      }
      if (marginRight > 0 && i >= len - marginRight) {
        const d = len - 1 - i;
        a = Math.min(a, 0.5 - 0.5 * Math.cos((Math.PI * (d + 0.5)) / marginRight));
      }
      w[i] = Math.max(a, 1e-4);
    }
    return w;
  }

  function computeTileStarts(dim) {
    if (dim <= TILE_IN) return [0];
    const count = Math.ceil((dim - 16) / (TILE_IN - 16));
    const starts = [];
    for (let i = 0; i < count; i++) {
      const s = Math.round((i * (dim - TILE_IN)) / Math.max(count - 1, 1));
      starts.push(Math.max(0, Math.min(dim - TILE_IN, s)));
    }
    return starts;
  }

  class TurtleNeuralSR {
    constructor() {
      this.session = null;
      this.backend = "WASM SIMD";
      this.modelName = "Real-ESRGAN-General-x4v3";
      this.inputName = "image";
      this.outputName = "upscaled_image";
      this.loadingPromise = null;
      this.tileInBuf = new Float32Array(3 * TILE_IN * TILE_IN);
    }

    async init(onStatus) {
      if (this.session) return this.session;
      if (this.loadingPromise) return this.loadingPromise;

      this.loadingPromise = (async () => {
        if (onStatus) onStatus("Assembling ONNX WASM & model chunks...");
        await nextFrame();

        const wasmBytes = decodeChunks(window.__ORT_WASM_CHUNKS__, "ORT WASM");
        const mjsUrl = URL.createObjectURL(
          new Blob([window.__ORT_WASM_MJS__], { type: "text/javascript" })
        );
        const wasmUrl = URL.createObjectURL(
          new Blob([wasmBytes], { type: "application/wasm" })
        );

        ort.env.wasm.numThreads = 1;
        ort.env.wasm.proxy = false;
        ort.env.wasm.wasmPaths = { mjs: mjsUrl, wasm: wasmUrl };
        ort.env.wasm.wasmBinary = wasmBytes;

        const modelBytes = decodeChunks(window.__TURTLE_SR_CHUNKS__, "ONNX model");

        if (onStatus) onStatus("Initializing ONNX WASM SIMD session...");
        await nextFrame();

        this.session = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ["wasm"],
        });
        this.inputName = this.session.inputNames[0] || "image";
        this.outputName = this.session.outputNames[0] || "upscaled_image";
        this.backend = "WASM SIMD";

        if (onStatus) onStatus("Ready (" + this.backend + ")");
        return this.session;
      })();

      return this.loadingPromise;
    }

    /**
     * Upscales an HTMLCanvasElement (width W, height H) by 4x via bit-exact
     * tiled ONNX Real-ESRGAN-General-x4v3 inference into targetCanvas (W*4 x H*4).
     */
    async upscaleCanvas(sourceCanvas, targetCanvas, options = {}) {
      const { onTileProgress, isCancelled } = options;
      await this.init();

      const srcW = sourceCanvas.width;
      const srcH = sourceCanvas.height;
      const outW = srcW * SCALE;
      const outH = srcH * SCALE;

      const srcCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
      const srcRGBA = srcCtx.getImageData(0, 0, srcW, srcH).data;

      const accumRGB = new Float32Array(outW * outH * 3);
      const accumW = new Float32Array(outW * outH);

      const xs = computeTileStarts(srcW);
      const ys = computeTileStarts(srcH);
      const totalTiles = xs.length * ys.length;
      let tileIndex = 0;

      const planeSizeIn = TILE_IN * TILE_IN;
      const planeSizeOut = TILE_OUT * TILE_OUT;

      for (let yi = 0; yi < ys.length; yi++) {
        for (let xi = 0; xi < xs.length; xi++) {
          if (isCancelled && isCancelled()) {
            throw new Error("CANCELLED");
          }

          const sx0 = xs[xi];
          const sy0 = ys[yi];

          // 1. Pack 128x128 NCHW float32 tile with edge clamping
          const buf = this.tileInBuf;
          for (let ty = 0; ty < TILE_IN; ty++) {
            const sy = Math.min(srcH - 1, sy0 + ty);
            const rowOff = ty * TILE_IN;
            for (let tx = 0; tx < TILE_IN; tx++) {
              const sx = Math.min(srcW - 1, sx0 + tx);
              const pIdx = (sy * srcW + sx) * 4;
              const idx = rowOff + tx;
              buf[idx] = srcRGBA[pIdx] * (1.0 / 255.0);
              buf[planeSizeIn + idx] = srcRGBA[pIdx + 1] * (1.0 / 255.0);
              buf[planeSizeIn * 2 + idx] = srcRGBA[pIdx + 2] * (1.0 / 255.0);
            }
          }

          // 2. Run bit-exact ONNX Real-ESRGAN-General-x4v3 inference
          const inputTensor = new ort.Tensor("float32", buf, [1, 3, TILE_IN, TILE_IN]);
          const feeds = {};
          feeds[this.inputName] = inputTensor;
          const results = await this.session.run(feeds);
          const outData = results[this.outputName].data;

          // 3. Smooth cosine feathering strictly on interior overlapping edges
          const marginL = xi > 0 ? 56 : 0;
          const marginR = xi < xs.length - 1 ? 56 : 0;
          const marginT = yi > 0 ? 56 : 0;
          const marginB = yi < ys.length - 1 ? 56 : 0;
          const fx = makeFeather1D(TILE_OUT, marginL, marginR);
          const fy = makeFeather1D(TILE_OUT, marginT, marginB);

          const ox0 = sx0 * SCALE;
          const oy0 = sy0 * SCALE;
          const maxOY = Math.min(TILE_OUT, outH - oy0);
          const maxOX = Math.min(TILE_OUT, outW - ox0);

          for (let oy = 0; oy < maxOY; oy++) {
            const wy = fy[oy];
            const dstRow = (oy0 + oy) * outW + ox0;
            const outRow = oy * TILE_OUT;
            for (let ox = 0; ox < maxOX; ox++) {
              const w = wy * fx[ox];
              const oIdx = outRow + ox;
              const dPix = dstRow + ox;
              const d3 = dPix * 3;
              accumRGB[d3] += outData[oIdx] * w;
              accumRGB[d3 + 1] += outData[planeSizeOut + oIdx] * w;
              accumRGB[d3 + 2] += outData[planeSizeOut * 2 + oIdx] * w;
              accumW[dPix] += w;
            }
          }

          tileIndex++;
          if (onTileProgress) onTileProgress(tileIndex, totalTiles);
          await nextFrame();
        }
      }

      if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
        targetCanvas.width = outW;
        targetCanvas.height = outH;
      }
      const dstCtx = targetCanvas.getContext("2d");
      const dstImg = dstCtx.createImageData(outW, outH);
      const dstData = dstImg.data;

      for (let i = 0; i < outW * outH; i++) {
        const invW = 1.0 / accumW[i];
        const i3 = i * 3;
        const i4 = i * 4;
        const r = accumRGB[i3] * invW;
        const g = accumRGB[i3 + 1] * invW;
        const b = accumRGB[i3 + 2] * invW;
        dstData[i4] = r <= 0 ? 0 : r >= 1 ? 255 : (r * 255.0 + 0.5) | 0;
        dstData[i4 + 1] = g <= 0 ? 0 : g >= 1 ? 255 : (g * 255.0 + 0.5) | 0;
        dstData[i4 + 2] = b <= 0 ? 0 : b >= 1 ? 255 : (b * 255.0 + 0.5) | 0;
        dstData[i4 + 3] = 255;
      }
      dstCtx.putImageData(dstImg, 0, 0);
      return { width: outW, height: outH, tiles: totalTiles };
    }
  }

  window.TurtleNeuralSR = TurtleNeuralSR;
})();
