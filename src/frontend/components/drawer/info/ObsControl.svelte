<script lang="ts">
    import { onDestroy, onMount } from "svelte"
    import { Main } from "../../../../types/IPC/Main"
    import { requestMain } from "../../../IPC/main"
    import { dataPath, dictionary, obsData, special } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import { connectToOBS } from "../../../utils/obsTalk"
    import T from "../../helpers/T.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialDropdown from "../../inputs/MaterialDropdown.svelte"
    import { formatDuration, getRecordingSettings } from "./recording"
    import RecordingsList from "./RecordingsList.svelte"

    const LISTENER_KEY = "drawer_recording_panel"

    let running: boolean | null = null
    let launching = false
    let connecting = false
    let autoConnect = true
    let errorMessage = ""

    let obs: Awaited<ReturnType<typeof connectToOBS>> | null = null
    $: connected = !!$obsData.connected

    // output state; durations are counted locally from the last known OBS duration
    let streaming = false
    let streamStartedAt = 0
    let recording = false
    let recordStartedAt = 0
    let pendingStream = false
    let pendingRecord = false

    // SCENES
    let scenes: string[] = []
    let currentScene = ""
    function setScene(sceneName: string) {
        if (!obs?.isConnected || !sceneName || sceneName === currentScene) return
        currentScene = sceneName
        obs.call("SetCurrentProgramScene", { sceneName })
    }

    $: settings = getRecordingSettings($special, $dataPath)

    // PREVIOUS RECORDINGS (OBS's record folder, remembered for when OBS is not running)
    const OBS_VIDEO_EXTENSIONS = ["mkv", "mp4", "mov", "flv", "ts", "m3u8", "webm"]
    $: obsRecordingsFolder = ($special.obsRecordDirectory as string) || (settings.obsUseFolder ? settings.folder : "")
    let recordingsRefresh = 0
    function setRecordDirectory(directory: string) {
        if (!directory || directory === $special.obsRecordDirectory) return
        special.update((a) => ({ ...a, obsRecordDirectory: directory }))
    }

    async function checkRunning() {
        const result = await requestMain(Main.OBS_APP, "status")
        if (!result) return
        running = result.running

        // connect automatically once OBS is running (stop retrying after a failed attempt, e.g. a cancelled password prompt)
        if (running && !connected && autoConnect && !connecting) connect()
    }

    async function launch() {
        launching = true
        errorMessage = ""
        const result = await requestMain(Main.OBS_APP, "launch", undefined, 45000)
        launching = false
        if (!result) return

        running = result.running
        if (result.error) errorMessage = result.error

        autoConnect = true
        // give the OBS WebSocket server a moment to start
        if (running) setTimeout(connect, 3000)
    }

    async function connect() {
        if (connecting) return
        connecting = true

        obs = await connectToOBS()
        connecting = false

        if (!obs.isConnected) {
            autoConnect = false
            errorMessage = translateText("recording.obs_connect_failed", $dictionary)
            return
        }

        errorMessage = ""
        setupListeners()
        obs.call("GetStreamStatus")
        obs.call("GetRecordStatus")
        obs.call("GetRecordDirectory")
        obs.call("GetSceneList")
    }

    function setupListeners() {
        if (!obs) return

        obs.onStateChange((isConnected) => {
            if (!isConnected) {
                streaming = false
                recording = false
            }
        }, LISTENER_KEY)

        obs.listen((msg: any) => {
            // request responses
            if (msg.op === 7 && msg.d) {
                const res = msg.d.responseData || {}
                const failed = msg.d.requestStatus?.result === false

                switch (msg.d.requestType) {
                    case "GetStreamStatus":
                        streaming = !!res.outputActive
                        streamStartedAt = Date.now() - (res.outputDuration || 0)
                        break
                    case "GetRecordStatus":
                        recording = !!res.outputActive
                        recordStartedAt = Date.now() - (res.outputDuration || 0)
                        break
                    case "GetSceneList":
                        // same order as in OBS (top to bottom)
                        scenes = (res.scenes || [])
                            .slice()
                            .sort((a: any, b: any) => b.sceneIndex - a.sceneIndex)
                            .map((scene: any) => scene.sceneName)
                        currentScene = res.currentProgramSceneName || ""
                        break
                    case "SetCurrentProgramScene":
                        if (failed) {
                            errorMessage = msg.d.requestStatus?.comment || translateText("recording.obs_request_failed", $dictionary)
                            obs?.call("GetSceneList")
                        }
                        break
                    case "GetRecordDirectory":
                        setRecordDirectory(res.recordDirectory)
                        break
                    case "SetRecordDirectory":
                        obs?.call("GetRecordDirectory")
                        break
                    case "StartStream":
                    case "StopStream":
                        pendingStream = false
                        if (failed) errorMessage = msg.d.requestStatus?.comment || translateText("recording.obs_request_failed", $dictionary)
                        break
                    case "StartRecord":
                    case "StopRecord":
                        pendingRecord = false
                        if (failed) errorMessage = msg.d.requestStatus?.comment || translateText("recording.obs_request_failed", $dictionary)
                        break
                }
            }

            // events
            if (msg.op === 5 && msg.d) {
                const evt = msg.d.eventData || {}
                switch (msg.d.eventType) {
                    case "CurrentProgramSceneChanged":
                        currentScene = evt.sceneName || ""
                        break
                    case "SceneListChanged":
                    case "SceneNameChanged":
                    case "SceneCreated":
                    case "SceneRemoved":
                        obs?.call("GetSceneList")
                        break
                    case "StreamStateChanged":
                        streaming = !!evt.outputActive
                        if (evt.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED") streamStartedAt = Date.now()
                        if (evt.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED" || evt.outputState === "OBS_WEBSOCKET_OUTPUT_STOPPED") pendingStream = false
                        break
                    case "RecordStateChanged":
                        recording = !!evt.outputActive
                        if (evt.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED") recordStartedAt = Date.now()
                        if (evt.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED" || evt.outputState === "OBS_WEBSOCKET_OUTPUT_STOPPED") pendingRecord = false
                        // the file is saved: refresh the list of recordings
                        if (evt.outputState === "OBS_WEBSOCKET_OUTPUT_STOPPED") {
                            if (evt.outputPath) setRecordDirectory(evt.outputPath.replace(/[/\\][^/\\]*$/, ""))
                            setTimeout(() => recordingsRefresh++, 1000)
                        }
                        break
                }
            }
        }, LISTENER_KEY)
    }

    function toggleStream() {
        if (!obs?.isConnected) return
        errorMessage = ""
        pendingStream = true
        obs.call(streaming ? "StopStream" : "StartStream")
    }

    function toggleRecord() {
        if (!obs?.isConnected) return
        errorMessage = ""
        pendingRecord = true

        if (!recording && settings.obsUseFolder && settings.folder) {
            // save to the same folder as the Audacity recordings (needs OBS 30+, ignored by older versions)
            obs.call("SetRecordDirectory", { recordDirectory: settings.folder })
        }

        obs.call(recording ? "StopRecord" : "StartRecord")
    }

    let statusInterval: NodeJS.Timeout | null = null
    let now = Date.now()
    let clockInterval: NodeJS.Timeout | null = null
    onMount(() => {
        checkRunning()
        statusInterval = setInterval(() => {
            if (!launching) checkRunning()
        }, 3000)
        clockInterval = setInterval(() => (now = Date.now()), 500)

        // already connected (e.g. from the OBS functions tab)
        if ($obsData.connected) connect()
    })
    onDestroy(() => {
        if (statusInterval) clearInterval(statusInterval)
        if (clockInterval) clearInterval(clockInterval)
    })

    // OBS was closed
    $: if (running === false) autoConnect = true
</script>

<div class="control">
    {#if running === null}
        <p class="info"><T id="recording.loading" /></p>
    {:else if !running}
        <MaterialButton variant="outlined" icon="play" style="width: 100%;padding: 12px;" disabled={launching} on:click={launch}>
            {launching ? translateText("recording.launching", $dictionary) : translateText("recording.launch_obs", $dictionary)}
        </MaterialButton>
    {:else if !connected}
        <p class="info">{connecting ? translateText("recording.connecting", $dictionary) : errorMessage || translateText("recording.obs_not_connected", $dictionary)}</p>
        <MaterialButton variant="outlined" icon="refresh" style="width: 100%;" disabled={connecting} on:click={connect}>
            <T id="recording.connect" />
        </MaterialButton>
    {:else}
        <!-- scene -->
        <MaterialDropdown label="recording.obs_scene" value={currentScene} options={scenes.map((scene) => ({ value: scene, label: scene }))} disabled={!scenes.length} on:change={(e) => setScene(e.detail)} />

        <!-- streaming -->
        <div class="indicator" class:active={streaming}>
            <span class="dot" />
            <span class="label">LIVE</span>
            <span class="time">{streaming ? formatDuration(now - streamStartedAt) : "00:00:00"}</span>
        </div>
        <MaterialButton variant={streaming ? "contained" : "outlined"} icon={streaming ? "stop" : "broadcast"} style="width: 100%;padding: 10px;" red={streaming} disabled={pendingStream} on:click={toggleStream}>
            {streaming ? translateText("recording.stop_streaming", $dictionary) : translateText("recording.start_streaming", $dictionary)}
        </MaterialButton>

        <!-- recording -->
        <div class="indicator" class:active={recording} style="margin-top: 6px;">
            <span class="dot" />
            <span class="label">REC</span>
            <span class="time">{recording ? formatDuration(now - recordStartedAt) : "00:00:00"}</span>
        </div>
        <MaterialButton variant={recording ? "contained" : "outlined"} icon={recording ? "stop" : "record"} style="width: 100%;padding: 10px;" red={recording} disabled={pendingRecord} on:click={toggleRecord}>
            {recording ? translateText("recording.stop_recording", $dictionary) : translateText("recording.start_recording", $dictionary)}
        </MaterialButton>
    {/if}

    {#if errorMessage && connected}
        <p class="info error">{errorMessage}</p>
    {/if}
    {#if errorMessage && !running}
        <p class="info error">{errorMessage}</p>
    {/if}
</div>

{#if obsRecordingsFolder}
    <RecordingsList folder={obsRecordingsFolder} extensions={OBS_VIDEO_EXTENSIONS} icon="record" refreshKey={recordingsRefresh} />
{/if}

<style>
    .control {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
    }

    .info {
        opacity: 0.7;
        font-size: 0.9em;
        white-space: normal;
        text-align: center;
    }
    .info.error {
        color: #ff8080;
        opacity: 1;
    }

    .indicator {
        display: flex;
        align-items: center;
        gap: 8px;

        padding: 8px 12px;
        border-radius: 8px;
        background-color: var(--primary-darker);
    }
    .dot {
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background-color: rgb(255 255 255 / 0.2);
    }
    .indicator.active .dot {
        background-color: #ef4444;
        box-shadow: 0 0 8px #ef4444;
        animation: blink 1.2s ease-in-out infinite;
    }
    .label {
        font-weight: 700;
        letter-spacing: 0.05em;
        opacity: 0.6;
    }
    .indicator.active .label {
        opacity: 1;
        color: #ef4444;
    }
    .time {
        margin-inline-start: auto;
        font-family: monospace;
        font-size: 1.3em;
    }

    @keyframes blink {
        50% {
            opacity: 0.35;
        }
    }
</style>
