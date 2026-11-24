<!-- Library search input, shown at the bottom of the left panel. Results are shown in the drawer (Drawer.svelte). -->

<script lang="ts">
    import { activeDrawerTab, activePopup, activeTriggerFunction, dictionary, drawerSearch, scriptureSettings } from "../../stores"
    import { translateText } from "../../utils/language"
    import Icon from "../helpers/Icon.svelte"
    import { selectTextOnFocus } from "../helpers/inputActions"
    import Button from "../inputs/Button.svelte"
    import { addScriptureToProject, searchScriptureReference, type ScriptureSearchResult } from "./bible/scriptureSearch"

    let searchElem: HTMLInputElement | undefined

    // single space normalization for search input
    const removeWhitespace = (v: string) => v.trim().replace(/\s+/g, " ")
    function input(e: Event) {
        const value = (e.target as HTMLInputElement).value
        drawerSearch.set(removeWhitespace(value) + (value.endsWith(" ") ? " " : ""))
    }

    // SCRIPTURE: "John 3:16", "Matt 5:15-17 MEV" can be added to the project directly

    let scripture: ScriptureSearchResult = null
    let scriptureTimeout: NodeJS.Timeout | null = null
    let addingScripture = false
    // (the scripture tab has its own reference search in this input)
    $: findScripture($drawerSearch, $activeDrawerTab)
    function findScripture(value: string, drawerTab: string) {
        if (scriptureTimeout) clearTimeout(scriptureTimeout)
        if (!value.trim() || drawerTab === "scripture") {
            scripture = null
            return
        }

        scriptureTimeout = setTimeout(async () => {
            const result = await searchScriptureReference(value)
            // ignore results for an older search value
            if (value === $drawerSearch) scripture = result
        }, 250)
    }

    async function addScripture() {
        if (!scripture?.match || addingScripture) return
        addingScripture = true

        const added = await addScriptureToProject(scripture.match)
        addingScripture = false
        if (added) drawerSearch.set("")
    }

    function keydown(e: KeyboardEvent) {
        // Enter adds the scripture (instead of the first show match)
        if (e.key === "Enter" && scripture?.match && !e.ctrlKey && !e.metaKey) {
            e.preventDefault()
            e.stopPropagation()
            addScripture()
            return
        }

        if (e.key === "Escape") {
            drawerSearch.set("")
            searchElem?.blur()
        }
    }

    function clear() {
        drawerSearch.set("")
        searchElem?.focus()
    }

    // Ctrl+F & other "focus search" triggers
    $: if ($activeTriggerFunction === "drawer_search") setTimeout(() => searchElem?.focus(), 10)
</script>

<div class="drawer_search_bar">
    {#if scripture && $drawerSearch.trim()}
        <!-- scripture reference suggestion -->
        <div class="scripture" class:error={!!scripture.error}>
            {#if scripture.match}
                <Button style="width: 100%;justify-content: start;padding: 6px 10px;" title={translateText("library_search.add_scripture_tip", $dictionary)} disabled={addingScripture} on:click={addScripture}>
                    <Icon id="scripture" size={1.1} white right />
                    <span class="label">{translateText("library_search.add_scripture", $dictionary)}: <b>{scripture.match.label}</b></span>
                    <span class="key">Enter</span>
                </Button>
            {:else}
                <Icon id="scripture" size={1.1} white right />
                <span class="label">{scripture.error}</span>
            {/if}
        </div>
    {/if}

    <Icon id="search" size={1.1} white style="position: absolute;left: 10px;opacity: 0.6;pointer-events: none;" />

    <input bind:this={searchElem} class="search edit drawer_search" type="text" placeholder={translateText("main.search...", $dictionary)} data-title={translateText("tabs.search_tip [Ctrl+F]", $dictionary)} value={$drawerSearch} on:input={input} on:keydown={keydown} use:selectTextOnFocus />

    {#if $activeDrawerTab === "scripture"}
        <div class="action autocomplete">
            <Icon id="autofill" white />
        </div>
        <div class="action options">
            <Button style="height: 100%;" title={translateText("edit.options", $dictionary)} on:click={() => activePopup.set("drawer_search_options")}>
                <Icon id="options" white={!$scriptureSettings.enterSwapped} />
            </Button>
        </div>
    {/if}

    {#if $drawerSearch.length}
        <div class="action">
            <Button style="height: 100%;" title={translateText("clear.search", $dictionary)} on:click={clear}>
                <Icon id="clear" white />
            </Button>
        </div>
    {/if}
</div>

<style>
    .drawer_search_bar {
        position: relative;
        display: flex;
        align-items: center;

        height: 40px;
        flex-shrink: 0;
        padding: 4px;

        background-color: var(--primary-darkest);
        border-top: 1px solid var(--primary-lighter);
    }

    .scripture {
        position: absolute;
        bottom: 100%;
        left: 4px;
        right: 4px;
        z-index: 10;

        display: flex;
        align-items: center;

        background-color: var(--primary-darker);
        border: 1px solid var(--secondary);
        border-radius: 6px;
        box-shadow: 0 2px 8px rgb(0 0 0 / 0.4);
    }
    .scripture.error {
        border-color: var(--primary-lighter);
        padding: 6px 10px;
        opacity: 0.8;
        font-size: 0.9em;
    }
    .scripture .label {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-align: start;
    }
    .scripture .key {
        font-size: 0.75em;
        opacity: 0.5;
        border: 1px solid currentColor;
        border-radius: 3px;
        padding: 0 4px;
        margin-inline-start: 6px;
    }

    .search {
        flex: 1;
        height: 100%;
        min-width: 0;

        background-color: rgb(0 0 0 / 0.2);
        color: var(--text);
        font-size: inherit;
        font-family: inherit;

        padding: 0 8px;
        padding-left: 32px;
        padding-right: 40px;
        border: none;
        border-radius: 4px;
    }
    .search:active,
    .search:focus {
        outline: 2px solid var(--secondary);
        outline-offset: -2px;
    }
    .search::placeholder {
        color: inherit;
        opacity: 0.4;
    }

    .action {
        position: absolute;
        right: 4px;
        height: calc(100% - 8px);
        z-index: 1;
    }
    .action.options {
        right: 44px;
    }
    .action.autocomplete {
        right: 94px;
        display: flex;
        align-items: center;
        opacity: 0.2;
        pointer-events: none;
    }
</style>
