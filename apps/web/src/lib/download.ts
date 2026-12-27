/**
 * Trigger a browser CSV file download with a UTF-8 BOM (so ₹ displays properly in Excel)
 * and deferred object URL revocation so downloads are not aborted in Safari/Firefox.
 */
export function downloadCsv(filename: string, contents: string): void {
  const bom = contents.startsWith('\uFEFF') ? contents : `\uFEFF${contents}`
  const blob = new Blob([bom], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
