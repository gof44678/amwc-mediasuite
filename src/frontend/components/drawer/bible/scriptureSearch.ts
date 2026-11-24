// Add scripture to the project from the library search bar, e.g. "Matt 5:15", "Matthew 5:15-17", "Psalm 23", "John 3:16 MEV".
// Every verse gets its own slide, and long verses are split so a slide has at most MAX_LINES lines.

import { get } from "svelte/store"
import { activeProject, activeScripture, activeShow, drawerTabsData, scriptures, scriptureSettings } from "../../../stores"
import { clone } from "../../helpers/array"
import { history } from "../../helpers/history"
import { getActiveScripturesContent, getScriptureShow, getScriptureTemplateId, getShortBibleName, getSmartSplitDimensionsFromTemplate, loadJsonBible, type BibleInstance } from "./scripture"

const MAX_LINES = 5

export interface ScriptureSearchMatch {
    bibleId: string
    bibleName: string
    bookNumber: number
    bookName: string
    chapter: number
    verses: number[]
    label: string // e.g. "Matthew 5:15-17 (MEV)"
}

export type ScriptureSearchResult = { match: ScriptureSearchMatch; error?: undefined } | { match?: undefined; error: string } | null

// ---- PARSING ----

// "1 John 3:16-18, 20 MEV" -> book: "1 John", chapter: 3, verses: "16-18, 20", version: "MEV"
const REFERENCE_REGEX = /^\s*((?:[1-3]\s*)?[^\d\s][^\d]*?)\.?\s*(\d+)(?:\s*[:.,]\s*(\d+(?:\s*[-–,]\s*\d+)*))?\s*(.*?)\s*$/

export function parseReference(value: string) {
    const match = value.match(REFERENCE_REGEX)
    if (!match) return null

    const [, book, chapter, verses = "", version = ""] = match
    // something like "Amazing Grace" (no numbers) is not a reference
    if (!book.trim() || !chapter) return null

    return { book: book.trim(), chapter: Number(chapter), verses: parseVerses(verses), version: version.trim() }
}

function parseVerses(value: string) {
    const verses: number[] = []
    value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .forEach((part) => {
            const [start, end] = part.split(/\s*[-–]\s*/).map(Number)
            if (!start) return
            if (!end || end < start) verses.push(start)
            else for (let i = start; i <= end && i - start < 200; i++) verses.push(i)
        })

    return [...new Set(verses)].sort((a, b) => a - b)
}

const normalize = (value: string) => value.toLowerCase().replace(/[\s.'’]/g, "")

// common English abbreviations (book number -> names), in addition to each Bible's own book names & abbreviations
const ENGLISH_ABBREVIATIONS: { [book: number]: string[] } = {
    1: ["gen", "ge", "gn"],
    2: ["exod", "exo", "ex"],
    3: ["lev", "le", "lv"],
    4: ["num", "nu", "nm", "nb"],
    5: ["deut", "de", "dt"],
    6: ["josh", "jos", "jsh"],
    7: ["judg", "jdg", "jg", "jdgs"],
    8: ["ruth", "rth", "ru"],
    9: ["1sam", "1sa", "1sm", "1s", "isam"],
    10: ["2sam", "2sa", "2sm", "2s", "iisam"],
    11: ["1kgs", "1ki", "1kg", "1k", "ikgs"],
    12: ["2kgs", "2ki", "2kg", "2k", "iikgs"],
    13: ["1chr", "1ch", "1chron", "ichr"],
    14: ["2chr", "2ch", "2chron", "iichr"],
    15: ["ezra", "ezr"],
    16: ["neh", "ne"],
    17: ["esth", "est", "es"],
    18: ["job", "jb"],
    19: ["ps", "psa", "psm", "pss", "psalm", "psalms"],
    20: ["prov", "pro", "prv", "pr"],
    21: ["eccl", "ecc", "eccles", "ec", "qoh"],
    22: ["song", "sos", "so", "sg", "songofsongs", "songofsolomon", "canticles"],
    23: ["isa", "is"],
    24: ["jer", "je", "jr"],
    25: ["lam", "la"],
    26: ["ezek", "eze", "ezk"],
    27: ["dan", "da", "dn"],
    28: ["hos", "ho"],
    29: ["joel", "jl"],
    30: ["amos", "am"],
    31: ["obad", "ob"],
    32: ["jonah", "jnh", "jon"],
    33: ["mic", "mc"],
    34: ["nah", "na"],
    35: ["hab", "hb"],
    36: ["zeph", "zep", "zp"],
    37: ["hag", "hg"],
    38: ["zech", "zec", "zc"],
    39: ["mal", "ml"],
    40: ["matt", "mt", "mat"],
    41: ["mark", "mk", "mrk", "mar"],
    42: ["luke", "lk", "luk"],
    43: ["john", "jn", "jhn", "joh"],
    44: ["acts", "ac", "act"],
    45: ["rom", "ro", "rm"],
    46: ["1cor", "1co", "icor"],
    47: ["2cor", "2co", "iicor"],
    48: ["gal", "ga"],
    49: ["eph", "ephes"],
    50: ["phil", "php", "pp"],
    51: ["col", "co"],
    52: ["1thess", "1th", "1thes", "ithess"],
    53: ["2thess", "2th", "2thes", "iithess"],
    54: ["1tim", "1ti", "1tm", "itim"],
    55: ["2tim", "2ti", "2tm", "iitim"],
    56: ["titus", "tit", "ti"],
    57: ["phlm", "philem", "phm", "pm"],
    58: ["heb", "he"],
    59: ["jas", "jm", "jam"],
    60: ["1pet", "1pe", "1pt", "1p", "ipet"],
    61: ["2pet", "2pe", "2pt", "2p", "iipet"],
    62: ["1john", "1jn", "1jo", "1joh", "1jhn", "ijohn"],
    63: ["2john", "2jn", "2jo", "2joh", "2jhn", "iijohn"],
    64: ["3john", "3jn", "3jo", "3joh", "3jhn", "iiijohn"],
    65: ["jude", "jud", "jd"],
    66: ["rev", "re", "rv", "revelation", "apoc"]
}
const abbreviationToBook: { [name: string]: number } = {}
Object.entries(ENGLISH_ABBREVIATIONS).forEach(([book, names]) => names.forEach((name) => (abbreviationToBook[name] = Number(book))))

/** Find a book by full name, abbreviation, or (unique) start of a name */
export function findBook(bible: BibleInstance, search: string) {
    const books = bible.data?.books || []
    if (!books.length) return null

    const name = normalize(search)

    // exact name or abbreviation in this Bible
    const exact = books.find((book) => normalize(book.name || "") === name || (book.abbreviation && normalize(book.abbreviation) === name) || (book.id && normalize(book.id) === name))
    if (exact) return exact

    // common English abbreviation (only for Bibles with the standard book numbers)
    const abbreviated = abbreviationToBook[name]
    if (abbreviated) {
        const book = books.find((a) => Number(a.number) === abbreviated)
        if (book) return book
    }

    // unique start of a book name ("Matt" -> "Matthew")
    if (name.length >= 2) {
        const matches = books.filter((book) => normalize(book.name || "").startsWith(name))
        if (matches.length === 1) return matches[0]
    }

    return null
}

// ---- BIBLES ----

/** Local & API Bibles (not collections), the active one in the scripture tab first */
function getBibleIds() {
    const all = get(scriptures)
    const ids = Object.keys(all).filter((id) => !all[id]?.collection)

    const activeTab = get(drawerTabsData).scripture?.activeSubTab || ""
    const preferred = all[activeTab]?.collection?.versions?.[0] || activeTab

    return ids.sort((a, b) => {
        if (a === preferred) return -1
        if (b === preferred) return 1
        // local Bibles before API Bibles (no internet needed)
        return Number(!!all[a]?.api) - Number(!!all[b]?.api)
    })
}

function getBibleName(id: string) {
    const data = get(scriptures)[id]
    return data?.customName || data?.name || ""
}

/** Bibles matching a version keyword (e.g. "MEV", "King James", "kjv") */
async function findBiblesByVersion(keyword: string, ids: string[]) {
    const search = normalize(keyword)
    if (!search) return ids

    const exact: string[] = []
    const partial: string[] = []

    for (const id of ids) {
        const data = get(scriptures)[id]
        const names = [data?.customName, data?.name, getShortBibleName(data?.customName || data?.name || "")].filter(Boolean) as string[]

        // the Bible file's own abbreviation (local Bibles only, API Bibles are not loaded just for this)
        if (!data?.api) {
            const bible = await loadJsonBible(id)
            if (bible?.data?.abbreviation) names.push(bible.data.abbreviation)
        }

        const normalized = names.map(normalize)
        if (normalized.some((name) => name === search)) exact.push(id)
        // a name contains the abbreviation in brackets, e.g. "Modern English Version (MEV)"
        else if (normalized.some((name) => name.includes(search))) partial.push(id)
    }

    return exact.length ? exact : partial
}

// ---- SEARCH ----

let latestSearch = 0
export async function searchScriptureReference(value: string): Promise<ScriptureSearchResult> {
    const reference = parseReference(value)
    if (!reference) return null

    const searchId = ++latestSearch
    const allBibleIds = getBibleIds()
    if (!allBibleIds.length) return null

    let bibleIds = allBibleIds
    if (reference.version) {
        bibleIds = await findBiblesByVersion(reference.version, allBibleIds)
        if (!bibleIds.length) {
            // only a scripture reference if the book exists (e.g. not a song title that ends with a number and some text)
            const bible = await loadJsonBible(allBibleIds[0])
            const book = bible ? findBook(bible, reference.book) : null
            return book ? { error: `No Bible version matching "${reference.version}"` } : null
        }
    }

    for (const bibleId of bibleIds) {
        if (searchId !== latestSearch) return null

        const bible = await loadJsonBible(bibleId)
        if (!bible) continue

        const book = findBook(bible, reference.book)
        if (!book) continue

        // load through the Bible instance (also works for API Bibles, where chapters are loaded on request)
        let chapterVerses: { number: number }[] = []
        try {
            const bookData = await bible.getBook(book.number)
            const chapterData = await bookData.getChapter(reference.chapter)
            chapterVerses = chapterData?.data?.verses || []
        } catch {
            chapterVerses = []
        }
        if (!chapterVerses.length) return { error: `${book.name} does not have chapter ${reference.chapter}` }

        const available = chapterVerses.map((verse) => Number(verse.number))
        const verses = reference.verses.length ? reference.verses.filter((verse) => available.includes(verse)) : available
        if (!verses.length) return { error: `${book.name} ${reference.chapter} does not have verse ${reference.verses.join(", ")}` }

        const bibleName = getBibleName(bibleId)
        const versesLabel = reference.verses.length ? ":" + formatVerseRange(verses) : ""
        const label = `${book.name} ${reference.chapter}${versesLabel} (${getShortBibleName(bibleName) || bibleName})`

        return { match: { bibleId, bibleName, bookNumber: Number(book.number), bookName: book.name, chapter: reference.chapter, verses, label } }
    }

    return null
}

// [1,2,3,5] -> "1-3,5"
function formatVerseRange(verses: number[]) {
    const ranges: string[] = []
    let start = verses[0]
    let previous = verses[0]
    for (let i = 1; i <= verses.length; i++) {
        const current = verses[i]
        if (current === previous + 1) {
            previous = current
            continue
        }
        ranges.push(start === previous ? `${start}` : `${start}-${previous}`)
        start = current
        previous = current
    }
    return ranges.join(",")
}

// ---- CREATE SHOW ----

let creating = false
/** Create the scripture show & add it to the active project (after the active item) */
export async function addScriptureToProject(match: ScriptureSearchMatch) {
    if (creating) return false
    creating = true

    // the scripture show builder uses the scripture tab selection & settings, so set them temporarily
    const previousTabs = clone(get(drawerTabsData))
    const previousSettings = clone(get(scriptureSettings))

    try {
        const { charsPerLine, linesCount } = getSmartSplitDimensionsFromTemplate(getScriptureTemplateId())
        const lines = Math.max(1, Math.min(MAX_LINES, linesCount))
        // leave some room for the verse number
        const maxChars = Math.max(40, charsPerLine * lines - 6)

        drawerTabsData.update((a) => ({ ...a, scripture: { ...(a.scripture || {}), activeSubTab: match.bibleId } }))
        scriptureSettings.update((a) => ({ ...a, smartSplit: false, versesPerSlide: 1, splitLongVerses: true, longVersesChars: maxChars, longVersesTolerance: 0 }))
        activeScripture.set({ id: match.bibleId, reference: { book: match.bookNumber, chapters: [match.chapter], verses: [match.verses] } } as any)

        const biblesContent = await getActiveScripturesContent()
        const show = biblesContent?.length ? await getScriptureShow(biblesContent) : null
        if (!show) return false

        const selectedIndex = get(activeShow)?.index === undefined ? undefined : get(activeShow)!.index! + 1
        history({ id: "UPDATE", newData: { data: show, remember: { project: get(activeProject), index: selectedIndex } }, location: { page: "show", id: "show" } })
        return true
    } catch (err) {
        console.error("Could not add scripture:", err)
        return false
    } finally {
        scriptureSettings.set(previousSettings)
        drawerTabsData.update((a) => ({ ...a, scripture: previousTabs.scripture }))
        creating = false
    }
}
