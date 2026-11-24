import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// no FFmpeg available in tests (MP3 recordings are kept as WAV)
vi.mock("../streaming/ffmpegManager", () => ({
    resolveFfmpegPath: async () => null,
    downloadFfmpeg: async () => {
        throw new Error("offline")
    }
}))

import { finalizeAllRecordings, formatRecordingName, listRecordings, startRecording, stopRecording, writeRecordingData } from "./nativeRecorder"

let folder = ""
beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "freeshow-recorder-test-"))
})
afterEach(() => {
    finalizeAllRecordings()
    fs.rmSync(folder, { recursive: true, force: true })
})

function pcmChunk(frames: number) {
    // 16-bit stereo
    return new Int16Array(frames * 2).fill(1000).buffer
}

describe("formatRecordingName", () => {
    it("replaces the date tokens", () => {
        const date = new Date(2026, 10, 3, 9, 5)
        expect(formatRecordingName("DD-MM-YYYY FreeShow Audio", date)).toBe("03-11-2026 FreeShow Audio")
        expect(formatRecordingName("YYYY.MM.DD HH-mm", date)).toBe("2026.11.03 09-05")
    })

    it("removes characters that are not allowed in file names", () => {
        expect(formatRecordingName('Service: "AM"/PM?', new Date())).toBe("Service AMPM")
        expect(formatRecordingName("", new Date(2026, 0, 1))).toBe("01-01-2026 FreeShow Audio")
    })
})

describe("service recorder", () => {
    it("writes a valid WAV file", async () => {
        const started = startRecording({ folder, fileName: "Test", format: "wav", sampleRate: 48000, channels: 2 })
        expect(started.id).toBeTruthy()

        writeRecordingData({ id: started.id!, chunk: pcmChunk(24000) })
        writeRecordingData({ id: started.id!, chunk: pcmChunk(24000) })
        const result = await stopRecording({ id: started.id! })

        expect(result.savedFile).toBe(path.join(folder, "Test.wav"))
        const file = fs.readFileSync(result.savedFile!)
        const dataBytes = 48000 * 2 * 2
        expect(file.length).toBe(44 + dataBytes)
        expect(file.toString("ascii", 0, 4)).toBe("RIFF")
        expect(file.readUInt32LE(4)).toBe(36 + dataBytes)
        expect(file.readUInt16LE(22)).toBe(2) // channels
        expect(file.readUInt32LE(24)).toBe(48000) // sample rate
        expect(file.readUInt32LE(40)).toBe(dataBytes)
    })

    it("never overwrites an existing recording", async () => {
        const first = startRecording({ folder, fileName: "Service", format: "wav", sampleRate: 48000, channels: 2 })
        await stopRecording({ id: first.id! })
        const second = startRecording({ folder, fileName: "Service", format: "wav", sampleRate: 48000, channels: 2 })
        const result = await stopRecording({ id: second.id! })

        expect(result.savedFile).toBe(path.join(folder, "Service (2).wav"))
    })

    it("keeps the WAV file when MP3 conversion is not possible", async () => {
        const started = startRecording({ folder, fileName: "Service", format: "mp3", sampleRate: 48000, channels: 2 })
        writeRecordingData({ id: started.id!, chunk: pcmChunk(4800) })
        const result = await stopRecording({ id: started.id! })

        expect(result.savedFile).toBe(path.join(folder, "Service.wav"))
        expect(result.error).toContain("WAV")
        expect(fs.existsSync(result.savedFile!)).toBe(true)
    })

    it("finalizes recordings when the app closes", () => {
        const started = startRecording({ folder, fileName: "Crash", format: "wav", sampleRate: 48000, channels: 2 })
        writeRecordingData({ id: started.id!, chunk: pcmChunk(4800) })
        finalizeAllRecordings()

        const file = fs.readFileSync(path.join(folder, "Crash.wav"))
        expect(file.readUInt32LE(40)).toBe(4800 * 2 * 2)
    })
})

describe("listRecordings", () => {
    it("lists matching files newest first, without the recording in progress", async () => {
        fs.writeFileSync(path.join(folder, "old.mp3"), "a")
        fs.writeFileSync(path.join(folder, "new.wav"), "b")
        fs.writeFileSync(path.join(folder, "video.mkv"), "c")
        fs.utimesSync(path.join(folder, "old.mp3"), new Date(2020, 0, 1), new Date(2020, 0, 1))

        const active = startRecording({ folder, fileName: "Live", format: "wav", sampleRate: 48000, channels: 2 })
        const files = await listRecordings({ folder, extensions: ["mp3", "wav"] })

        expect(files.map((file) => file.name)).toEqual(["new.wav", "old.mp3"])
        await stopRecording({ id: active.id! })
        expect((await listRecordings({ folder, extensions: ["wav"] })).map((file) => file.name)).toContain("Live.wav")
    })

    it("returns nothing for a folder that does not exist", async () => {
        expect(await listRecordings({ folder: path.join(folder, "missing"), extensions: ["mp3"] })).toEqual([])
    })
})

