// Settings for recording with Audacity / OBS (stored in the "special" settings store)

export const DEFAULT_RECORDING_FILE_NAME = "DD-MM-YYYY FreeShow Audio"

/** Default: the "Recordings" folder inside the FreeShow data folder */
export function getDefaultRecordingFolder(dataPath: string) {
    if (!dataPath) return ""
    const sep = dataPath.includes("\\") ? "\\" : "/"
    return `${dataPath.replace(/[/\\]$/, "")}${sep}Recordings`
}

export function getRecordingSettings(special: { [key: string]: any }, dataPath: string) {
    return {
        folder: (special.recordingFolder as string) || getDefaultRecordingFolder(dataPath),
        fileName: (special.recordingFileName as string) || DEFAULT_RECORDING_FILE_NAME,
        format: (special.recordingFormat as "mp3" | "wav") || "mp3",
        obsUseFolder: special.obsUseRecordingFolder !== false
    }
}

/** 3725000 -> "01:02:05" */
export function formatDuration(ms: number) {
    const total = Math.max(0, Math.floor(ms / 1000))
    const hours = Math.floor(total / 3600)
    const minutes = Math.floor((total % 3600) / 60)
    const seconds = total % 60
    return [hours, minutes, seconds].map((n) => n.toString().padStart(2, "0")).join(":")
}
