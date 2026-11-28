import { describe, expect, it } from 'vitest'
import { isSongSelectText, parsePro6, parseSongSelectText, parseSongSelectUsr, rtfToText } from '../src/shared/foreignSongs'
import { parseSongInput } from '../src/shared/validate'

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64')
const bodies = (song: { sections: { label: string; slides: { body: string }[] }[] }) => song.sections.map((s) => [s.label, s.slides.map((x) => x.body)])

const SONGSELECT = `﻿Amazing Grace (My Chains Are Gone)\r
\r
Verse 1\r
Amazing grace how sweet the sound\r
That saved a wretch like me\r
\r
Chorus\r
My chains are gone\r
I've been set free\r
\r
Misc 1\r
The earth shall soon dissolve like snow\r
\r
CCLI Song # 4768151\r
Chris Tomlin | John Newton | Louie Giglio\r
© 2006 sixsteps Music (Admin. by Capitol CMG Publishing)\r
For use solely with the SongSelect® Terms of Use. All rights reserved. www.ccli.com\r
CCLI License # 1234567\r
`

describe('SongSelect lyrics (.txt)', () => {
  it('recognises the file and reads title, sections, authors, copyright and CCLI number', () => {
    expect(isSongSelectText(SONGSELECT)).toBe(true)
    expect(isSongSelectText('Just some lyrics\n\nMore lyrics')).toBe(false)
    const { song, warnings } = parseSongSelectText(SONGSELECT)
    expect(song.title).toBe('Amazing Grace (My Chains Are Gone)')
    expect(song.author).toBe('Chris Tomlin, John Newton, Louie Giglio')
    expect(song.copyright).toBe('© 2006 sixsteps Music (Admin. by Capitol CMG Publishing)')
    expect(song.ccliNumber).toBe('4768151')
    expect(bodies(song)).toEqual([
      ['Verse 1', ['Amazing grace how sweet the sound\nThat saved a wretch like me']],
      ['Chorus', ['My chains are gone\nI\'ve been set free']],
      ['Misc 1', ['The earth shall soon dissolve like snow']]
    ])
    expect(song.sections[2].kind).toBe('custom')
    expect(warnings).toEqual([])
    expect(parseSongInput(song).ok).toBe(true)
  })
  it('never puts the footer on a slide, and splits long sections', () => {
    const long = `T\n\nVerse 1\n${['a', 'b', 'c', 'd', 'e', 'f'].join('\n')}\n\nCCLI Song # 1\nX`
    const { song } = parseSongSelectText(long, 4)
    expect(bodies(song)).toEqual([['Verse 1', ['a\nb\nc', 'd\ne\nf']]])
    expect(JSON.stringify(song.sections)).not.toContain('CCLI')
  })
})

describe('SongSelect .usr', () => {
  const USR = `[File]
USR File
Version=3.0
[S A4768151]
Title=Amazing Grace (My Chains Are Gone)
Author=Chris Tomlin | John Newton
Copyright=2006 sixsteps Music
Admin=Capitol CMG Publishing
Themes=Grace/tFreedom
Keys=G
Fields=Verse 1/tChorus
Words=Amazing grace how sweet the sound/nThat saved a wretch like me/tMy chains are gone/nI've been set free/n/nMy God my Savior has ransomed me
`
  it('reads fields, words, key and themes', () => {
    const { song, warnings } = parseSongSelectUsr(USR)
    expect(song).toMatchObject({ title: 'Amazing Grace (My Chains Are Gone)', author: 'Chris Tomlin, John Newton', ccliNumber: '4768151', key: 'G', tags: 'Grace, Freedom' })
    expect(song.copyright).toBe('© 2006 sixsteps Music (Admin. by Capitol CMG Publishing)')
    expect(bodies(song)).toEqual([
      ['Verse 1', ['Amazing grace how sweet the sound\nThat saved a wretch like me']],
      ['Chorus', ['My chains are gone\nI\'ve been set free', 'My God my Savior has ransomed me']]
    ])
    expect(warnings).toEqual([])
  })
  it('refuses a file that is not a .usr', () => {
    expect(() => parseSongSelectUsr('hello')).toThrow(/not a SongSelect/)
  })
})

describe('ProPresenter 6 (.pro6)', () => {
  const slide = (text: string, store: 'PlainText' | 'RTFData' = 'PlainText') =>
    `<RVDisplaySlide enabled="true"><array rvXMLIvarName="displayElements"><RVTextElement><NSString rvXMLIvarName="${store}">${b64(text)}</NSString></RVTextElement></array></RVDisplaySlide>`
  const doc = (groups: string, attrs = '') => `<?xml version="1.0" encoding="utf-8"?><RVPresentationDocument versionNumber="600" ${attrs}><array rvXMLIvarName="groups">${groups}</array></RVPresentationDocument>`
  it('reads groups, slides and the CCLI details', () => {
    const xml = doc(
      `<RVSlideGrouping name="Verse 1">${slide('Amazing grace how sweet the sound\nThat saved a wretch like me')}</RVSlideGrouping>` +
      `<RVSlideGrouping name="Chorus">${slide('My chains are gone')}${slide('I’ve been set free')}<RVDisplaySlide enabled="true"></RVDisplaySlide></RVSlideGrouping>`,
      'CCLISongTitle="Amazing Grace" CCLIArtistCredits="Chris Tomlin" CCLICopyrightYear="2006" CCLIPublisher="sixsteps Music" CCLISongNumber="4768151"')
    const { song, warnings } = parsePro6(xml, 'file name')
    expect(song).toMatchObject({ title: 'Amazing Grace', author: 'Chris Tomlin', copyright: '© 2006 sixsteps Music', ccliNumber: '4768151' })
    expect(bodies(song)).toEqual([['Verse 1', ['Amazing grace how sweet the sound\nThat saved a wretch like me']], ['Chorus', ['My chains are gone', 'I’ve been set free']]])
    expect(warnings[0]).toMatch(/1 slide has no words/)
  })
  it('falls back to the RTF text and the file name', () => {
    const rtf = '{\\rtf1\\ansi{\\fonttbl\\f0\\fswiss Helvetica;}{\\colortbl;\\red255\\green255\\blue255;}\\f0\\fs120 Holy, holy, holy\\par Lord God Almighty \\u8217?s\\par}'
    const { song } = parsePro6(doc(`<RVSlideGrouping name="Verse">${slide(rtf, 'RTFData')}</RVSlideGrouping>`, 'CCLISongNumber="0" CCLICopyrightYear="0"'), 'Holy Holy Holy')
    expect(song.title).toBe('Holy Holy Holy')
    expect(song.ccliNumber).toBe('')
    expect(song.copyright).toBe('')
    expect(song.sections[0].slides[0].body).toBe('Holy, holy, holy\nLord God Almighty ’s')
  })
  it('refuses other XML and files with no words', () => {
    expect(() => parsePro6('<song/>', 'x')).toThrow(/not a ProPresenter 6/)
    expect(() => parsePro6(doc('<RVSlideGrouping name="V"><RVDisplaySlide/></RVSlideGrouping>'), 'x')).toThrow(/No words/)
  })
  it('turns RTF escapes into text', () => {
    expect(rtfToText("{\\rtf1 caf\\'e9 \\{x\\} a\\line b}")).toBe('café {x} a\nb')
  })
})
