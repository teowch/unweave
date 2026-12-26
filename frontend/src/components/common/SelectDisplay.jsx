import Icon from './Icon'

// A short or truncated label can differ from the full text in the native picker.
export default function SelectDisplay({ className, title, display, ...props }) {
  return (
    <span className={'select-display ' + className} title={title}>
      <span aria-hidden="true">{display}</span>
      {!props.disabled && <Icon name="down" size={14} />}
      <select {...props} />
    </span>
  )
}
