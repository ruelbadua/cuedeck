import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import { Operator } from './operator/Operator'
import { Audience } from './audience/Audience'
import { StageWindow } from './stage/StageWindow'
import { AddedFonts } from './components/AddedFonts'

const route = window.location.hash.replace(/^#\/?/, '')

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode><AddedFonts />{route === 'audience' ? <Audience /> : route === 'output2' ? <Audience second /> : route === 'stage' ? <StageWindow /> : <Operator />}</StrictMode>
)
