/** True when the text contains Tamil script (U+0B80–U+0BFF), so render
 *  sites can tag it `lang="ta"` for correct screen-reader pronunciation
 *  and line breaking in mixed Tamil/English clinical notes. */
export function hasTamilScript(value: string): boolean {
  return /[\u0B80-\u0BFF]/.test(value)
}
