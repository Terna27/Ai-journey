import { NavLink } from 'react-router-dom'

const links = [
  {
    to: '/creator',
    label: 'Overview',
    end: true,
  },
  {
    to: '/creator/music',
    label: 'Music',
  },
  {
    to: '/creator/podcasts',
    label: 'Podcasts',
  },
  {
    to: '/creator/live',
    label: 'Live',
  },
  {
    to: '/creator/audience',
    label: 'Audience',
  },
]

function CreatorNav() {
  return (
    <nav
      className="creator-nav"
      aria-label="Creator dashboard"
    >
      {links.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            isActive
              ? 'creator-nav-link creator-nav-link-active'
              : 'creator-nav-link'
          }
        >
          {link.label}
        </NavLink>
      ))}
    </nav>
  )
}

export default CreatorNav
