import { promises as fs, statSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runProcess } from './runProcess'
import type { SlideRenderer } from '@shared/importSlides'

/**
 * Draws every slide of a PowerPoint file as a picture, exactly as PowerPoint would show it, so an imported deck keeps its design:
 * fonts, effects, SmartArt, charts, tables and all. It uses Microsoft PowerPoint when it is installed (Windows), otherwise the free
 * LibreOffice (any system), which writes a PDF that the screen then turns into pictures. Nothing is sent anywhere.
 */

const isFile = (p: string): boolean => { try { return statSync(p).isFile() } catch { return false } }

/** LibreOffice's command-line program, from the usual install places and the PATH. */
export function findSoffice(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, exists: (p: string) => boolean = isFile): string | null {
  const names = platform === 'win32' ? ['soffice.exe', 'soffice.com'] : ['soffice', 'libreoffice']
  const fixed = platform === 'win32'
    ? [env.ProgramFiles, env['ProgramFiles(x86)'], 'C:\\Program Files', 'C:\\Program Files (x86)'].filter(Boolean).map((d) => `${d}\\LibreOffice\\program\\soffice.exe`)
    : platform === 'darwin' ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice']
      : ['/usr/bin/soffice', '/usr/lib/libreoffice/program/soffice', '/opt/libreoffice/program/soffice', '/snap/bin/libreoffice']
  const onPath = (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : delimiter).filter(Boolean).flatMap((d) => names.map((n) => join(d, n)))
  return [...fixed, ...onPath].find(exists) ?? null
}

/** True when Microsoft PowerPoint is installed (Windows only: it registers PowerPoint.Application for other programs to use). */
export async function hasPowerPoint(platform: NodeJS.Platform = process.platform): Promise<boolean> {
  if (platform !== 'win32') return false
  const r = await runProcess('reg', ['query', 'HKCR\\PowerPoint.Application\\CurVer'], 8000)
  return r.code === 0
}

export async function availableRenderer(): Promise<SlideRenderer> {
  if (await hasPowerPoint()) return 'powerpoint'
  return findSoffice() ? 'libreoffice' : 'none'
}

/**
 * The PowerShell script that asks PowerPoint to export each slide as a PNG of the given width (the height follows the slide's
 * shape). The file and folder are passed as parameters, never pasted into the script, so a name with quotes cannot change it.
 * PowerPoint opens the file read-only and without a window; it is closed (and PowerPoint quit, if it was not already open) at the end.
 */
export const POWERPOINT_EXPORT_PS1 = `param([string]$In, [string]$Out, [int]$Width)
$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject PowerPoint.Application
$wasOpen = $app.Presentations.Count -gt 0
try {
  $p = $app.Presentations.Open($In, -1, 0, 0)
  try {
    $h = [int][Math]::Round($Width * $p.PageSetup.SlideHeight / $p.PageSetup.SlideWidth)
    $n = $p.Slides.Count
    for ($i = 1; $i -le $n; $i++) {
      $p.Slides.Item($i).Export((Join-Path $Out ('slide{0:D4}.png' -f $i)), 'PNG', $Width, $h)
    }
    Write-Output "SLIDES $n"
  } finally { $p.Close() }
} finally {
  if (-not $wasOpen -and $app.Presentations.Count -eq 0) { $app.Quit() }
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
`

/** Exports every slide with PowerPoint into `outDir` as slide0001.png, slide0002.png… and returns their paths in order. */
export async function renderWithPowerPoint(pptx: string, outDir: string, width: number): Promise<string[]> {
  await fs.mkdir(outDir, { recursive: true })
  const script = join(outDir, 'export.ps1')
  await fs.writeFile(script, '\ufeff' + POWERPOINT_EXPORT_PS1, 'utf8')
  const r = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-In', pptx, '-Out', outDir, '-Width', String(width)], 10 * 60_000)
  const pics = (await fs.readdir(outDir)).filter((f) => /^slide\d{4}\.png$/i.test(f)).sort().map((f) => join(outDir, f))
  if (r.code !== 0 || pics.length === 0) {
    const why = (r.stderr || r.stdout).split(/\r?\n/).map((l) => l.trim()).find((l) => l && !/^(At |\+|CategoryInfo|FullyQualifiedErrorId)/.test(l)) ?? ''
    throw new Error(`PowerPoint could not export the slides${why ? `: ${why.slice(0, 200)}` : '.'}`)
  }
  return pics
}

/** Has LibreOffice write the deck as a PDF (hidden slides included, so the pages line up with the slides) and returns its path. */
export async function renderWithLibreOffice(soffice: string, pptx: string, outDir: string): Promise<string> {
  await fs.mkdir(outDir, { recursive: true })
  // Its own settings folder, so a LibreOffice the user has open does not take the job (or block it).
  const profile = join(outDir, 'profile')
  const profileUrl = pathToFileURL(profile).href
  const filter = 'pdf:impress_pdf_Export:{"ExportHiddenSlides":{"type":"boolean","value":"true"},"ExportNotesPages":{"type":"boolean","value":"false"},"ReduceImageResolution":{"type":"boolean","value":"false"},"UseLosslessCompression":{"type":"boolean","value":"true"}}'
  const r = await runProcess(soffice, [`-env:UserInstallation=${profileUrl}`, '--headless', '--norestore', '--nolockcheck', '--nodefault', '--convert-to', filter, '--outdir', outDir, pptx], 10 * 60_000)
  const pdf = (await fs.readdir(outDir)).find((f) => f.toLowerCase().endsWith('.pdf'))
  if (!pdf) throw new Error(`LibreOffice could not draw the slides${r.failedToStart ? ' (it did not start)' : r.code === null ? ' (it took too long)' : ''}.`)
  return join(outDir, pdf)
}
