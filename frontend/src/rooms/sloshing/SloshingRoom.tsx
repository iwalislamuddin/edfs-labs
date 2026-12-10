import { useEffect, useMemo, useState } from 'react'
import type { MotionKind } from '../../lab/ground'
import { Segmented } from '../../ui/controls'
import { t } from '../../i18n'
import { defaults, parseQuery, SETUPS, toQuery, type Params, type Setup } from './model'
import QuakeTab from './QuakeTab'
import RoofTab from './RoofTab'
import ShakeTab from './ShakeTab'

export default function SloshingRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [kind, setKind] = useState<MotionKind>(init.kind)
  // tiap setup menyimpan parameternya sendiri (skala tangki lab, tangki lapangan, dan kolam atap berbeda jauh)
  const [all, setAll] = useState<Record<Setup, Params>>(() => ({
    meja: defaults('meja'),
    gempa: defaults('gempa'),
    atap: defaults('atap'),
    [init.setup]: init.params,
  }))
  const p = all[setup]
  const setP = (v: Params) => setAll((old) => ({ ...old, [setup]: v }))

  useEffect(() => {
    onQuery(toQuery(setup, p, kind))
  }, [setup, p, kind]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          {t('← Lobby', '← Lobby')}
        </a>
        <span className="crumb-path">
          {t('Zone Getaran & Dinamika', 'Zone Vibration & Dynamics')} › <b>Room Sloshing</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((s) => ({ id: s.id, label: s.label, title: s.hint }))} onChange={setSetup} />
        <button
          className="btn ghost sm"
          onClick={() => navigator.clipboard?.writeText(location.href)}
          title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy a link to this experiment (parameters are stored in the URL)')}
        >
          {t('Salin tautan', 'Copy link')}
        </button>
      </div>
      {setup === 'meja' && <ShakeTab p={p} setP={setP} />}
      {setup === 'gempa' && <QuakeTab p={p} setP={setP} kind={kind} setKind={setKind} />}
      {setup === 'atap' && <RoofTab p={p} setP={setP} />}
    </div>
  )
}
