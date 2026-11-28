import { DEFAULT_FORMAT } from './format'
import { newPresSlide, type SlideKind } from './slideElements'
import type { PresentationInput, PresCategory } from './types'

interface Spec { title: string; category: PresCategory; slides: { kind: SlideKind; name: string; texts?: string[] }[] }

/** Built-in designs written for this app. Texts are placeholders to replace. */
export const TEMPLATE_SPECS: Spec[] = [
  { title: 'Sermon outline', category: 'sermon', slides: [
    { kind: 'title', name: 'Sermon title', texts: ['Sermon title', 'Speaker · Date'] },
    { kind: 'scripture', name: 'Main scripture', texts: ['Scripture text goes here', 'Book 1:1'] },
    { kind: 'text', name: 'Point 1', texts: ['1. First point'] }, { kind: 'text', name: 'Point 2', texts: ['2. Second point'] },
    { kind: 'text', name: 'Point 3', texts: ['3. Third point'] }, { kind: 'text', name: 'Application', texts: ['This week'] },
    { kind: 'closing', name: 'Closing', texts: ['Let us pray'] } ] },
  { title: 'Announcements', category: 'announcements', slides: [
    { kind: 'title', name: 'Announcements', texts: ['Announcements', 'This week at church'] },
    { kind: 'announcement', name: 'Announcement 1', texts: ['Announcement title', '• Date and time\n• Place\n• How to take part'] },
    { kind: 'announcement', name: 'Announcement 2', texts: ['Announcement title', '• Date and time\n• Place\n• How to take part'] },
    { kind: 'announcement', name: 'Announcement 3', texts: ['Announcement title', '• Date and time\n• Place\n• How to take part'] },
    { kind: 'closing', name: 'Closing', texts: ['See you next week'] } ] },
  { title: 'Welcome and service order', category: 'welcome', slides: [
    { kind: 'title', name: 'Welcome', texts: ['Welcome', 'We are glad you are here'] },
    { kind: 'announcement', name: 'Order of service', texts: ['Order of service', '• Worship\n• Prayer\n• Message\n• Offering\n• Closing'] },
    { kind: 'text', name: 'Visitors', texts: ['If you are visiting, please say hello to someone near you'] } ] },
  { title: 'Scripture reading', category: 'scripture', slides: [
    { kind: 'scripture', name: 'Reading', texts: ['Scripture text goes here', 'Book 1:1'] },
    { kind: 'closing', name: 'Closing', texts: ['This is the word of the Lord'] } ] },
  { title: 'Prayer and offering', category: 'other', slides: [
    { kind: 'title', name: 'Prayer', texts: ['Prayer', 'Let us pray together'] },
    { kind: 'title', name: 'Offering', texts: ['Offering', 'Thank you for giving'] } ] },
  { title: 'Special event', category: 'other', slides: [
    { kind: 'title', name: 'Event title', texts: ['Event name', 'Date · Time · Place'] },
    { kind: 'text', name: 'Details', texts: ['What to expect'] }, { kind: 'closing', name: 'Thanks', texts: ['Thank you for coming'] } ] }
]

export function builtInTemplates(newId: () => string): PresentationInput[] {
  return TEMPLATE_SPECS.map((s) => ({
    title: s.title, category: s.category, isTemplate: true, background: '#0b1f3a', backgroundMedia: null, format: { ...DEFAULT_FORMAT },
    slides: s.slides.map((sl) => {
      const slide = newPresSlide(sl.kind, newId, sl.name)
      sl.texts?.forEach((t, i) => { if (slide.elements[i]) slide.elements[i].text = t })
      return slide
    })
  }))
}
