import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import App from '../App';
import { AuthProvider } from '../AuthContext';
import CrawlablePageContext from '../CrawlablePageContext';
import HomePage from '../HomePage';
import LocationsPage from '../LocationsPage';
import ProvinceLocationsPage from '../ProvinceLocationsPage';
import { provinceRoutes } from '../provinceRouteInfo';
import CoverageCheckPage from '../CoverageCheckPage';
import HostedPBXPage from '../HostedPBXPage';
import SIPTrunksPage from '../SIPTrunksPage';
import VoIPSolutionsPage from '../VoIPSolutionsPage';
import LandlineNumbersPage from '../LandlineNumbersPage';
import LandlineLocationsPage from '../LandlineLocationsPage';
import MobileCLIPage from '../MobileCLIPage';
import NumberRotationPage from '../NumberRotationPage';
import NumberPortingPage from '../NumberPortingPage';
import CallCenterSolutionsPage from '../CallCenterSolutionsPage';
import CallCenterPage from '../CallCenterPage';
import BpoContactCentresPage from '../BpoContactCentresPage';
import FiberInternetPage from '../FiberInternetPage';
import WirelessConnectivityProductPage from '../WirelessConnectivityProductPage';
import LTE5GPage from '../LTE5GPage';
import DataSimPage from '../DataSimPage';
import MTNFixedLTEPage from '../MTNFixedLTEPage';
import MTNMobileLTEPage from '../MTNMobileLTEPage';
import MTNDataSimPage from '../MTNDataSimPage';
import TelkomDataSimPage from '../TelkomDataSimPage';
import TelkomOnePage from '../TelkomOnePage';
import VodacomLTEPage from '../VodacomLTEPage';
import VitalPBXPage from '../VitalPBXPage';
import VodiaPage from '../VodiaPage';
import UCXPage from '../UCXPage';
import YeastarPBXPage from '../YeastarPBXPage';
import BicomPBXPage from '../BicomPBXPage';
import IPTHostedExtensionsPage from '../IPTHostedExtensionsPage';
import VodiaMultiTenantPage from '../VodiaMultiTenantPage';
import VitalPBXMultiTenantPage from '../VitalPBXMultiTenantPage';
import BicomMultiTenantPage from '../BicomMultiTenantPage';
import PBXSignupConfirmationPage from '../PBXSignupConfirmationPage';
import WholesalePage from '../WholesalePage';
import VoIPBillingPlatformPage from '../VoIPBillingPlatformPage';
import WholesaleVoiceRatesPage from '../WholesaleVoiceRatesPage';
import ServicesPage from '../ServicesPage';
import ConnectivityPage from '../ConnectivityPage';
import FTTHPage from '../FTTHPage';
import FTTBPage from '../FTTBPage';
import CorporateFiberPage from '../CorporateFiberPage';
import AboutPage from '../AboutPage';
import ContactPage from '../ContactPage';
import PrivacyPolicyPage from '../PrivacyPolicyPage';
import TermsAndConditionsPage from '../TermsAndConditionsPage';
import SupportPolicyPage from '../SupportPolicyPage';
import LandlineLandingPage from '../LandlineLandingPage';
import FAQPage from '../FAQPage';
import PartnersPage from '../PartnersPage';
import AgentsPage from '../AgentsPage';
import ResellersPage from '../ResellersPage';

const crawlablePages: Record<string, React.ComponentType<any>> = {
  '/': HomePage,
  '/locations': LocationsPage,
  ...Object.fromEntries(provinceRoutes.map((province) => [province.path, ProvinceLocationsPage])),
  '/coverage-check': CoverageCheckPage,
  '/services': ServicesPage,
  '/connectivity': ConnectivityPage,
  '/connectivity/fiber-internet/home': FTTHPage,
  '/connectivity/fiber-internet/business': FTTBPage,
  '/connectivity/fiber-internet/corporate': CorporateFiberPage,
  '/about': AboutPage,
  '/contact': ContactPage,
  '/privacy-policy': PrivacyPolicyPage,
  '/terms-and-conditions': TermsAndConditionsPage,
  '/support-policy': SupportPolicyPage,
  '/landline-deal': LandlineLandingPage,
  '/faq': FAQPage,
  '/partners': PartnersPage,
  '/partners/agents': AgentsPage,
  '/partners/resellers': ResellersPage,
  '/pbx-signup-confirmation': PBXSignupConfirmationPage,
  '/services/hosted-pbx': HostedPBXPage,
  '/services/sip-trunks': SIPTrunksPage,
  '/services/voip-solutions': VoIPSolutionsPage,
  '/services/landline-numbers': LandlineNumbersPage,
  '/services/landline-numbers/locations': LandlineLocationsPage,
  '/services/mobile-cli': MobileCLIPage,
  '/services/number-rotation': NumberRotationPage,
  '/services/number-porting': NumberPortingPage,
  '/services/call-center': CallCenterSolutionsPage,
  '/services/call-center/bpo': BpoContactCentresPage,
  '/services/call-center-solutions': CallCenterPage,
  '/connectivity/fiber-internet': FiberInternetPage,
  '/connectivity/lte-5g': LTE5GPage,
  '/connectivity/data-sim': DataSimPage,
  '/connectivity/lte-5g/fixed': MTNFixedLTEPage,
  '/connectivity/lte-5g/mobile': MTNMobileLTEPage,
  '/connectivity/lte-5g/mtn-fixed': MTNFixedLTEPage,
  '/connectivity/lte-5g/mtn-mobile': MTNMobileLTEPage,
  '/connectivity/data-sim/mtn': MTNDataSimPage,
  '/connectivity/lte-5g/telkom-data-sim': TelkomDataSimPage,
  '/connectivity/lte-5g/telkom-one': TelkomOnePage,
  '/connectivity/lte-5g/vodacom': VodacomLTEPage,
  '/connectivity/tarana-wireless': WirelessConnectivityProductPage,
  '/services/hosted-pbx/vitalpbx': VitalPBXPage,
  '/services/hosted-pbx/vodia': VodiaPage,
  '/services/hosted-pbx/ucx': UCXPage,
  '/services/hosted-pbx/yeastar': YeastarPBXPage,
  '/services/hosted-pbx/bicom-pbx': BicomPBXPage,
  '/services/hosted-pbx/ipt-hosted-extensions': IPTHostedExtensionsPage,
  '/partners/wholesale/vodia-multi-tenant': VodiaMultiTenantPage,
  '/partners/wholesale/vitalpbx-multi-tenant': VitalPBXMultiTenantPage,
  '/partners/wholesale/bicom-multi-tenant': BicomMultiTenantPage,
  '/partners/wholesale': WholesalePage,
  '/partners/wholesale/billing-platform': VoIPBillingPlatformPage,
  '/partners/wholesale/voice-rates': WholesaleVoiceRatesPage,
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
