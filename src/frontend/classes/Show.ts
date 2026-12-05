import { get } from "svelte/store"
import { uid } from "uid"
import type { Show } from "../../types/Show"
import { _show } from "../components/helpers/shows"
import { activeShow, categories, templates } from "../stores"
import { translateText } from "../utils/language"

export class ShowObj implements Show {
    name: string
    origin?: string
    private?: boolean
    reference?: any
    category: any
    settings: any
    timestamps: any
    quickAccess?: any
    metadata?: {
        // override: boolean
        // display: string
        // template: string
        tags?: string[]
    }
    meta: any
    slides: any
    layouts: any
    media: any

    constructor(isPrivate = false, category: null | string = null, layoutId: string = uid(), created: number = new Date().getTime(), template: string | boolean = true) {
        if (template !== false) {
            // AMWC: start with the theme of the show's category (unless a specific template is given)
            const categoryTemplate = get(categories)[category || ""]?.template || ""
            if (typeof template !== "string" && get(templates)[categoryTemplate]) template = categoryTemplate
            // get template from active show (if it's not default with the "Header" template)
            else if (typeof template !== "string" && get(activeShow)?.id !== "default") template = _show().get("settings.template") || null
            else if (template === true) template = ""
        }

        this.name = ""
        this.private = isPrivate
        this.category = category
        this.settings = { activeLayout: layoutId, template }
        this.timestamps = {
            created,
            modified: null,
            used: null
        }
        this.quickAccess = {}
        this.meta = {}
        this.slides = {}
        this.layouts = { [layoutId]: { name: translateText("example.default"), notes: "", slides: [] } }
        this.media = {}
    }
}
