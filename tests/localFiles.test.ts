import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
vi.mock('electron', () => ({ dialog: {} }))
import { allowedRoot, listFolder, localFileFor } from '../src/main/localFiles'
import { isInsideFolder, localKind, sortAssets, sortEntries, type LocalEntry } from '../src/shared/localFiles'

const cleanup: string[] = []
afterEach(() => { for (const d of cleanup.splice(0)) rmSync(d, { recursive: true, force: true }) })

describe('folders on this computer', () => {
  it('knows media files by name', () => {
    expect([localKind('a.JPG'), localKind('b.mp4'), localKind('c.flac'), localKind('d.txt'), localKind('mp3')]).toEqual(['image', 'video', 'audio', null, null])
  })
  it('only allows paths inside a chosen folder', () => {
    expect(isInsideFolder('/home/me/Pictures', '/home/me/Pictures/a.jpg')).toBe(true)
    expect(isInsideFolder('/home/me/Pictures', '/home/me/Pictures')).toBe(true)
    expect(isInsideFolder('/home/me/Pictures', '/home/me/PicturesOld/a.jpg')).toBe(false)
    expect(isInsideFolder('/home/me/Pictures', '/home/me/a.jpg')).toBe(false)
    expect(isInsideFolder('C:\\Users\\Me\\Videos', 'c:\\users\\me\\videos\\x.mp4', '\\')).toBe(true)
    expect(isInsideFolder('D:\\', 'D:\\clip.mp4', '\\')).toBe(true)
  })
  it('lists folders and media files only, and refuses anything outside the added folders', async () => {
    const root = mkdtempSync(join(tmpdir(), 'local-')); cleanup.push(root)
    mkdirSync(join(root, 'Easter'))
    writeFileSync(join(root, 'cross.png'), 'x'); writeFileSync(join(root, 'song.mp3'), 'xx'); writeFileSync(join(root, 'notes.txt'), 'x'); writeFileSync(join(root, '.hidden.jpg'), 'x')
    const l = await listFolder([root], root)
    expect(l.entries.map((e) => [e.name, e.kind]).sort()).toEqual([['Easter', 'folder'], ['cross.png', 'image'], ['song.mp3', 'audio']])
    await expect(listFolder([root], join(root, '..'))).rejects.toThrow(/not one you added/)
    await expect(listFolder([join(root, 'Easter')], root)).rejects.toThrow(/not one you added/)
    expect(allowedRoot([root], join(root, 'Easter', '..', '..', 'etc'))).toBeNull()
    expect(localFileFor([root], join(root, 'cross.png'))?.name).toBe('cross.png')
    expect(localFileFor([root], join(root, 'notes.txt'))).toBeNull()
    expect(localFileFor([root], join(root, '..', 'x.png'))).toBeNull()
  })
  it('sorts folders first, then by date, type or name', () => {
    const e = (name: string, kind: LocalEntry['kind'], modifiedMs: number): LocalEntry => ({ name, path: name, kind, sizeBytes: 0, modifiedMs })
    const list = [e('b.mp4', 'video', 2), e('a.png', 'image', 1), e('Z', 'folder', 0), e('c.mp3', 'audio', 3)]
    expect(sortEntries(list, 'newest').map((x) => x.name)).toEqual(['Z', 'c.mp3', 'b.mp4', 'a.png'])
    expect(sortEntries(list, 'oldest').map((x) => x.name)).toEqual(['Z', 'a.png', 'b.mp4', 'c.mp3'])
    expect(sortEntries(list, 'type').map((x) => x.name)).toEqual(['Z', 'a.png', 'b.mp4', 'c.mp3'])
    const assets = [{ id: 1, name: 'b', type: 'video' as const, createdAt: '2026-01-02' }, { id: 2, name: 'a', type: 'image' as const, createdAt: '2026-01-01' }]
    expect(sortAssets(assets, 'newest').map((a) => a.id)).toEqual([1, 2])
    expect(sortAssets(assets, 'oldest').map((a) => a.id)).toEqual([2, 1])
    expect(sortAssets(assets, 'name').map((a) => a.id)).toEqual([2, 1])
    expect(sortAssets(assets, 'type').map((a) => a.id)).toEqual([2, 1])
  })
})
