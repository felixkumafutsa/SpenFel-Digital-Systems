import React from 'react';
import { NavLink, Navigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users } from 'lucide-react';
import CrmDashboard from './CrmDashboard';
import LeadsPage from './LeadsPage';
import LeadDetailPage from './LeadDetailPage';

const crmNav = [
  { to: '/admin/crm', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/crm/leads', label: 'Leads', icon: Users, end: false },
];

export default function CrmPage() {
  const { pathname } = useLocation();
  const detailMatch = pathname.match(/^\/admin\/crm\/leads\/([^/]+)\/?$/);

  let content = <Navigate to="/admin/crm" replace />;
  if (pathname === '/admin/crm') content = <CrmDashboard />;
  else if (pathname === '/admin/crm/leads') content = <LeadsPage />;
  else if (detailMatch) content = <LeadDetailPage leadId={decodeURIComponent(detailMatch[1])} />;

  return (
    <div className="crm-shell">
      <div className="crm-subnav" role="navigation" aria-label="CRM navigation">
        {crmNav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `crm-subnav__item${isActive ? ' is-active' : ''}`}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>

      {content}
    </div>
  );
}
