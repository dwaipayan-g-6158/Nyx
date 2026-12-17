// Ported from spikes/call-brief/capture/recorder-worklet.js. AudioWorkletGlobalScope: taps one mono input and posts 4096-frame batches of float samples.
// seq is the context frame position (currentFrame) of the batch's first frame, so a skipped process()
// call shows up as a jump between batches (continuity.findSeqGaps). The host (src/nyx-call-recorder.js)
// converts to PCM16 with floatToPcm16 before writing.
const BATCH_FRAMES = 4096;

class PcmTap extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.track = options.processorOptions.track;
    this.buf = new Float32Array(BATCH_FRAMES);
    this.filled = 0;
    this.seq = 0;
    this.port.onmessage = (e) => {
      if (e.data === "flush") {
        this.emit();
        this.port.postMessage({ flushed: true, track: this.track });
      }
    };
  }

  emit() {
    if (this.filled === 0) return;
    const data = this.buf.slice(0, this.filled);
    this.port.postMessage({ track: this.track, seq: this.seq, data }, [data.buffer]);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    const frames = channel ? channel.length : 128;
    if (this.filled + frames > BATCH_FRAMES) this.emit();
    if (this.filled === 0) this.seq = currentFrame;
    if (channel) this.buf.set(channel, this.filled);
    else this.buf.fill(0, this.filled, this.filled + frames);
    this.filled += frames;
    if (this.filled === BATCH_FRAMES) this.emit();
    return true;
  }
}

registerProcessor("pcm-tap", PcmTap);
