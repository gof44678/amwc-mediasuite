import { getContext, setContext } from "svelte"
import { get } from "svelte/store"
import type { ProjectShowRef } from "../../../../types/Projects"
import { categories, overlays, playerVideos, showsCache } from "../../../stores"
import { translateText } from "../../../utils/language"
import { loadShows } from "../../helpers/setShow"

// The show page lists every item in the active project in one scrollable column.
// Components rendered inside that list use this context to hide controls
// that only make sense for a single opened item (floating buttons, autoplay, etc.).

const IN_PROJECT_LIST = "inProjectList"

/** Call during component init in the list root */
export function setInProjectList() {
    setContext(IN_PROJECT_LIST, true)
}

/** Call during component init: true if rendered inside the scrolling project list */
export function isInProjectList(): boolean {
    return getContext<boolean>(IN_PROJECT_LIST) === true
}

// Scrolling through the list changes the active show, but that should not count as
// the user "opening" a show (e.g. it should not trigger "show opened" custom actions).
let scrollActivatedAt = 0
export function markScrollActivation() {
    scrollActivatedAt = Date.now()
}
export function wasScrollActivation() {
    return Date.now() - scrollActivatedAt < 200
}

export async function getAllProjectItems(projectShows: ProjectShowRef[]) {
    const showIds: string[] = projectShows.filter((a) => (a.type || "show") === "show").map((a) => a.id)
    await loadShows(showIds)

    // get names & icons
    projectShows = projectShows.map((a) => {
        if (typeof a !== "object") return a

        // same icon as ShowButton.svelte
        if ((a.type || "show") === "show") {
            const show = get(showsCache)[a.id] || {}
            a.name = show.name
            a.icon = get(categories)[show.category || ""]?.icon || ""
        } else if (a.type === "audio") {
            a.icon = "music"
        } else if (a.type === "overlay") {
            a.name = get(overlays)[a.id]?.name
            a.icon = "overlays"
        } else if (a.type === "player") {
            a.name = get(playerVideos)[a.id]?.name
        }

        if (!a.name) a.name = translateText("main.unnamed")
        if (!a.icon) a.icon = a.type

        return a
    })

    return projectShows
}
