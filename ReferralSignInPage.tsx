import React from 'react';
import { SignIn } from '@clerk/react';
import ReferralPortalHeader from './components/ReferralPortalHeader';

const ReferralSignInPage: React.FC = () => (
  <div className="mx-auto w-full max-w-md">
    <ReferralPortalHeader />
    <SignIn
      routing="path"
      path="/sign-in"
      signUpUrl="/sign-up"
      fallbackRedirectUrl="/referral/dashboard"
      appearance={{
        elements: {
          logoBox: '!hidden',
          socialButtonsBlockButton: '!hidden',
          dividerRow: '!hidden',
          formFieldLabel: 'cursor-text',
          formFieldInput: '!h-11 cursor-text pointer-events-auto',
          formFieldRow: 'pointer-events-auto',
        },
      }}
    />
  </div>
);

export default ReferralSignInPage;
