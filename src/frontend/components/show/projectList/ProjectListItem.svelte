<script lang="ts">
    import type { ProjectShowRef } from "../../../../types/Projects"
    import { activeProject, activeShow, outLocked, outputs, projects, showsCache } from "../../../stores"
    import Capture from "../../drawer/live/Capture.svelte"
    import NdiStream from "../../drawer/live/NDIStream.svelte"
    import { getActiveOutputs, setOutput } from "../../helpers/output"
    import T from "../../helpers/T.svelte"
    import HoverButton from "../../inputs/HoverButton.svelte"
    import Camera from "../../output/Camera.svelte"
    import Center from "../../system/Center.svelte"
    import AudioPreview from "../AudioPreview.svelte"
    import EffectPreview from "../effect/EffectPreview.svelte"
    import FolderShow from "../folder/FolderShow.svelte"
    import MediaPreview from "../media/MediaPreview.svelte"
    import OverlayPreview from "../overlay/OverlayPreview.svelte"
    import PdfPreview from "../pdf/PdfPreview.svelte"
    import ProjectShowPlaceholder from "../placeholder/ProjectShowPlaceholder.svelte"
    import ShowNotes from "../ShowNotes.svelte"
    import Slides from "../Slides.svelte"

    export let show: ProjectShowRef
    $: type = show.type || "show"

    $: projectLayout = show.index !== undefined ? $projects[$activeProject || ""]?.shows?.[show.index]?.layout : undefined
    $: currentLayout = projectLayout !== undefined ? projectLayout : show.layout || $showsCache[show.id]?.settings?.activeLayout

    $: outputId = getActiveOutputs($outputs)[0]
    $: currentOutput = $outputs[outputId] || {}

    $: isActiveItem = $activeShow?.id === show.id && $activeShow?.index === show.index

    function playInput() {
        if (!$outLocked) setOutput("background", { id: show.id, type: show.type })
    }
</script>

{#if type === "video" || type === "image" || type === "player"}
    <div class="outline" class:active={(currentOutput?.out?.background?.path || currentOutput?.out?.background?.id) === show.id}>
        <MediaPreview projectShow={show} />
    </div>
{:else if type === "audio"}
    <AudioPreview active={show} />
{:else if type === "section"}
    {#if show.notes}
        <p class="notes">{show.notes}</p>
    {/if}
{:else if type === "overlay"}
    <div class="outline fixed" class:active={currentOutput?.out?.overlays?.includes(show.id)}>
        <OverlayPreview {show} />
    </div>
{:else if type === "effect"}
    <div class="outline fixed" class:active={currentOutput?.out?.effects?.includes(show.id)}>
        <EffectPreview {show} />
    </div>
{:else if type === "pdf"}
    <PdfPreview {show} index={show.index || 0} />
{:else if type === "folder"}
    <FolderShow path={show.id} index={show.index || 0} />
{:else if type === "camera" || type === "screen" || type === "ndi"}
    <div class="outline fixed" class:active={currentOutput?.out?.background?.id === show.id}>
        <HoverButton icon="play" size={10} on:click={playInput}>
            {#if type === "camera"}
                <Camera id={show.id} groupId={show.data?.groupId} class="media" preview />
            {:else if type === "screen"}
                <Capture screen={{ id: show.id, name: show.name || "" }} streams={[]} background />
            {:else}
                <NdiStream screen={{ id: show.id, name: show.name || "" }} background />
            {/if}
        </HoverButton>
    </div>
{:else if type === "show_placeholder"}
    <div class="fixed">
        {#if isActiveItem}
            <ProjectShowPlaceholder />
        {:else}
            <Center faded>
                <T id="main.unnamed" />
            </Center>
        {/if}
    </div>
{:else if type === "show"}
    <Slides showId={show.id} layout={currentLayout} projectIndex={show.index} />

    <ShowNotes specificShowId={show.id} layoutId={currentLayout} />
{:else}
    <p class="notes" style="text-transform: capitalize;opacity: 0.8;">{type}</p>
{/if}

<style>
    .notes {
        width: 100%;
        padding: 10px 15px;
    }

    .outline {
        padding: 2px;
    }
    .active {
        outline: 2px solid var(--secondary);
        outline-offset: -2px;
    }

    .fixed {
        position: relative;
        height: 250px;
    }
</style>
