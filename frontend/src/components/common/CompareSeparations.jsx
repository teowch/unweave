import { Link, useLocation } from 'react-router-dom'
import Icon from './Icon'

export default function CompareSeparations({ selected, completed }) {
  const { pathname } = useLocation()
  return (
    <Link className="compare-separations" to="/models" state={{ comparison: { from: pathname, selected, completed } }}>
      <Icon name="guide" size={16} />
      Compare separations
    </Link>
  )
}
