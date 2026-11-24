// Service audio recorder: records a selected audio input to a file (WAV while recording, MP3 on stop).
// Runs app-wide, so it keeps recording when the drawer tab/panel changes.

import { get, writable } from "svelte/store"
import { Main } from "../../types/IPC/Main"
import { requestMain, sendMain } from "../IPC/main"
import { dataPath, special } from "../stores"
import { getRecordingSettings } from "../components/drawer/info/recording"

export interface ServiceRecorderState {
    recording: boolean
    startedAt: number
    saving: boolean
    level: number // 0-1 input peak
    savedFile: string
    error: string
}

export const serviceRecorder = writable<ServiceRecorderState>({ recording: false, startedAt: 0, saving: false, level: 0, savedFile: "", error: "" })

const SAMPLE_RATE = 48000
const CHANNELS = 2

let session: { id: string; stream: MediaStream; context: AudioContext; node: AudioWorkletNode } | null = null
let starting = false

/** Audio input devices (the "default" device is offered separately) */
export async function getAudioInputs(): Promise<{ value: string; label: string }[]> {
    try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        return devices.filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId).map((d, i) => ({ value: d.deviceId, label: d.label || `Input ${i + 1}` }))
    } catch (err) {
        console.error("Could not list audio inputs:", err)
        return []
    }
}

function update(values: Partial<ServiceRecorderState>) {
    serviceRecorder.update((a) => ({ ...a, ...values }))
}

async function getInputStream(deviceId: string) {
    const constraints: MediaTrackConstraints = {
        // record the input as it is (no voice call processing)
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: CHANNELS }
    }
    if (deviceId && deviceId !== "default") constraints.deviceId = { exact: deviceId }

    try {
        return await navigator.mediaDevices.getUserMedia({ audio: constraints })
    } catch (err: any) {
        // selected device was unplugged: fall back to the default input
        if (deviceId && deviceId !== "default" && err?.name === "OverconstrainedError") {
            delete constraints.deviceId
            return await navigator.mediaDevices.getUserMedia({ audio: constraints })
        }
        throw err
    }
}

export async function startServiceRecording() {
    if (session || starting) return
    starting = true
    update({ error: "", savedFile: "" })

    let stream: MediaStream | null = null
    let context: AudioContext | null = null

    try {
        stream = await getInputStream(get(special).recordingInputDevice || "default")

        context = new AudioContext({ sampleRate: SAMPLE_RATE })
        await context.audioWorklet.addModule("./assets/recorder-processor.js")

        const settings = getRecordingSettings(get(special), get(dataPath))
        const result = await requestMain(Main.RECORDING_START, { folder: settings.folder, fileName: settings.fileName, format: settings.format, sampleRate: context.sampleRate, channels: CHANNELS })
        if (!result?.id) throw new Error(result?.error || "Could not create the recording file.")

        const source = context.createMediaStreamSource(stream)
        // stereo (a mono input is copied to both channels)
        const node = new AudioWorkletNode(context, "recorder-processor", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: CHANNELS, channelCountMode: "explicit", channelInterpretation: "speakers" })

        const id = result.id
        node.port.onmessage = (e) => {
            if (e.data?.type === "DATA") sendMain(Main.RECORDING_DATA, { id, chunk: e.data.chunk })
            else if (e.data?.type === "LEVEL") update({ level: e.data.peak })
        }

        // keep the node processing without playing the input through the speakers
        const mute = context.createGain()
        mute.gain.value = 0
        source.connect(node)
        node.connect(mute)
        mute.connect(context.destination)

        // the input device was disconnected while recording
        stream.getAudioTracks()[0]?.addEventListener("ended", () => {
            if (session?.id === id) {
                update({ error: "The audio input was disconnected." })
                stopServiceRecording()
            }
        })

        session = { id, stream, context, node }
        update({ recording: true, startedAt: Date.now(), level: 0 })
    } catch (err: any) {
        stream?.getTracks().forEach((track) => track.stop())
        context?.close().catch(() => null)

        const message = err?.name === "NotAllowedError" ? "FreeShow does not have access to the microphone/audio input. Please allow it in your system privacy settings." : err?.message || String(err)
        update({ error: message })
    } finally {
        starting = false
    }
}

export async function stopServiceRecording() {
    if (!session) return

    const current = session
    session = null
    update({ recording: false, saving: true, level: 0 })

    // send the last buffered audio before closing the file
    await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 1000)
        const previous = current.node.port.onmessage
        current.node.port.onmessage = (e) => {
            previous?.call(current.node.port, e)
            if (e.data?.type === "STOPPED") {
                clearTimeout(timeout)
                resolve()
            }
        }
        current.node.port.postMessage({ type: "STOP" })
    })

    current.stream.getTracks().forEach((track) => track.stop())
    current.context.close().catch(() => null)

    // converting a long recording to MP3 can take a while
    const result = await requestMain(Main.RECORDING_STOP, { id: current.id }, undefined, 15 * 60 * 1000)
    update({ saving: false, savedFile: result?.savedFile || "", error: result?.error || (result ? "" : "Saving the recording timed out. The audio is in the recording folder as a WAV file.") })
}

export function isServiceRecording() {
    return !!session
}
