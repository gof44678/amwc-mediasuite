import { describe, expect, it, vi } from "vitest"

// only the parsing/book matching is tested here (no Bible files or show creation)
vi.mock("./scripture", () => ({}))
vi.mock("../../helpers/history", () => ({ history: () => null }))
vi.mock("../../../stores", () => ({}))
vi.mock("../../helpers/array", () => ({ clone: (a: any) => a }))

import { findBook, parseReference } from "./scriptureSearch"

const names = ["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth", "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi", "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians", "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon", "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation"]
const bible: any = { data: { books: names.map((name, i) => ({ number: i + 1, name, chapters: [] })) } }
const bookOf = (search: string) => findBook(bible, search)?.name

describe("parseReference", () => {
    it("parses book, chapter, verses and version", () => {
        expect(parseReference("Matt 5:15")).toEqual({ book: "Matt", chapter: 5, verses: [15], version: "" })
        expect(parseReference("Matthew 5:16 MEV")).toEqual({ book: "Matthew", chapter: 5, verses: [16], version: "MEV" })
        expect(parseReference("1 John 3:16-18, 20 King James")).toEqual({ book: "1 John", chapter: 3, verses: [16, 17, 18, 20], version: "King James" })
        expect(parseReference("Psalm 23")).toEqual({ book: "Psalm", chapter: 23, verses: [], version: "" })
        expect(parseReference("Jn3:16")).toEqual({ book: "Jn", chapter: 3, verses: [16], version: "" })
        expect(parseReference("Song of Solomon 2:1")?.book).toBe("Song of Solomon")
    })

    it("ignores searches that are not references", () => {
        expect(parseReference("Amazing Grace")).toBeNull()
        expect(parseReference("10,000 Reasons")).toBeNull()
        expect(parseReference("")).toBeNull()
    })
})

describe("findBook", () => {
    it("finds books by full name, abbreviation and start of the name", () => {
        expect(bookOf("Matthew")).toBe("Matthew")
        expect(bookOf("Matt")).toBe("Matthew")
        expect(bookOf("Mt")).toBe("Matthew")
        expect(bookOf("Jn")).toBe("John")
        expect(bookOf("1 Jn")).toBe("1 John")
        expect(bookOf("1Cor")).toBe("1 Corinthians")
        expect(bookOf("Ps")).toBe("Psalms")
        expect(bookOf("Psalm")).toBe("Psalms")
        expect(bookOf("Phil")).toBe("Philippians")
        expect(bookOf("Phlm")).toBe("Philemon")
        expect(bookOf("Rev")).toBe("Revelation")
        expect(bookOf("Gen.")).toBe("Genesis")
    })

    it("does not guess ambiguous or unknown names", () => {
        expect(bookOf("J")).toBeUndefined()
        expect(bookOf("How Great Is Our God")).toBeUndefined()
    })
})
