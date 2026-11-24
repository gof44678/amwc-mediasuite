<!-- Lists every item in the active project in one scrollable column.
     Scrolling (or interacting with an item) makes that item the active show,
     so the rest of the UI (tools, layouts bar, notes, timeline) follows along. -->

<script lang="ts">
    import { onDestroy, onMount } from "svelte"
    import type { ProjectShowRef } from "../../../../types/Projects"
    import { activeProject, activeRename, activeShow, outputs, projects } from "../../../stores"
    import { hasNewerUpdate } from "../../../utils/common"
    import { getAccess } from "../../../utils/profile"
    import Icon from "../../helpers/Icon.svelte"
    import { getActiveOutputs } from "../../helpers/output"
    import T from "../../helpers/T.svelte"
    import HiddenInput from "../../inputs/HiddenInput.svelte"
    import Loader from "../../main/Loader.svelte"
    import Center from "../../system/Center.svelte"
    import { openProjectItem, renameProjectSection } from "../project"
    import ShowHeader from "../ShowHeader.svelte"
    import { getAllProjectItems, markScrollActivation, setInProjectList } from "./projectList"
    import ProjectListItem from "./ProjectListItem.svelte"

    setInProjectList()

    $: projectId = $activeProject || ""
    $: project = $projects[projectId]

    let scrollElem: HTMLElement | undefined
    let listElem: HTMLElement | undefined
    let fromTop = 0

    // wait for the list to re-render after project changes (e.g. reordering) before auto scrolling
    let projectUpdating: NodeJS.Timeout | null = null
    $: if (project?.shows) projectChanged()
    function projectChanged() {
        if (projectUpdating) clearTimeout(projectUpdating)
        projectUpdating = setTimeout(() => {
            projectUpdating = null
            if (isScrolling) clearTimeout(isScrolling)
            isScrolling = null
            scrollToActive()
        }, 100)
    }

    $: outputId = getActiveOutputs($outputs, true, true, true)[0] || ""
    $: output = $outputs[outputId]
    $: outputShowId = output?.out?.slide?.id
    $: outputShowLayout = output?.out?.slide?.layout
    $: outputShowProjectIndex = output?.out?.slide?.projectIndex
    $: outputIndex = output?.out?.slide?.index

    $: active = $activeShow
    let scrollingToActive: NodeJS.Timeout | null = null
    let previousId = ""
    // auto scroll to the active item when it, or the output, changes
    $: if (active || outputIndex !== undefined) scrollToActive()
    async function scrollToActive() {
        if (!listElem || !scrollElem || isScrolling || projectUpdating) return
        // the user just clicked inside the list, so the item is already in view
        if (Date.now() - pointerActivatedAt < 500) return

        // wait until both output and active has updated if they update at mostly the same time
        if (await hasNewerUpdate("PROJECT_LIST_SCROLL")) return
        if (!listElem || !scrollElem || !active) return

        let currentId = active.id
        let slideIndex = active.id === outputShowId ? outputIndex || 0 : 0
        let currentType = active.type

        let index = active.index
        if (index === undefined) {
            if (outputShowProjectIndex !== undefined) {
                index = outputShowProjectIndex
            } else {
                if (outputShowId) currentId = outputShowId
                if (outputShowId) currentType = undefined
                index = getProjectItemIndex(currentId, currentType, outputShowLayout)
            }
        }

        if (index < 0) return

        if (!outputShowId && previousId && previousId === currentId) return
        previousId = currentId

        const elem = listElem.querySelector("#" + getElemId(currentId, index)) as HTMLElement
        if (!elem) return
        const elemTop = elem.offsetTop || 0
        const slide = elem.querySelector(".grid")?.children[slideIndex] as HTMLElement
        const slideTop = slide ? elemTop + slide.offsetTop : elemTop

        // don't scroll if already visible
        const currentScrollPos = scrollElem.scrollTop
        const currentViewHeight = scrollElem.clientHeight
        if (slideTop - currentScrollPos > -250 && slideTop - currentScrollPos < currentViewHeight - 200) return

        // ignore scroll events caused by the smooth scrolling
        if (scrollingToActive) clearTimeout(scrollingToActive)
        scrollingToActive = setTimeout(() => {
            scrollingToActive = null
        }, 3000)

        const MARGIN = 5
        scrollElem.scrollTo(0, slideTop - fromTop - MARGIN)
    }

    function getProjectItemIndex(id: string, type?: string, layout?: string) {
        const shows = project?.shows || []

        // Match the exact item first when we know the type/layout.
        let index = shows.findIndex((item) => item.id === id && (!type || item.type === type) && (!layout || item.layout === layout))
        if (index !== -1) return index

        // Fallbacks keep media and other non-show items scrollable.
        index = shows.findIndex((item) => item.id === id && (!type || item.type === type))
        if (index !== -1) return index

        index = shows.findIndex((item) => item.id === id && (!layout || item.layout === layout))
        if (index !== -1) return index

        return shows.findIndex((item) => item.id === id)
    }

    $: if (listElem && scrollElem) listReady()
    function listReady() {
        fromTop = (listElem?.children[0] as HTMLElement)?.offsetTop || 0
        // center the initially active item
        scrollToActive()
    }

    // make the item at the top of the view the active show
    let isScrolling: NodeJS.Timeout | null = null
    function scrolling() {
        if (scrollingToActive || !listElem || !scrollElem || !project?.shows || projectUpdating) return

        if (isScrolling) clearTimeout(isScrolling)
        isScrolling = setTimeout(() => {
            isScrolling = null
        }, 500)

        const scrollTop = scrollElem.scrollTop

        let focusedIndex = -1
        listElem.querySelectorAll(".projectItem").forEach((a) => {
            const top = (a as HTMLElement).offsetTop - fromTop
            if (top <= scrollTop) focusedIndex = Number((a as HTMLElement).dataset.index)
        })
        // at the very top, the first item is active
        if (focusedIndex < 0 && project.shows.length) focusedIndex = 0

        if (focusedIndex < 0 || !project.shows[focusedIndex]) return
        if ($activeShow?.index === focusedIndex && $activeShow?.id === project.shows[focusedIndex].id) return

        markScrollActivation()
        openProjectItem(projectId, focusedIndex)
    }

    // any interaction with an item (clicking a slide, right clicking, dragging) makes it active,
    // so actions that use the "active show" target the item the user is working with
    let pointerActivatedAt = 0
    function itemPointerDown(index: number) {
        const item = project?.shows?.[index]
        if (!item) return
        if ($activeShow?.index === index && $activeShow?.id === item.id) return

        pointerActivatedAt = Date.now()
        openProjectItem(projectId, index)
    }

    // SECTION TITLES (click or right click > Rename to rename)

    const projectsReadOnly = getAccess("projects").global === "read"
    $: canRenameSections = !projectsReadOnly && !project?.sectionsLocked

    function sectionTitleClick(e: MouseEvent, sectionId: string) {
        if (!canRenameSections || (e.target as HTMLElement)?.closest("input")) return
        activeRename.set("sectiontitle_" + sectionId)
    }

    function getElemId(id: string, index: number) {
        if (typeof id !== "string") return ""
        return "item_" + id.replace(/[^a-zA-Z0-9]+/g, "") + "_" + index
    }

    // don't refresh the list unless the item order changes
    let projectItemsList: ProjectShowRef[] = []
    onMount(updateProjectItemsList)
    $: projectItems = (project?.shows || []).map((a) => a.id || a.name).join(",")
    $: if (projectItems) updateProjectItemsList()
    function updateProjectItemsList() {
        projectItemsList = project?.shows || []
    }

    onDestroy(() => {
        if (projectUpdating) clearTimeout(projectUpdating)
        if (scrollingToActive) clearTimeout(scrollingToActive)
        if (isScrolling) clearTimeout(isScrolling)
    })
</script>

<div class="scroller" bind:this={scrollElem} on:scroll={scrolling}>
    {#await getAllProjectItems(projectItemsList)}
        <Center>
            <Loader />
        </Center>
    {:then list}
        {#if list.length}
            <div class="list" bind:this={listElem}>
                {#each list as item, i}
                    <div id={getElemId(item.id, i)} class="projectItem" data-index={i} on:pointerdown|capture={() => itemPointerDown(i)}>
                        {#if (item?.type || "show") === "show"}
                            <ShowHeader showId={item.id} projectIndex={i} />
                        {:else if item.type === "section"}
                            <!-- live name (the list items are only refreshed when the order changes) -->
                            {@const sectionName = project?.shows?.[i]?.name || ""}
                            <div id={item.id} class="name sectionTitle {canRenameSections ? 'context #section_title' : ''}" class:renamable={canRenameSections} style={item.color ? `border-bottom: 2px solid ${item.color}` : ""} role="none" on:click={(e) => sectionTitleClick(e, item.id)}>
                                <Icon id={item.icon || "section"} white right />
                                <HiddenInput value={sectionName} id={"sectiontitle_" + item.id} style="margin: 0;" allowEmpty={false} allowEdit={canRenameSections} on:edit={(e) => renameProjectSection(item.id, e.detail.value)} />
                            </div>
                        {:else}
                            <div class="name" style={item.color ? `border-bottom: 2px solid ${item.color}` : ""}>
                                <Icon id={item.icon || "noIcon"} white right />
                                <p>{item.name}</p>
                            </div>
                        {/if}

                        <ProjectListItem show={{ ...item, index: i }} />
                    </div>
                {/each}
            </div>
        {:else}
            <Center faded>
                <T id="empty.general" />
            </Center>
        {/if}
    {/await}
</div>

<style>
    .scroller {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        scroll-behavior: smooth;
    }

    .list {
        display: flex;
        flex-direction: column;
    }

    .sectionTitle.renamable {
        cursor: text;
    }

    .name {
        width: 100%;
        background-color: var(--primary-darkest);
        padding: 4px 8px;
        font-weight: 600;

        display: flex;
        align-items: center;
    }
</style>
