<!-- Recording controls in the drawer's right panel: service audio recorder or OBS Studio (stream/recording) -->

<script lang="ts">
    import { dictionary, special } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import AudioRecorderControl from "./AudioRecorderControl.svelte"
    import ObsControl from "./ObsControl.svelte"

    $: mode = $special.recordingPanelMode === "obs" ? "obs" : "audio"

    function setMode(value: "audio" | "obs") {
        special.update((a) => ({ ...a, recordingPanelMode: value }))
    }
</script>

<div class="panel">
    <div class="modes">
        <MaterialButton isActive={mode === "audio"} icon="microphone" style="flex: 1;" on:click={() => setMode("audio")} white={mode !== "audio"}>{translateText("recording.audio", $dictionary)}</MaterialButton>
        <MaterialButton isActive={mode === "obs"} icon="broadcast" style="flex: 1;" on:click={() => setMode("obs")} white={mode !== "obs"}>OBS</MaterialButton>
    </div>

    <div class="content">
        {#if mode === "audio"}
            <AudioRecorderControl />
        {:else}
            <ObsControl />
        {/if}
    </div>
</div>

<style>
    .panel {
        display: flex;
        flex-direction: column;
        flex: 1;
        overflow: hidden;
    }

    .modes {
        display: flex;
        flex-shrink: 0;
        border-bottom: 1px solid var(--primary-lighter);
    }
    .modes :global(button) {
        border-radius: 0;
    }

    .content {
        flex: 1;
        overflow-y: auto;
    }
</style>
