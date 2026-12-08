import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { backend } from './backend'

function App() {
  const [beat, setBeat] = useState<string>('…')
  useEffect(() => { backend.from('heartbeat').select('beat_at').single().then(({ data, error }) => setBeat(error ? 'backend: ' + error.message : 'backend up, last beat ' + (data as any).beat_at)) }, [])
  return <main><h1>Need to Know</h1><p>Share a rare plant without its address.</p><p>{beat}</p></main>
}
render(<App />, document.getElementById('app')!)
