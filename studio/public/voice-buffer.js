// Audio from the tab only. A short mono buffer is transferred to the local recognizer.
class VoiceBuffer extends AudioWorkletProcessor {
  constructor() {
    super()
    this.size = Math.round(sampleRate / 4)
    this.buf = new Float32Array(this.size)
    this.n = 0
  }
  process(inputs) {
    const ch = inputs[0]
    if (!ch?.[0]) return true
    for (let i = 0; i < ch[0].length; i++) {
      this.buf[this.n++] = (ch[0][i] + (ch[1]?.[i] ?? ch[0][i])) * 0.5
      if (this.n === this.size) {
        const part = new Float32Array(4000)
        for (let j = 0; j < 4000; j++) {
          let a = Math.floor((j * this.size) / 4000),
            b = Math.max(a + 1, Math.floor(((j + 1) * this.size) / 4000)),
            sum = 0
          for (let k = a; k < b; k++) sum += this.buf[k]
          part[j] = sum / (b - a)
        }
        this.port.postMessage(part, [part.buffer])
        this.n = 0
      }
    }
    return true
  }
}
registerProcessor('tab-speech', VoiceBuffer)
