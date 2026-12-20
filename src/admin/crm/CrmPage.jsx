import React from 'react';
import { NavLink, Navigate, useLocation } from 'react-router-dom';
import { CalendarClock, LayoutDashboard, Users } from 'lucide-react';
import CrmDashboard from './CrmDashboard';
import LeadsPage from './LeadsPage';
import LeadDetailPage from './LeadDetailPage';
import { CrmToastProvider } from './CrmUi';

const crmNav = [
  { to: '/admin/crm', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/crm/leads', label: 'Leads', icon: Users, end: false },
  { to: '/admin/crm/follow-ups', label: 'Follow-ups', icon: CalendarClock, end: false },
];

export default function CrmPage() {
  const { pathname } = useLocation();
  const detailMatch = pathname.match(/^\/admin\/crm\/leads\/([^/]+)\/?$/);

  let content = <Navigate to="/admin/crm" replace />;
  if (pathname === '/admin/crm') content = <CrmDashboard />;
  else if (pathname === '/admin/crm/leads') content = <LeadsPage key="leads" />;
  else if (pathname === '/admin/crm/follow-ups') content = <LeadsPage key="follow-ups" initialView="followups" />;
  else if (detailMatch) content = <LeadDetailPage leadId={decodeURIComponent(detailMatch[1])} />;

  return (
    <CrmToastProvider>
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
    </CrmToastProvider>
  );
}
