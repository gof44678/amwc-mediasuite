import { get } from "svelte/store"
import { activePopup, alertUpdates, isDev, popupData, special } from "./../stores"

interface UpdateData {
    latestVersion: string
    changelog: string
    hasUpdate: boolean
    downloadUrl: string
}

// AMWC MediaSuite updates come from the releases of its own (public) repository, never from FreeShow.
// Releases are published by the "Build & release" GitHub Actions workflow.
export const RELEASES_REPO = "gof44678/amwc-mediasuite"
export const RELEASES_PAGE = `https://github.com/${RELEASES_REPO}/releases/latest`

export async function getUpdateData(currentVersion: string, includeBeta: boolean): Promise<UpdateData> {
    const response = await fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases`)
    if (!response.ok) throw new Error(`Could not check for updates (${response.status})`)
    const data = await response.json()
    if (!Array.isArray(data)) throw new Error("Unexpected update response")

    const published = data.filter((a: any) => a.draft === false)
    const latestAll = published[0]
    const latestRelease = published.filter((a: any) => a.prerelease === false)[0] || latestAll
    const latest = includeBeta ? latestAll : latestRelease

    const latestVersion = (latest?.tag_name || "").replace(/^v/, "")

    return {
        latestVersion,
        changelog: latest?.body || "",
        hasUpdate: !!latestVersion && compareVersions(latestVersion, currentVersion) > 0,
        downloadUrl: latest?.html_url || RELEASES_PAGE
    }
}

// "1.2.0" > "1.1.9", "1.0.0" > "1.0.0-beta.2"
export function compareVersions(a: string, b: string) {
    const [mainA, preA = ""] = a.split("-")
    const [mainB, preB = ""] = b.split("-")
    const partsA = mainA.split(".").map((n) => Number(n) || 0)
    const partsB = mainB.split(".").map((n) => Number(n) || 0)

    for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
        const diff = (partsA[i] || 0) - (partsB[i] || 0)
        if (diff) return diff > 0 ? 1 : -1
    }

    // a release is newer than its pre-release
    if (preA === preB) return 0
    if (!preA) return 1
    if (!preB) return -1
    return preA.localeCompare(preB, undefined, { numeric: true }) > 0 ? 1 : -1
}

export function checkForUpdates(currentVersion: string) {
    if (get(isDev) || get(alertUpdates) === false) return
    const includeBeta = currentVersion.includes("-beta") || get(special).betaVersionAlert

    getUpdateData(currentVersion, includeBeta)
        .then(({ latestVersion, changelog, hasUpdate, downloadUrl }) => {
            if (get(activePopup) !== null) return
            if (!hasUpdate) return

            popupData.set({ changelog, latestVersion, downloadUrl })
            activePopup.set("new_update")
        })
        .catch((error) => {
            console.warn(error)
        })
}
