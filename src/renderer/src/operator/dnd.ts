import { useState, type DragEvent } from 'react'

/**
 * Drag-and-drop reordering for a list, shared by every list in the app that can be rearranged. `onMove` gets the dragged id and the
 * index it was dropped on. `over` is the row being hovered, so the list can draw a drop marker. Keyboard users get the same
 * result from the list's own move buttons.
 */
export function useReorder<T extends string | number>(onMove: (id: T, toIndex: number) => void) {
  const [drag, setDrag] = useState<T | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const reset = () => { setDrag(null); setOver(null) }
  const rowProps = (id: T, index: number, enabled = true) => ({
    draggable: enabled,
    onDragStart: (e: DragEvent) => { setDrag(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(id)) },
    onDragOver: (e: DragEvent) => { if (drag === null) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== index) setOver(index) },
    onDrop: (e: DragEvent) => { e.preventDefault(); if (drag !== null && drag !== id) onMove(drag, index); reset() },
    onDragEnd: reset
  })
  return { drag, over, rowProps }
}

/** The CSS class that marks where a dragged row will land. */
export const dropMark = (over: number | null, index: number, drag: unknown): string =>
  drag !== null && over === index ? 'shadow-[inset_0_2px_0_0_rgb(var(--accent-rgb))]' : ''
