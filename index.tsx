import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { ClerkProvider } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import App from './App';
import './styles.css';
import './vite-env.d.ts';

function migrateHashToPath() {
  const { hash, search } = window.location;
  if (hash && hash.startsWith('#/')) {
    const hashWithoutSymbol = hash.slice(1);
    const [hashPath, hashQuery] = hashWithoutSymbol.split('?');
    const query = hashQuery ? `?${hashQuery}` : search;
    const newUrl = `${hashPath || '/'}${query || ''}`;
    window.history.replaceState(null, '', newUrl);
  }
}

migrateHashToPath();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

function AppWithAuthentication() {
  const navigate = useNavigate();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/referral/dashboard"
      signUpFallbackRedirectUrl="/referral/dashboard"
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      appearance={{
        theme: shadcn,
        cssLayerName: 'clerk',
        options: {
          logoPlacement: 'inside',
          logoLinkUrl: '/',
          logoImageUrl: `${window.location.origin}/images/Logo2.png`,
        },
        variables: {
          colorPrimary: '#1264a3',
          colorForeground: '#172033',
          colorMutedForeground: '#526071',
          colorDanger: '#b42318',
          colorBackground: '#ffffff',
          colorInput: '#ffffff',
          colorInputForeground: '#172033',
          colorNeutral: '#344054',
          fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
          borderRadius: '0.75rem',
        },
        elements: {
          rootBox: 'w-full flex justify-center',
          cardBox: 'bg-white rounded-2xl w-[440px] max-w-full overflow-hidden shadow-xl',
          card: '!shadow-none !border-0 !bg-transparent !rounded-none',
          footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
          headerTitle: 'font-bold text-slate-900',
          headerSubtitle: 'text-slate-600',
          socialButtonsBlockButtonText: 'font-semibold text-slate-800',
          formFieldLabel: 'font-semibold text-slate-700',
          footerActionLink: 'font-semibold text-blue-700',
          footerActionText: 'text-slate-600',
          dividerText: 'text-slate-500',
          identityPreviewEditButton: 'text-blue-700',
          formFieldSuccessText: 'text-emerald-700',
          alertText: 'text-red-800',
          logoBox: 'mx-auto',
          logoImage: 'max-h-12',
          socialButtonsBlockButton: 'border-slate-200 hover:bg-slate-50',
          formButtonPrimary: 'bg-blue-700 hover:bg-blue-800 text-white font-semibold',
          formFieldInput: 'border-slate-300 text-slate-900',
          footerAction: 'text-slate-600',
          dividerLine: 'bg-slate-200',
          alert: 'bg-red-50 border-red-200',
          otpCodeFieldInput: 'border-slate-300 text-slate-900',
          formFieldRow: 'text-slate-800',
          main: 'text-slate-900',
        },
      }}
      localization={{
        signIn: {
          start: {
            title: 'Welcome back',
            subtitle: 'Sign in to manage your IPT One referral account',
          },
        },
        signUp: {
          start: {
            title: 'Join the IPT One partner program',
            subtitle: 'Create your account to receive a referral link',
          },
        },
      }}
    >
      <App />
    </ClerkProvider>
  );
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <BrowserRouter>
      <AppWithAuthentication />
    </BrowserRouter>
  </React.StrictMode>
);
