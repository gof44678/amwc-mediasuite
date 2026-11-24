// ----- FreeShow -----
// Launch external recording apps (OBS Studio) in the background

import { execFile, spawn } from "child_process"
import fs from "fs"
import path from "path"
import type { ExternalAppStatus } from "../../types/Recording"

const isWin = process.platform === "win32"
const isMac = process.platform === "darwin"

type AppId = "obs"

const APPS: { [key in AppId]: { macName: string; processName: { darwin: string; win32: string; linux: string }; winPaths: string[]; linuxCommand: string; args: string[] } } = {
    obs: {
        macName: "OBS",
        processName: { darwin: "OBS", win32: "obs64.exe", linux: "obs" },
        winPaths: ["obs-studio\\bin\\64bit\\obs64.exe"],
        linuxCommand: "obs",
        args: ["--minimize-to-tray"]
    }
}

// ---- PROCESS HELPERS ----

function run(command: string, args: string[]): Promise<{ ok: boolean; stdout: string; error?: string }> {
    return new Promise((resolve) => {
        execFile(command, args, { windowsHide: true }, (err, stdout, stderr) => {
            resolve({ ok: !err, stdout: stdout?.toString() || "", error: err ? stderr?.toString() || err.message : undefined })
        })
    })
}

export async function isAppRunning(id: AppId) {
    const name = APPS[id].processName[process.platform as "darwin" | "win32" | "linux"] || APPS[id].processName.linux

    if (isWin) {
        const result = await run("tasklist", ["/FI", `IMAGENAME eq ${name}`, "/NH"])
        return result.stdout.toLowerCase().includes(name.toLowerCase())
    }

    return (await run("pgrep", ["-x", name])).ok
}

function findWindowsExecutable(id: AppId) {
    const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs")].filter(Boolean) as string[]
    for (const root of roots) {
        for (const relative of APPS[id].winPaths) {
            const fullPath = path.join(root, relative)
            if (fs.existsSync(fullPath)) return fullPath
        }
    }
    return null
}

// start the app in the background (without taking focus where possible)
async function launchApp(id: AppId): Promise<string | undefined> {
    const app = APPS[id]

    if (isMac) {
        const result = await run("open", ["-g", "-a", app.macName, ...(app.args.length ? ["--args", ...app.args] : [])])
        if (!result.ok) return `Could not find ${app.macName}. Please check that it's installed in Applications.`
        return undefined
    }

    if (isWin) {
        const exe = findWindowsExecutable(id)
        if (!exe) return `Could not find ${app.macName}. Please check that it's installed in the default location.`
        // start minimized, in the app's own folder (OBS needs this to find its files)
        const child = spawn("cmd", ["/c", "start", '""', "/min", `"${exe}"`, ...app.args], { cwd: path.dirname(exe), detached: true, stdio: "ignore", windowsVerbatimArguments: true, windowsHide: true })
        child.unref()
        return undefined
    }

    try {
        const child = spawn(app.linuxCommand, app.args, { detached: true, stdio: "ignore" })
        child.on("error", () => null)
        child.unref()
    } catch {
        return `Could not start ${app.linuxCommand}. Please check that it's installed.`
    }

    return undefined
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// ---- OBS ----

export async function obsAppRequest(action: "status" | "launch"): Promise<ExternalAppStatus> {
    if (action === "launch" && !(await isAppRunning("obs"))) {
        const error = await launchApp("obs")
        if (error) return { running: false, error }

        const end = Date.now() + 30000
        while (Date.now() < end) {
            if (await isAppRunning("obs")) break
            await wait(1000)
        }
    }

    return { running: await isAppRunning("obs") }
}
