<script lang="ts">
    import { Main } from "../../../../types/IPC/Main"
    import { sendMain } from "../../../IPC/main"
    import { activePopup, popupData } from "../../../stores"
    import { RELEASES_PAGE } from "../../../utils/checkForUpdates"
    import T from "../../helpers/T.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import { registerPopupSubmit } from "../../../utils/popup"

    registerPopupSubmit(download)

    let changelog = ($popupData.changelog || "").replaceAll("\r\n", "<br>").replaceAll("-", "•")

    function download() {
        sendMain(Main.URL, $popupData.downloadUrl || RELEASES_PAGE)

        activePopup.set(null)
        popupData.set({})
    }
</script>

<MaterialButton variant="contained" icon="download" on:click={download}>
    <T id="about.download_latest" />
</MaterialButton>

<div class="changelog">
    <h3 style="color: var(--text);text-decoration: underline solid var(--secondary);"><T id="about.changes" /></h3>
    {@html changelog}
</div>

<style>
    .changelog {
        margin-top: 20px;
        max-height: 300px;
        overflow-y: auto;

        padding: 20px;
        background-color: var(--primary-darker);
        border-radius: 8px;
    }
</style>
