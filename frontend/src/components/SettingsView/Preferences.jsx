import { useEffect, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { colors, pair } from '../../services/studio'
import { PageHeader } from '../common/Header'
import Icon from '../common/Icon'
import MixerPreview from './MixerPreview'
import SupportModal from '../Sidebar/SupportModal'
import '../Sidebar/Sidebar.css'

export default function Preferences({ prefs, onChange, onDone }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const [support, setSupport] = useState(false)
  const change = (patch) => onChange({ ...prefs, ...patch })
  useEffect(() => {
    function escape(e) {
      if (e.key === 'Escape' && !support && !e.defaultPrevented) onDone()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [support, onDone])
  function group(title, key, choices) {
    return (
      <div className="pref">
        <span>{title}</span>
        <div className="switch" role="group" aria-label={title}>
          {choices.map((choice) => (
            <button
              key={choice}
              title={choice === 'Auto' ? 'Follow the system theme' : undefined}
              aria-pressed={prefs[key] === choice}
              onClick={() => change({ [key]: choice })}
            >
              {choice}
            </button>
          ))}
        </div>
      </div>
    )
  }
  return (
    <>
      <div className="studio configuring">
        <PageHeader title="Settings">
          <button className="solid done push" onClick={onDone}>
            Done
          </button>
        </PageHeader>
        <section className="settings">
          <div className="pref-groups">
            <div role="group" aria-labelledby="appearance-settings">
              <h3 id="appearance-settings">Appearance</h3>
              {group('Theme', 'theme', ['Auto', 'Light', 'Dark'])}
              <div className="pref">
                <div className="accentLabel">
                  Accent color
                  <output>{prefs.accent === 'Custom' ? prefs.custom.toUpperCase() : prefs.accent}</output>
                </div>
                <div className="palette flex">
                  <div className="swatches" role="group" aria-label="Accent color">
                    {Object.entries(colors).map(([name, values]) => (
                      <button
                        key={name}
                        aria-label={name}
                        title={name}
                        aria-pressed={name === prefs.accent}
                        style={{ '--chip': pair(values) }}
                        onClick={() => change({ accent: name })}
                      >
                        <Icon name="check" size={16} />
                      </button>
                    ))}
                  </div>
                  <label className="customcolor flex">
                    <input
                      type="color"
                      value={prefs.custom}
                      aria-label="Custom accent color"
                      onChange={(e) => change({ custom: e.target.value, accent: 'Custom' })}
                    />
                    Custom{prefs.accent === 'Custom' && <Icon name="check" size={14} />}
                  </label>
                </div>
              </div>
            </div>
            <div role="group" aria-labelledby="mixer-settings">
              <h3 id="mixer-settings">Mixer</h3>
              {group('Pan control', 'pan', ['Dial', 'Slider'])}
              {group('Row spacing', 'spacing', ['Compact', 'Relaxed'])}
              <label className="pref">
                Instrument icons
                <input
                  type="checkbox"
                  checked={prefs.icons}
                  onChange={(e) => change({ icons: e.target.checked })}
                />
              </label>
            </div>
          </div>
          <MixerPreview prefs={prefs} />
        </section>
        <footer className="preferences-links flex">
          <button onClick={() => navigate('/system', { state, replace: true })}>System</button>
          <button className="push" onClick={() => setSupport(true)}>
            Support Unweave
          </button>
        </footer>
      </div>
      <SupportModal isOpen={support} onClose={() => setSupport(false)} />
    </>
  )
}
