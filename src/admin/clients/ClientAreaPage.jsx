import React from 'react';
import { NavLink, Navigate, useLocation } from 'react-router-dom';
import { BookOpen, LayoutDashboard, Server, Users } from 'lucide-react';
import { CrmToastProvider } from '../crm/CrmUi';
import useClientAreaData from './useClientAreaData.js';
import ClientOverview from './ClientOverview.jsx';
import ClientAccounts from './ClientAccounts.jsx';
import ClientServices from './ClientServices.jsx';
import ClientCatalogue from './ClientCatalogue.jsx';

const clientNav = [
  { to: '/admin/clients', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/clients/accounts', label: 'Clients', icon: Users, end: false },
  { to: '/admin/clients/services', label: 'Services & renewals', icon: Server, end: false },
  { to: '/admin/clients/catalogue', label: 'Service catalogue', icon: BookOpen, end: false },
];

export default function ClientAreaPage() {
  const { pathname } = useLocation();
  const data = useClientAreaData();

  const accountMatch = pathname.match(/^\/admin\/clients\/accounts\/([^/]+)\/?$/);
  let content = <Navigate to="/admin/clients" replace />;
  if (pathname === '/admin/clients') content = <ClientOverview data={data} />;
  else if (pathname === '/admin/clients/accounts') content = <ClientAccounts data={data} />;
  else if (accountMatch) content = <ClientAccounts data={data} selectedClientId={decodeURIComponent(accountMatch[1])} />;
  else if (pathname === '/admin/clients/services') content = <ClientServices data={data} />;
  else if (pathname === '/admin/clients/catalogue') content = <ClientCatalogue data={data} />;

  return (
    <CrmToastProvider>
      <div className="crm-shell client-area">
        <div className="crm-subnav" role="navigation" aria-label="Client area navigation">
          {clientNav.map(({ to, label, icon: Icon, end }) => (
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
