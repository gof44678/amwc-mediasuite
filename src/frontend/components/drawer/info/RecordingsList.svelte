<!-- Previous recordings in a folder. Click to open, right click > "Show in folder" -->

<script lang="ts">
    import { Main } from "../../../../types/IPC/Main"
    import type { RecordingFile } from "../../../../types/Recording"
    import { requestMain, sendMain } from "../../../IPC/main"
    import { dictionary } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import Icon from "../../helpers/Icon.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"

    export let folder: string
    export let extensions: string[]
    export let icon = "microphone"
    // change to reload the list (e.g. after a recording is saved)
    export let refreshKey: any = null

    let files: RecordingFile[] = []
    $: if (folder || refreshKey !== undefined) loadFiles()
    async function loadFiles() {
        if (!folder) {
            files = []
            return
        }
        files = (await requestMain(Main.LIST_RECORDINGS, { folder, extensions, limit: 30 })) || []
    }

    function formatDate(time: number) {
        return new Date(time).toLocaleString(undefined, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
    }

    function formatSize(bytes: number) {
        if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toFixed(1) + " GB"
        return Math.max(0.1, bytes / 1024 ** 2).toFixed(1) + " MB"
    }
</script>

<div class="recordings">
    <p class="title">{translateText("recording.previous", $dictionary)}</p>

    {#if files.length}
        {#each files as file (file.path)}
            <div id={file.path} class="context #recording_file">
                <MaterialButton style="width: 100%;justify-content: start;font-weight: normal;padding: 4px 8px;" title={file.path} on:click={() => sendMain(Main.OPEN_FOLDER_PATH, file.path)}>
                    <Icon id={icon} white />
                    <span class="name">{file.name}</span>
                    <span class="meta">{formatDate(file.modified)} · {formatSize(file.size)}</span>
                </MaterialButton>
            </div>
        {/each}
    {:else}
        <p class="empty">{translateText("recording.no_recordings", $dictionary)}</p>
    {/if}
</div>

<style>
    .recordings {
        display: flex;
        flex-direction: column;
        gap: 1px;

        padding: 0 10px 10px;
    }

    .title {
        font-size: 0.8em;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        opacity: 0.5;
        padding: 6px 2px 4px;
        border-top: 1px solid var(--primary-lighter);
    }

    .name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-align: start;
    }
    .meta {
        flex-shrink: 0;
        font-size: 0.8em;
        opacity: 0.5;
    }

    .empty {
        font-size: 0.85em;
        opacity: 0.5;
        text-align: center;
        padding: 6px;
    }
</style>
