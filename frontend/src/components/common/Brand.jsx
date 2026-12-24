import { ribbonPath, ribbonViewBox } from '../../assets/ribbon'

// The wordmark is drawn so its spacing stays the same without a bundled font.
const letterE = 'M32.8 18.7H10.2C10.9 22.7 13.5 24.3 16.9 24.3C19.8 24.3 21.6 23.3 22.4 21.6H32.5C30.9 28 25.4 32.6 16.8 32.6C6.6 32.6 0 26 0 16C0 6.8 6.5-.6 16.7-.6C27.7-.6 34 7.4 32.8 18.7ZM10.3 12.5H22.7C22.2 9.2 19.8 7.4 16.6 7.4C13.2 7.4 11.1 9.2 10.3 12.5Z'

export default function Brand() {
  return (
    <div className="brand" role="img" aria-label="Unweave">
      <svg className="brand-symbol" viewBox={ribbonViewBox} fill="currentColor" aria-hidden="true">
        <path d={ribbonPath} />
      </svg>
      <svg className="brand-wordmark" viewBox="0 -1 253 34" fill="currentColor" fillRule="evenodd" aria-hidden="true">
        <path d="M0 .3H10.4V17.4C10.4 21 12.2 23 15.6 23C19.1 23 21.4 20.5 21.4 16.4V.3H32V32H22.2V28.2C20.1 31.1 16.8 32.6 12.6 32.6C4.6 32.6 0 27.4 0 19.1Z" />
        <path d="M36.2 32V.3H46V4.1C48.3 1.2 51.6-.6 56.1-.6C63.6-.6 68.2 4.6 68.2 12.6V32H57.8V14.4C57.8 10.8 55.7 9 52.6 9C48.9 9 46.6 11.7 46.6 15.5V32Z" />
        <path d="M69 .3H79.9L85.2 18 91 .3H99.4L105.3 18 110.5 .3H121.2L110.4 32H100.8L95 15.5 89.3 32H79.8Z" />
        <path transform="translate(120.1 0)" d={letterE} />
        <path d="M155 10.4C156 3.2 161.9-.6 170.8-.6C180.4-.6 185.5 3.6 185.5 12V32H176V28.3C173.9 31.3 170.3 32.6 165.9 32.6C158.8 32.6 154.3 28.6 154.3 22.8C154.3 16.7 158.4 13.7 165.6 12.7L172.7 11.6C174.6 11.3 175.3 10.5 175.3 9.4C175.3 7.8 173.7 6.8 170.6 6.8C167.6 6.8 165.8 8 165.4 10.4ZM175.3 17.1L168.8 18.6C166 19.2 164.7 20.1 164.7 22.1C164.7 23.9 166.3 25.1 168.6 25.1C172.5 25.1 175.3 22.3 175.3 18.8Z" />
        <path d="M185.7 .3H197L204 20.1 210.9 .3H222L209.5 32H198.1Z" />
        <path transform="translate(220 0)" d={letterE} />
      </svg>
    </div>
  )
}
