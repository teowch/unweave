export const YOUTUBE_VERIFICATION = 'youtube_verification_required'

export function isLocalEngine(base) {
  if (!URL.canParse(base)) return false
  const { protocol, hostname } = new URL(base)
  return ['http:', 'https:'].includes(protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(hostname)
}

// Send only YouTube records to the local engine, even for a multi-site export.
export async function readYouTubeCookies(file, base) {
  const invalid = (message) => Object.assign(new Error(message), { code: YOUTUBE_VERIFICATION })
  if (!isLocalEngine(base)) throw invalid('Cookies require a local Unweave engine.')
  if (file.size > 1024 * 1024) throw invalid('Choose a smaller cookies.txt file containing only YouTube cookies.')
  let contents
  try {
    contents = await file.text()
  } catch {
    throw invalid('Could not read the cookies file. Choose it again.')
  }
  const [header, ...lines] = contents.split(/\r\n?|\n/)
  if (!/^# (?:Netscape )?HTTP Cookie File$/.test(header))
    throw invalid('Choose a YouTube cookies.txt file in Netscape format.')
  const entries = lines.filter((line) => /^(?:#HttpOnly_)?\.?(?:[a-z0-9-]+\.)*youtube\.com\t/.test(line))
  if (!entries.length) throw invalid('No YouTube cookies found. Choose a YouTube cookies.txt file.')
  return [header, ...entries].join('\n')
}
