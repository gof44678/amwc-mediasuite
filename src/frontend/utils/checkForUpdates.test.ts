import { describe, expect, it } from "vitest"
import { compareVersions } from "./checkForUpdates"

describe("compareVersions", () => {
    it("compares release numbers numerically", () => {
        expect(compareVersions("1.0.1", "1.0.0")).toBe(1)
        expect(compareVersions("1.10.0", "1.9.9")).toBe(1)
        expect(compareVersions("1.0.0", "1.0.0")).toBe(0)
        expect(compareVersions("0.9.0", "1.0.0")).toBe(-1)
    })

    it("treats a release as newer than its pre-release", () => {
        expect(compareVersions("1.1.0", "1.1.0-beta.3")).toBe(1)
        expect(compareVersions("1.1.0-beta.3", "1.1.0")).toBe(-1)
        expect(compareVersions("1.1.0-beta.10", "1.1.0-beta.9")).toBe(1)
    })
})
