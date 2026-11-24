<script lang="ts">
    import { forceClock } from "../../../stores"
    import Icon from "../../helpers/Icon.svelte"
    import FloatingInputs from "../../input/FloatingInputs.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import Center from "../../system/Center.svelte"
    import Clock from "../../system/Clock.svelte"
    import Date from "../../system/Date.svelte"
    import AudioInfo from "./AudioInfo.svelte"
    import RecordingPanel from "./RecordingPanel.svelte"
    import ScriptureInfo from "./ScriptureInfo.svelte"

    export let id: string

    // these tabs have their own controls here, all others show the recording controls (Audacity/OBS)
    const hasOptions = ["scripture"]
    let optionsOpen = false
    $: if (id) optionsOpen = false
</script>

<div class="main {id === 'scripture' || id === 'audio' ? 'context #drawer_info' : ''}">
    {#if $forceClock}
        <Center>
            <Clock seconds />
            <Date />
        </Center>
    {:else if id === "audio"}
        <AudioInfo />
    {:else if id === "scripture"}
        <ScriptureInfo {optionsOpen} />
    {:else}
        <RecordingPanel />
    {/if}

    {#if !$forceClock && hasOptions.includes(id)}
        <FloatingInputs round>
            <MaterialButton isActive={optionsOpen} title="edit.options" on:click={() => (optionsOpen = !optionsOpen)}>
                <Icon size={1.1} id="options" white={!optionsOpen} />
            </MaterialButton>
        </FloatingInputs>
    {/if}
</div>

<style>
    div {
        display: flex;
        flex-direction: column;
        flex: 1;
        overflow-y: auto;
    }

    div :global(h2) {
        color: var(--text);
    }
</style>
