// Service recorder: converts the input to 16-bit stereo PCM and sends it in ~0.5 second chunks.
// Also reports the input peak level (~10 times per second) for the level meter.

class RecorderProcessor extends AudioWorkletProcessor {
    constructor() {
        super()

        this.chunkFrames = Math.round(sampleRate * 0.5)
        this.buffer = new Int16Array(this.chunkFrames * 2)
        this.offset = 0

        this.levelFrames = Math.round(sampleRate * 0.1)
        this.levelCount = 0
        this.peak = 0

        this.stopped = false
        this.port.onmessage = (e) => {
            if (e.data?.type !== "STOP") return
            this.flush()
            this.stopped = true
            this.port.postMessage({ type: "STOPPED" })
        }
    }

    flush() {
        if (!this.offset) return
        const chunk = this.buffer.slice(0, this.offset)
        this.port.postMessage({ type: "DATA", chunk: chunk.buffer }, [chunk.buffer])
        this.offset = 0
    }

    process(inputs) {
        if (this.stopped) return false

        const input = inputs[0]
        if (!input || !input.length) return true

        const left = input[0]
        const right = input[1] || input[0]

        for (let i = 0; i < left.length; i++) {
            const l = Math.max(-1, Math.min(1, left[i]))
            const r = Math.max(-1, Math.min(1, right[i]))

            this.buffer[this.offset++] = l < 0 ? l * 0x8000 : l * 0x7fff
            this.buffer[this.offset++] = r < 0 ? r * 0x8000 : r * 0x7fff

            const abs = Math.max(Math.abs(l), Math.abs(r))
            if (abs > this.peak) this.peak = abs

            if (this.offset >= this.buffer.length) {
                const chunk = this.buffer
                this.port.postMessage({ type: "DATA", chunk: chunk.buffer }, [chunk.buffer])
                this.buffer = new Int16Array(this.chunkFrames * 2)
                this.offset = 0
            }
        }

        this.levelCount += left.length
        if (this.levelCount >= this.levelFrames) {
            this.port.postMessage({ type: "LEVEL", peak: this.peak })
            this.levelCount = 0
            this.peak = 0
        }

        return true
    }
}

registerProcessor("recorder-processor", RecorderProcessor)
