export const colors = {
  Iris: ['#6347db', '#bba6ff'],
  Ocean: ['#1463bc', '#7ec6ff'],
  Jade: ['#00745d', '#64d6b8'],
  Amber: ['#a25209', '#ffbc6a'],
  Coral: ['#c04038', '#ff9987'],
  Rose: ['#b02b70', '#ff9dce'],
}
export const defaults = { theme: 'Auto', accent: 'Coral', custom: '#8aba45', icons: true, pan: 'Dial', spacing: 'Compact' }
export const tones = {
  vocal: ['#8061ce', '#b6a2ff'],
  guitar: ['#c5732b', '#fbb16d'],
  bass: ['#277ab7', '#78baff'],
  drums: ['#c14c6f', '#ff91a9'],
  piano: ['#16846d', '#72d1bc'],
  other: ['#7677ae', '#a6abd4'],
}
export const pair = ([light, dark]) => 'light-dark(' + light + ',' + dark + ')'
export const tone = (type) => pair(tones[type] || tones.other)
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
export const clock = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t) % 60).padStart(2, '0')
export const intervalLabel = ([a, b]) => [a, b].map((t) => clock(t) + '.' + (Math.floor(t * 10) % 10)).join('–')
export const defaultStem = { vol: 1, pan: 0, muted: false, solo: false, locked: false }

export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('unweave:' + key)) ?? fallback
  } catch {
    return fallback
  }
}
export function save(key, value) {
  try {
    if (value == null) localStorage.removeItem('unweave:' + key)
    else localStorage.setItem('unweave:' + key, JSON.stringify(value))
  } catch {
    /* A private window may disable storage. */
  }
}
export function markRecent(id, remove = false) {
  const rest = read('recent', []).filter((item) => item !== id)
  save('recent', remove ? rest : [id, ...rest].slice(0, 100))
  if (remove) save('mix:' + id, null)
}

function contrastPair(hex) {
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16))
  function luma(a) {
    const c = a.map((v) => (v <= 10 ? v / 3294.6 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)))
    return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
  }
  return [0, 255].map((to) => {
    let a = rgb
    for (let n = 1; n <= 100 && (to ? luma(a) < 0.46 : luma(a) > 0.145); n++)
      a = rgb.map((v) => Math.round(v + ((to - v) * n) / 100))
    return 'rgb(' + a.join(' ') + ')'
  })
}

// The native controls are painted outside the page. Give both surfaces the
// same resolved scheme, including when Auto changes while the app is open.
export function applyTheme(theme) {
  const automatic = theme !== 'Light' && theme !== 'Dark'
  const system = window.matchMedia('(prefers-color-scheme: dark)')
  function sync() {
    const dark = automatic ? system.matches : theme === 'Dark'
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    window.electronAPI?.setWindowTheme?.(dark)
  }
  sync()
  if (!automatic) return
  system.addEventListener('change', sync)
  return () => system.removeEventListener('change', sync)
}

export function applyPreferences(prefs) {
  const custom = /^#[0-9a-f]{6}$/i.test(prefs.custom) ? prefs.custom : defaults.custom
  const primary = colors[prefs.accent] || contrastPair(custom)
  const style = document.documentElement.style
  style.setProperty('--primary', pair(primary))
  style.setProperty('--spacing', prefs.spacing === 'Relaxed' ? '70px' : '56px')
}

export function mixDescription(ids, states, stems) {
  if (!ids.length) return 'No parts in mix'
  const solos = ids.filter((id) => states[id]?.solo).length
  const muted = ids.filter((id) => states[id]?.muted).length
  if (solos) return solos + ' soloed'
  if (muted) return muted + ' muted'
  if (stems && ids.length < stems.length) return ids.length + (ids.length === 1 ? ' part' : ' parts') + ' in mix'
  return 'All parts'
}
