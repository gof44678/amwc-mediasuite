<script lang="ts">
    import { onDestroy, onMount } from "svelte"
    import { getAudioInputs, serviceRecorder, startServiceRecording, stopServiceRecording } from "../../../audio/serviceRecorder"
    import { dataPath, dictionary, special } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import T from "../../helpers/T.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialDropdown from "../../inputs/MaterialDropdown.svelte"
    import { formatDuration, getRecordingSettings } from "./recording"
    import RecordingsList from "./RecordingsList.svelte"

    // AUDIO INPUT

    let inputs: { value: string; label: string }[] = []
    async function updateInputs() {
        inputs = await getAudioInputs()
    }

    $: inputOptions = [{ value: "default", label: translateText("recording.default_input", $dictionary) }, ...inputs]
    $: selectedInput = $special.recordingInputDevice || "default"
    // the saved device is not connected right now
    $: inputMissing = selectedInput !== "default" && inputs.length > 0 && !inputs.some((a) => a.value === selectedInput)

    function setInput(value: string) {
        special.update((a) => {
            if (!value || value === "default") delete a.recordingInputDevice
            else a.recordingInputDevice = value
            return a
        })
    }

    // RECORDING

    $: state = $serviceRecorder
    $: recordingFolder = getRecordingSettings($special, $dataPath).folder
    let starting = false
    async function start() {
        starting = true
        await startServiceRecording()
        starting = false
        // device names are available once access is granted
        updateInputs()
    }

    let now = Date.now()
    let clockInterval: NodeJS.Timeout | null = null
    onMount(() => {
        updateInputs()
        navigator.mediaDevices?.addEventListener("devicechange", updateInputs)
        clockInterval = setInterval(() => (now = Date.now()), 500)
    })
    onDestroy(() => {
        navigator.mediaDevices?.removeEventListener("devicechange", updateInputs)
        if (clockInterval) clearInterval(clockInterval)
    })

    $: duration = state.recording ? formatDuration(now - state.startedAt) : "00:00:00"
    // show quieter signals too (simple curve instead of linear)
    $: levelPercent = Math.min(100, Math.sqrt(state.level) * 100)
</script>

<div class="control">
    <MaterialDropdown label="recording.input" value={selectedInput} options={inputOptions} disabled={state.recording || state.saving} on:change={(e) => setInput(e.detail)} />
    {#if inputMissing}
        <p class="info"><T id="recording.input_missing" /></p>
    {/if}

    <div class="indicator" class:active={state.recording}>
        <span class="dot" />
        <span class="label">{state.recording ? "REC" : translateText("recording.ready", $dictionary)}</span>
        <span class="time">{duration}</span>
    </div>

    {#if state.recording}
        <div class="meter" title={translateText("recording.level", $dictionary)}>
            <div class="bar" class:clip={state.level >= 0.99} style="width: {levelPercent}%;" />
        </div>
    {/if}

    {#if state.recording || state.saving}
        <MaterialButton variant="contained" icon="stop" style="width: 100%;padding: 12px;" red disabled={state.saving} on:click={stopServiceRecording}>
            {state.saving ? translateText("recording.saving", $dictionary) : translateText("recording.stop_recording", $dictionary)}
        </MaterialButton>
    {:else}
        <MaterialButton variant="outlined" icon="record" style="width: 100%;padding: 12px;" disabled={starting} on:click={start}>
            <T id="recording.start_recording" />
        </MaterialButton>
    {/if}

    {#if state.error}
        <p class="info error">{state.error}</p>
    {/if}
</div>

<RecordingsList folder={recordingFolder} extensions={["mp3", "wav"]} refreshKey={state.savedFile + state.recording + state.saving} />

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

    /* recording indicator */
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

    /* input level */
    .meter {
        height: 8px;
        border-radius: 4px;
        overflow: hidden;
        background-color: var(--primary-darker);
    }
    .bar {
        height: 100%;
        background-color: #22c55e;
        transition: width 0.1s linear;
    }
    .bar.clip {
        background-color: #ef4444;
    }

    @keyframes blink {
        50% {
            opacity: 0.35;
        }
    }
</style>
