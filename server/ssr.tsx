import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import App from '../App';
import { AuthProvider } from '../AuthContext';
import CrawlablePageContext from '../CrawlablePageContext';
import HomePage from '../HomePage';
import HostedPBXPage from '../HostedPBXPage';
import FiberInternetPage from '../FiberInternetPage';
import WirelessConnectivityProductPage from '../WirelessConnectivityProductPage';

const crawlablePages: Record<string, React.ComponentType<any>> = {
  '/': HomePage,
  '/services/hosted-pbx': HostedPBXPage,
  '/connectivity/fiber-internet': FiberInternetPage,
  '/connectivity/tarana-wireless': WirelessConnectivityProductPage,
  '/connectivity/dedicated-5g': WirelessConnectivityProductPage,
};

export const isCrawlablePage = (pathname: string) => Boolean(crawlablePages[pathname]);

export const renderCrawlablePage = (pathname: string) => {
  const page = crawlablePages[pathname];
  if (!page) throw new Error(`No server-rendered page is configured for ${pathname}.`);
  return renderToString(
    <StaticRouter location={pathname}>
      <AuthProvider>
        <CrawlablePageContext.Provider value={page}>
          <App />
        </CrawlablePageContext.Provider>
      </AuthProvider>
    </StaticRouter>,
  );
};
