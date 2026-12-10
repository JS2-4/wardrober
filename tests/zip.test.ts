// @vitest-environment node
// The .zip format checked against other tools: Python's zipfile and Info-ZIP's
// unzip read what makeZip writes, and readZip reads what they write.
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, test } from "vitest"
import { crc32, makeZip, readZip, DamagedZip, NotAZip } from "../app/zip"

const dir = mkdtempSync(join(tmpdir(), "zip-"))
const bytes = (n: number, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 131 + seed * 7 + (i >> 9)) & 0xff)

describe("zip", () => {
  test("crc32 matches the standard check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array())).toBe(0)
  })

  test("other tools read what makeZip writes, byte for byte", async () => {
    const files = [
      { name: "backup.json", data: new Blob([JSON.stringify({ hello: "wörld" })]) },
      { name: "photos/a.png", data: new Blob([bytes(100_000, 1)]) },
      { name: "photos/b.jpg", data: new Blob([bytes(1, 2)]) },
      { name: "photos/empty.png", data: new Blob([]) },
    ]
    const zip = await makeZip(files, new Date(2026, 10, 30, 21, 7, 44))
    const path = join(dir, "made.zip")
    writeFileSync(path, new Uint8Array(await zip.arrayBuffer()))
    const unzip = execFileSync("unzip", ["-t", path]).toString()
    expect(unzip).toMatch(/No errors detected/)
    const listing = execFileSync("unzip", ["-l", path]).toString()
    expect(listing).toMatch(/(2026-11-30|11-30-2026) 21:07/)
    const py = execFileSync("python3", ["-c", `
import zipfile, hashlib, sys, json
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
print(json.dumps({i.filename: [i.compress_type, i.file_size, hashlib.sha256(z.read(i)).hexdigest()[:12]] for i in z.infolist()}))
`, path]).toString()
    const seen = JSON.parse(py)
    for (const f of files) {
      const digest = Buffer.from(await crypto.subtle.digest("SHA-256", await f.data.arrayBuffer())).toString("hex").slice(0, 12)
      expect(seen[f.name]).toEqual([0, f.data.size, digest])
    }
  })

  test("readZip reads compressed zips made elsewhere, including Finder-style folders", async () => {
    const src = join(dir, "src", "wardrober-backup")
    mkdirSync(join(src, "photos"), { recursive: true })
    writeFileSync(join(src, "backup.json"), '{"app":"wardrober"}')
    writeFileSync(join(src, "photos", "a.png"), bytes(300_000, 3))
    const path = join(dir, "deflated.zip")
    execFileSync("python3", ["-c", `
import zipfile, sys, os
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, names in os.walk(sys.argv[2]):
        for n in names:
            full = os.path.join(root, n)
            z.write(full, os.path.relpath(full, os.path.dirname(sys.argv[2])))
    z.writestr("__MACOSX/wardrober-backup/._backup.json", b"junk")
`, path, src])
    const entries = await readZip(new Blob([readFileSync(path)]))
    expect([...entries.keys()].sort()).toEqual([
      "__MACOSX/wardrober-backup/._backup.json",
      "wardrober-backup/backup.json",
      "wardrober-backup/photos/a.png",
    ])
    const photo = await entries.get("wardrober-backup/photos/a.png")!.read("image/png")
    expect(photo.type).toBe("image/png")
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(bytes(300_000, 3))
  })

  test("damage is caught, never passed on", async () => {
    const zip = new Uint8Array(await (await makeZip([{ name: "a.bin", data: new Blob([bytes(5000)]) }])).arrayBuffer())
    const flipped = zip.slice()
    flipped[100] ^= 1
    await expect((await readZip(new Blob([flipped]))).get("a.bin")!.read()).rejects.toBeInstanceOf(DamagedZip)
    await expect(readZip(new Blob([zip.slice(0, 3000)]))).rejects.toBeInstanceOf(NotAZip)
    await expect(readZip(new Blob(["not a zip at all"]))).rejects.toBeInstanceOf(NotAZip)
  })

  test("a 200-photo, 150MB closet packs and reads back quickly", async () => {
    const photo = new Blob([bytes(750_000, 9)], { type: "image/png" })
    const files = Array.from({ length: 200 }, (_, i) => ({ name: `photos/${i}.png`, data: photo }))
    let start = performance.now()
    const zip = await makeZip(files)
    const packMs = performance.now() - start
    start = performance.now()
    const entries = await readZip(zip)
    for (const e of entries.values()) await e.read()
    const readMs = performance.now() - start
    console.log(`150MB: packed in ${packMs.toFixed(0)}ms, read and checked in ${readMs.toFixed(0)}ms, ${(zip.size / 1e6).toFixed(1)}MB`)
    expect(entries.size).toBe(200)
    expect(packMs + readMs).toBeLessThan(20_000)
  })
})
