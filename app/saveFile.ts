/**
 * Hands over a file that was made here. Phones get the share sheet, where a
 * backup goes to "Save to Files" and a picture to "Save Image" or another app;
 * a plain download from an app added to the home screen can end up nowhere.
 * Everywhere else it downloads like any file. Returns false if the share sheet
 * was dismissed without saving. It has to be straight from a tap, or a phone
 * won't have it.
 */
export async function saveFile(file: File): Promise<boolean> {
  const touch = window.matchMedia?.("(pointer: coarse)").matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (error) {
      if ((error as Error).name === "AbortError") return false
      // Sharing isn't allowed here after all: download it instead.
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = file.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}
