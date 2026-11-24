// ----- FreeShow -----
// Service audio recorder: PCM audio from the renderer is written to a WAV file while recording
// (so a crash or power loss never loses the whole recording), and converted to MP3 with FFmpeg when stopped.

import { execFile } from "child_process"
import fs from "fs"
import os from "os"
import path from "path"
import type { RecordingFile, RecordingStartRequest, RecordingStartResult, RecordingStopResult } from "../../types/Recording"
import { downloadFfmpeg, resolveFfmpegPath } from "../streaming/ffmpegManager"

const BYTES_PER_SAMPLE = 2 // 16-bit
const WAV_HEADER_SIZE = 44
const MAX_WAV_DATA = 0xffffffff - 36 // WAV files are limited to 4 GB (about 6 hours of 48 kHz stereo)

interface Session {
    id: string
    fd: number
    wavPath: string
    format: "mp3" | "wav"
    sampleRate: number
    channels: number
    dataBytes: number
    full: boolean
}

const sessions = new Map<string, Session>()

// ---- FILE NAMES ----

const formatTwo = (n: number) => n.toString().padStart(2, "0")

// "DD-MM-YYYY FreeShow Audio" -> "24-11-2026 FreeShow Audio"
export function formatRecordingName(pattern: string, date = new Date()) {
    const name = (pattern || "DD-MM-YYYY FreeShow Audio")
        .replace(/YYYY/g, date.getFullYear().toString())
        .replace(/YY/g, date.getFullYear().toString().slice(-2))
        .replace(/MM/g, formatTwo(date.getMonth() + 1))
        .replace(/DD/g, formatTwo(date.getDate()))
        .replace(/HH/g, formatTwo(date.getHours()))
        .replace(/mm/g, formatTwo(date.getMinutes()))

    // remove characters that are not allowed in file names
    return name.replace(/[<>:"/\\|?*]/g, "").trim() || "FreeShow Audio"
}

/** First free "<name>.<ext>", "<name> (2).<ext>", ... where none of the given extensions exist yet */
function getUniqueBasePath(folder: string, name: string, extensions: string[]) {
    let base = path.join(folder, name)
    let count = 2
    while (extensions.some((ext) => fs.existsSync(`${base}.${ext}`))) {
        base = path.join(folder, `${name} (${count})`)
        count++
    }
    return base
}

// ---- WAV ----

function createWavHeader(sampleRate: number, channels: number, dataBytes: number) {
    const header = Buffer.alloc(WAV_HEADER_SIZE)
    const byteRate = sampleRate * channels * BYTES_PER_SAMPLE

    header.write("RIFF", 0)
    header.writeUInt32LE(36 + dataBytes, 4)
    header.write("WAVE", 8)
    header.write("fmt ", 12)
    header.writeUInt32LE(16, 16) // PCM chunk size
    header.writeUInt16LE(1, 20) // PCM format
    header.writeUInt16LE(channels, 22)
    header.writeUInt32LE(sampleRate, 24)
    header.writeUInt32LE(byteRate, 28)
    header.writeUInt16LE(channels * BYTES_PER_SAMPLE, 32) // block align
    header.writeUInt16LE(BYTES_PER_SAMPLE * 8, 34) // bits per sample
    header.write("data", 36)
    header.writeUInt32LE(dataBytes, 40)

    return header
}

/** Write the final sizes into the header & close the file */
function finalizeWav(session: Session) {
    try {
        const header = createWavHeader(session.sampleRate, session.channels, session.dataBytes)
        fs.writeSync(session.fd, header, 0, WAV_HEADER_SIZE, 0)
        fs.closeSync(session.fd)
    } catch (err) {
        console.error("Could not finalize recording:", err)
    }
}

// ---- MP3 ----

let ffmpegDownload: Promise<string | null> | null = null
async function getFfmpeg() {
    const existing = await resolveFfmpegPath()
    if (existing) return existing

    // download once (in the background while recording)
    if (!ffmpegDownload) {
        ffmpegDownload = downloadFfmpeg(() => null)
            .then(() => resolveFfmpegPath())
            .catch((err) => {
                console.error("Could not download FFmpeg:", err)
                return null
            })
            .finally(() => (ffmpegDownload = null))
    }
    return ffmpegDownload
}

function convertToMp3(ffmpeg: string, input: string, output: string): Promise<boolean> {
    return new Promise((resolve) => {
        execFile(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-i", input, "-codec:a", "libmp3lame", "-b:a", "192k", output], { windowsHide: true }, (err) => {
            if (err) console.error("MP3 conversion failed:", err)
            resolve(!err && fs.existsSync(output) && fs.statSync(output).size > 0)
        })
    })
}

// ---- API ----

export function startRecording(data: RecordingStartRequest): RecordingStartResult {
    try {
        const folder = data.folder || path.join(os.homedir(), "Documents", "FreeShow", "Recordings")
        fs.mkdirSync(folder, { recursive: true })

        // reserve a name that is free for both the WAV and the final MP3
        const base = getUniqueBasePath(folder, formatRecordingName(data.fileName || ""), ["wav", "mp3"])
        const wavPath = `${base}.wav`

        const fd = fs.openSync(wavPath, "w")
        fs.writeSync(fd, createWavHeader(data.sampleRate, data.channels, 0))

        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
        sessions.set(id, { id, fd, wavPath, format: data.format === "wav" ? "wav" : "mp3", sampleRate: data.sampleRate, channels: data.channels, dataBytes: 0, full: false })

        // make sure FFmpeg is ready when the recording stops
        if (data.format !== "wav") getFfmpeg()

        return { id, filePath: wavPath }
    } catch (err: any) {
        return { error: err?.message || String(err) }
    }
}

export function writeRecordingData(data: { id: string; chunk: ArrayBuffer }) {
    const session = sessions.get(data.id)
    if (!session || session.full) return

    const buffer = Buffer.from(data.chunk)
    if (session.dataBytes + buffer.length > MAX_WAV_DATA) {
        session.full = true
        console.warn("Recording reached the maximum WAV file size, the rest is not saved.")
        return
    }

    try {
        fs.writeSync(session.fd, buffer)
        session.dataBytes += buffer.length
    } catch (err) {
        console.error("Could not write recording data:", err)
    }
}

export async function stopRecording(data: { id: string }): Promise<RecordingStopResult> {
    const session = sessions.get(data.id)
    if (!session) return { error: "No active recording." }

    sessions.delete(data.id)
    finalizeWav(session)

    const warning = session.full ? "The recording reached the maximum file size (about 6 hours), the end was not saved." : undefined
    if (session.format === "wav") return { savedFile: session.wavPath, error: warning }

    const ffmpeg = await getFfmpeg()
    if (!ffmpeg) return { savedFile: session.wavPath, error: "Saved as WAV: FFmpeg is needed to convert to MP3, but it could not be downloaded." }

    const mp3Path = session.wavPath.replace(/\.wav$/, ".mp3")
    const converted = await convertToMp3(ffmpeg, session.wavPath, mp3Path)
    if (!converted) return { savedFile: session.wavPath, error: "Saved as WAV: the MP3 conversion failed." }

    // only remove the WAV when the MP3 is saved
    await fs.promises.rm(session.wavPath, { force: true }).catch(() => null)
    return { savedFile: mp3Path, error: warning }
}

/** App is closing: keep whatever has been recorded (as WAV) */
export function finalizeAllRecordings() {
    sessions.forEach((session) => finalizeWav(session))
    sessions.clear()
}

/** Recordings in a folder (newest first) */
export async function listRecordings(data: { folder: string; extensions: string[]; limit?: number }): Promise<RecordingFile[]> {
    if (!data.folder) return []

    const extensions = data.extensions.map((ext) => "." + ext.toLowerCase())
    const activeFiles = [...sessions.values()].map((session) => session.wavPath)

    try {
        const names = await fs.promises.readdir(data.folder)
        const files = await Promise.all(
            names
                .filter((name) => extensions.includes(path.extname(name).toLowerCase()) && !name.startsWith("."))
                .map(async (name) => {
                    const filePath = path.join(data.folder, name)
                    const stat = await fs.promises.stat(filePath).catch(() => null)
                    if (!stat?.isFile() || activeFiles.includes(filePath)) return null
                    return { name, path: filePath, size: stat.size, modified: stat.mtimeMs }
                })
        )

        return (files.filter(Boolean) as RecordingFile[]).sort((a, b) => b.modified - a.modified).slice(0, data.limit || 50)
    } catch {
        // folder does not exist yet
        return []
    }
}

