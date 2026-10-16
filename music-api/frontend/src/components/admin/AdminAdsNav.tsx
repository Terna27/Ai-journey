import { NavLink } from 'react-router-dom';

export default function AdminAdsNav() {
  const subTabClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? 'admin-tab active' : 'admin-tab';

  return (
    <nav
      className="admin-tabs"
      style={{
        marginTop: -8,
        marginBottom: 24,
        paddingBottom: 0,
        borderBottom: '1px solid var(--admin-border, rgba(255, 255, 255, 0.08))',
      }}
      aria-label="Advertising sub-sections"
    >
      <NavLink to="/admin/advertising" end className={subTabClass}>
        Overview
      </NavLink>

      <NavLink to="/admin/advertising/plans" className={subTabClass}>
        Plans & Pricing
      </NavLink>

      <NavLink to="/admin/advertising/campaigns" className={subTabClass}>
        Campaigns
      </NavLink>

      <NavLink to="/admin/advertising/creatives" className={subTabClass}>
        Creatives
      </NavLink>

      <NavLink to="/admin/advertising/placements" className={subTabClass}>
        Placements
      </NavLink>

      <NavLink to="/admin/advertising/payments" className={subTabClass}>
        Payments
      </NavLink>
    </nav>
  );
}
