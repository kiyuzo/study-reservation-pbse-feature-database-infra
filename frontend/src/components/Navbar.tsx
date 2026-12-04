import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const ROLE_LABELS: Record<string, string> = {
  'student-a': 'Student A',
  'student-b': 'Student B',
  'student-limited': 'Student Limited',
  'staff-admin': 'Library Staff'
};

import {
  BookOpen,
  ShieldCheck,
  Activity,
  Calendar,
  LayoutDashboard,
  UserCheck,
  BarChart3
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const navigate = useNavigate();
  const {
    user,
    activePersonaKey,
    signOut,
    principal,
    hasScope
  } = useAuth();

  /*
   * Role-based navigation.
   *
   * reservations:read
   *   -> Student / Staff / Admin with reservation access
   *
   * admin:manage
   *   -> Staff / Admin
   *
   * Dashboard and Study Rooms remain available as the
   * general library navigation.
   */
  const canViewReservations = hasScope('reservations:read');
  const canViewAdminPages = hasScope('admin:manage');

  return (
    <header className="navbar">
      <div className="navbar-inner">

        {/* =========================================================
            BRAND
        ========================================================= */}
        <NavLink
          to="/"
          className="brand"
          aria-label="Go to Dashboard"
        >
          <div className="brand-icon">
            <BookOpen size={22} />
          </div>

          <div className="brand-text">
            <div className="brand-title">
              University Library
            </div>

            <div className="brand-subtitle">
              Study Room Reservation System
            </div>
          </div>
        </NavLink>

        {/* =========================================================
            MAIN NAVIGATION
        ========================================================= */}
        <nav
          className="nav-links"
          aria-label="Main Navigation"
        >

          {/* Dashboard - available to all personas */}
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `nav-link ${isActive ? 'active' : ''}`
            }
          >
            <LayoutDashboard size={18} />
            Dashboard
          </NavLink>

          {/* Study Rooms / Manage Rooms */}
          <NavLink
            to="/rooms"
            className={({ isActive }) =>
              `nav-link ${isActive ? 'active' : ''}`
            }
          >
            <BookOpen size={18} />
            {canViewAdminPages ? 'Manage Rooms' : 'Study Rooms'}
          </NavLink>

          {/* My Reservations / All Reservations - reservation scope */}
          {canViewReservations && (
            <NavLink
              to="/reservations"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <Calendar size={18} />
              {canViewAdminPages ? 'All Reservations' : 'My Reservations'}
            </NavLink>
          )}

          {/* Security & Access - admin scope */}
          {canViewAdminPages && (
            <NavLink
              to="/security"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <ShieldCheck
                size={18}
                color="#d97706"
              />
              Security & Access
            </NavLink>
          )}

          {/* Audit Logs - admin scope */}
          {canViewAdminPages && (
            <NavLink
              to="/audit"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <Activity size={18} />
              Audit Logs
            </NavLink>
          )}

          {/* AI Research Analytics - admin scope */}
          {canViewAdminPages && (
            <NavLink
              to="/ai-analytics"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <BarChart3 size={18} color="#1d4ed8" />
              AI Research Analytics
            </NavLink>
          )}

        </nav>

        {/* =========================================================
            SIGNED-IN USER
        ========================================================= */}
        <div className="role-switcher-container">

          <div className="role-meta">
            <span className="role-meta-label">
              {user ? user.email : 'Signed in'}
            </span>

            <span className="role-meta-val">
              {user ? user.name : principal?.subject}
            </span>
          </div>

          <div className="role-selector-wrap" title="Account type">
            <UserCheck
              size={16}
              color="var(--accent-amber)"
            />
            <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              {user ? ROLE_LABELS[user.role] || user.role : activePersonaKey}
            </span>
          </div>
          
          <button
            type="button"
            onClick={() => {
              signOut();
              navigate('/signin', { replace: true });
            }}
            className="nav-link"
            style={{
              border: 'none',
              background: 'transparent',
              cursor: 'pointer'
            }}
          >
            Sign Out
          </button>
        </div>
        
      </div>
    </header>
  );
};
