import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './Logo';

const ReferralPortalHeader: React.FC = () => (
  <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
    <Link to="/" aria-label="IPT One main site" className="inline-flex items-center">
      <Logo className="h-12 w-auto sm:h-14" />
    </Link>
    <Link
      to="/"
      className="text-sm font-semibold text-blue-700 underline-offset-4 hover:text-blue-900 hover:underline"
    >
      Back to Main site
    </Link>
  </header>
);

export default ReferralPortalHeader;
