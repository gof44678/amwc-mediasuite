// Service audio recorder & external recording apps (OBS Studio), controlled from the drawer info panel

export interface RecordingStartRequest {
    folder?: string
    fileName?: string // pattern, e.g. "DD-MM-YYYY FreeShow Audio"
    format?: "mp3" | "wav"
    sampleRate: number
    channels: number
}

export type RecordingStartResult = { id: string; filePath: string; error?: undefined } | { id?: undefined; filePath?: undefined; error: string }

export interface RecordingStopResult {
    savedFile?: string
    error?: string
}

export interface ExternalAppStatus {
    running: boolean
    error?: string
}

export interface RecordingFile {
    name: string
    path: string
    size: number
    modified: number
}
