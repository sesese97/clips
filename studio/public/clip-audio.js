// Audio from the selected tab only. Keep the stereo channels and send 20 ms
// blocks for the encoder. The worklet does not echo audio to the destination.
class ClipStereo extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = Math.round(sampleRate / 50)
    this.next()
  }
  next() {
    this.l = new Float32Array(this.block)
    this.r = new Float32Array(this.block)
    this.n = 0
  }
  process(inputs, outputs) {
    const channels = inputs[0] || []
    const length = channels[0]?.length || outputs[0]?.[0]?.length || 128
    for (let i = 0; i < length; i++) {
      this.l[this.n] = channels[0]?.[i] ?? 0
      this.r[this.n] = channels[1]?.[i] ?? this.l[this.n]
      if (++this.n === this.block) {
        const left = this.l,
          right = this.r
        this.port.postMessage({ left, right }, [left.buffer, right.buffer])
        this.next()
      }
    }
    return true
  }
}
registerProcessor('clip-stereo', ClipStereo)
