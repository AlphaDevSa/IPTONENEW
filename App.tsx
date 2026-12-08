
import React, { Suspense, lazy, useEffect, useCallback, useMemo, useContext } from "react";
import Header from './Header';
import Footer from './Footer';
import FloatingWhatsAppButton from "./FloatingWhatsAppButton";
import FloatingSocialShare from "./FloatingSocialShare";
import CookieConsentBanner from "./CookieConsentBanner";
import { NavigationProvider } from './NavigationContext';
import { navStructure, NavItem } from "./servicesData";
import { provinceRoutes } from './provinceRouteInfo';
import Breadcrumbs from "./Breadcrumbs";
import { faqData, serviceFaqData } from "./faqData";
import * as analytics from './analytics';
import { initializeAffiliateTracking, saveAffiliateLead } from './affiliateTracking';
import { useLocation, useNavigate } from "react-router-dom";
import { Navigate } from 'react-router-dom';
import CrawlablePageContext from './CrawlablePageContext';
import SiteWideDropdownLayer from './components/SiteWideDropdownLayer';
import CustomerApplicationLinkNotice from './CustomerApplicationLinkNotice';
// Keep this small navigation page in the entry bundle rather than loading a
// separate route module when a long-lived Preview session opens About.
import AboutPage from './AboutPage';

const ReferralAdminDashboardPage = lazy(() => import('./ReferralAdminDashboardPage'));
const ReferralDashboardPage = lazy(() => import('./ReferralDashboardPage'));
const ReferralSignInPage = lazy(() => import('./ReferralSignInPage'));
const ReferralSignUpPage = lazy(() => import('./ReferralSignUpPage'));
const ReferralForgotPasswordPage = lazy(() => import('./ReferralForgotPasswordPage'));
const ReferralResetPasswordPage = lazy(() => import('./ReferralResetPasswordPage'));

const HomePage = lazy(() => import('./HomePage'));
const LocationsPage = lazy(() => import('./LocationsPage'));
const ProvinceLocationsPage = lazy(() => import('./ProvinceLocationsPage'));
const CoverageCheckPage = lazy(() => import('./CoverageCheckPage'));
const PBXSignupConfirmationPage = lazy(() => import('./PBXSignupConfirmationPage'));
const ServicesPage = lazy(() => import('./ServicesPage'));
const HostedPBXPage = lazy(() => import('./HostedPBXPage'));
const SIPTrunksPage = lazy(() => import('./SIPTrunksPage'));
const VoIPSolutionsPage = lazy(() => import('./VoIPSolutionsPage'));
const LandlineNumbersPage = lazy(() => import('./LandlineNumbersPage'));
const LandlineLocationsPage = lazy(() => import('./LandlineLocationsPage'));
const MobileCLIPage = lazy(() => import('./MobileCLIPage'));
const NumberRotationPage = lazy(() => import('./NumberRotationPage'));
const CallCenterSolutionsPage = lazy(() => import('./CallCenterSolutionsPage'));
const BpoContactCentresPage = lazy(() => import('./BpoContactCentresPage'));
const CallCenterPage = lazy(() => import('./CallCenterPage'));
const NumberPortingPage = lazy(() => import('./NumberPortingPage'));
const ContactPage = lazy(() => import('./ContactPage'));
const PrivacyPolicyPage = lazy(() => import('./PrivacyPolicyPage'));
const TermsAndConditionsPage = lazy(() => import('./TermsAndConditionsPage'));
const SupportPolicyPage = lazy(() => import('./SupportPolicyPage'));
const VitalPBXPage = lazy(() => import('./VitalPBXPage'));
const VodiaPage = lazy(() => import('./VodiaPage'));
const UCXPage = lazy(() => import('./UCXPage'));
const YeastarPBXPage = lazy(() => import('./YeastarPBXPage'));
const BicomPBXPage = lazy(() => import('./BicomPBXPage'));
const NotFoundPage = lazy(() => import('./NotFoundPage'));
const FAQPage = lazy(() => import('./FAQPage'));
const VoIPBillingPlatformPage = lazy(() => import('./VoIPBillingPlatformPage'));
const PartnersPage = lazy(() => import('./PartnersPage'));
const AgentsPage = lazy(() => import('./AgentsPage'));
const ResellersPage = lazy(() => import('./ResellersPage'));
const WholesalePage = lazy(() => import('./WholesalePage'));
const ConnectivityPage = lazy(() => import('./ConnectivityPage'));
const FiberInternetPage = lazy(() => import('./FiberInternetPage'));
const LTE5GPage = lazy(() => import('./LTE5GPage'));
const WirelessConnectivityProductPage = lazy(() => import('./WirelessConnectivityProductPage'));
const DataSimPage = lazy(() => import('./DataSimPage'));
const FTTHPage = lazy(() => import('./FTTHPage'));
const FTTBPage = lazy(() => import('./FTTBPage'));
const CorporateFiberPage = lazy(() => import('./CorporateFiberPage'));
const MTNFixedLTEPage = lazy(() => import('./MTNFixedLTEPage'));
const MTNMobileLTEPage = lazy(() => import('./MTNMobileLTEPage'));
const MTNDataSimPage = lazy(() => import('./MTNDataSimPage'));
const TelkomDataSimPage = lazy(() => import('./TelkomDataSimPage'));
const TelkomOnePage = lazy(() => import('./TelkomOnePage'));
const VodacomLTEPage = lazy(() => import('./VodacomLTEPage'));
const VodiaMultiTenantPage = lazy(() => import('./VodiaMultiTenantPage'));
const VitalPBXMultiTenantPage = lazy(() => import('./VitalPBXMultiTenantPage'));
const BicomMultiTenantPage = lazy(() => import('./BicomMultiTenantPage'));
const WholesaleVoiceRatesPage = lazy(() => import('./WholesaleVoiceRatesPage'));
const IPTHostedExtensionsPage = lazy(() => import('./IPTHostedExtensionsPage'));
const LandlineLandingPage = lazy(() => import('./LandlineLandingPage'));
const AffiliateDashboardPage = lazy(() => import('./AffiliateDashboardPage'));
const CustomerApplicationPage = lazy(() => import('./CustomerApplicationPage'));

export const pageMetadata: { [key: string]: { title: string; description: string; keywords: string; } } = {
  '/': {
    title: 'Business VoIP, PBX & Fibre South Africa | IPT One Telecoms',
    description: 'South African business VoIP, hosted PBX, SIP trunks, fibre and 5G from IPT One Telecoms. Connect your teams with flexible communications and local support.',
    keywords: "business VoIP South Africa, hosted PBX South Africa, cloud PBX, SIP trunks South Africa, business fibre provider, LTE and 5G internet South Africa, business internet provider, VoIP provider Pretoria, VoIP provider Johannesburg, telecoms provider South Africa, landline numbers South Africa, web hosting South Africa, cloud communications South Africa, business phone systems South Africa",
  },
  '/about': {
    title: 'About IPT One Telecoms | South African ICT Provider',
    description: 'Meet IPT One Telecoms, a Pretoria-based South African provider of business VoIP, hosted PBX, fibre, LTE/5G and managed communications support.',
    keywords: "about IPT One, telecoms company South Africa, ICT partner South Africa, business communications provider, VoIP provider in South Africa, business fibre provider, telecoms support South Africa, cloud PBX partner, VoIP provider Pretoria, telecoms provider Johannesburg",
  },
  '/locations': {
    title: 'South African Cities & Towns Directory | IPT One',
    description: 'Search cities and towns across all nine South African provinces. Find place names and alternate spellings, then explore relevant IPT One services.',
    keywords: 'South Africa locations, cities and towns South Africa, South African provinces, geographic number area codes',
  },
  ...Object.fromEntries(provinceRoutes.map((province) => [province.path, {
    title: province.title,
    description: province.description,
    keywords: province.keywords,
  }])),
  '/services': {
    title: 'Business ICT & Telecoms Services | IPT One South Africa',
    description: 'Explore business VoIP, hosted PBX, SIP trunking, virtual landlines, contact centre solutions, fibre, LTE/5G and web hosting from IPT One in South Africa.',
    keywords: "business ICT services South Africa, VoIP services South Africa, hosted PBX South Africa, business phone systems South Africa, SIP trunking South Africa, business fibre South Africa, LTE and 5G internet South Africa, web hosting South Africa, telecoms solutions South Africa, call centre software South Africa",
  },
  '/services/landline-numbers/locations': {
    title: 'South African Landline Number Locations by City & Town | IPT One',
    description: 'Search listed cities and towns across all nine South African provinces, with landline guides and area-code references for major cities. Availability and porting eligibility require confirmation.',
    keywords: 'business landline numbers South Africa, landline locations by city and town, South African cities and towns, landline numbers by province, Gauteng, Western Cape, KwaZulu-Natal, Eastern Cape, Free State, Limpopo, Mpumalanga, Northern Cape, North West, Pretoria 012, Johannesburg 010 011, Cape Town 021, Durban 031, Gqeberha 041',
  },
  '/connectivity': {
    title: 'Business Fibre, LTE & 5G in South Africa | IPT One',
    description: 'Reliable business fibre, LTE and 5G connectivity for homes and companies in South Africa. Find flexible, scalable internet solutions from IPT One Telecoms.',
    keywords: 'business connectivity South Africa, fibre internet South Africa, LTE and 5G internet South Africa, business fibre provider, fixed wireless internet South Africa, fibre provider Johannesburg, LTE provider Pretoria, 5G provider South Africa, business internet South Africa',
  },
  '/coverage-check': {
    title: 'Fibre, LTE & 5G Coverage Check | IPT One South Africa',
    description: 'Check business fibre, LTE and 5G availability across South Africa. Share your location and IPT One will help identify suitable network options.',
    keywords: 'fibre coverage check South Africa, business fibre availability, LTE coverage check, 5G coverage South Africa, internet coverage by address, Openserve coverage, Vumatel coverage, Frogfoot coverage',
  },
  '/connectivity/fiber-internet': {
    title: 'Fibre Internet | Business & Home Connectivity | IPT One',
    description: 'High-speed fibre internet for homes, offices, and businesses. Enjoy low latency, symmetric upload/download speeds, and dependable connectivity.',
    keywords: 'Fibre Internet, Business Fibre, Home Fibre, ISP South Africa, Symmetrical Fibre, Fibre Provider',
  },
  '/connectivity/lte-5g': {
    title: 'LTE & 5G Internet | Flexible Mobile Connectivity | IPT One',
    description: 'Fast LTE and 5G connectivity for homes, offices, and mobile users. Ideal as a fibre alternative or backup solution.',
    keywords: 'LTE, 5G, Mobile Connectivity, Fibre Alternative, Wireless Internet, Business LTE, 5G provider SA',
  },
  '/connectivity/tarana-wireless': {
    title: 'Tarana Wireless Connectivity for Business | IPT One',
    description: 'Explore fixed wireless connectivity options for business sites. IPT One can review your location and requirements for a Tarana Wireless solution.',
    keywords: 'Tarana Wireless, fixed wireless connectivity, business internet South Africa, wireless broadband, fibre alternative',
  },
  '/connectivity/data-sim': {
    title: 'Mobile Data SIMs | LTE & 5G Connectivity | IPT One',
    description: 'Flexible mobile data plans and SIM solutions with MTN, Telkom and Vodacom coverage. Ideal for backup, remote work and business mobility.',
    keywords: 'Mobile Data SIM, LTE Data, 5G Data SIM, MTN Data, Telkom Data, Vodacom Data, Business Internet SIM',
  },
  '/connectivity/fiber-internet/home': {
    title: 'Home Fibre Internet | Fast Symmetrical Connectivity | IPT One',
    description: 'High-speed home fibre with dependable performance, low latency, and flexible packaging for modern homes and remote workers.',
    keywords: 'Home Fibre, Fibre Internet, Symmetrical Fibre, ISP South Africa, Fibre for Home, Residential Fibre',
  },
  '/connectivity/fiber-internet/business': {
    title: 'Business Fibre Internet | Reliable Office Connectivity | IPT One',
    description: 'Business fibre solutions designed for offices, work-from-home teams, and growing operations that need consistent speed and uptime.',
    keywords: 'Business Fibre, Office Internet, Fibre for Business, Reliable Connectivity, Corporate Internet',
  },
  '/connectivity/fiber-internet/corporate': {
    title: 'Corporate Fibre Internet for Business | IPT One South Africa',
    description: 'Enterprise-grade fibre connectivity with scalable bandwidth, security and reliable support for business-critical operations.',
    keywords: 'Corporate Fibre, Enterprise Internet, Business Connectivity, Fibre for Enterprises, Scalable Internet',
  },
  '/connectivity/lte-5g/fixed': {
    title: 'Fixed LTE & 5G | Wireless Business Internet | IPT One',
    description: 'Fixed wireless LTE and 5G packages built for homes, offices and branch sites that need fast, hassle-free connectivity.',
    keywords: 'Fixed LTE, Fixed 5G, Wireless Internet, LTE Business Internet, 5G for Home Office',
  },
  '/connectivity/lte-5g/mobile': {
    title: 'Mobile Data & 5G Access | Flexible Connectivity | IPT One',
    description: 'Stay connected with mobile data plans and wireless connectivity for teams working remotely, on the move or outside fibre zones.',
    keywords: 'Mobile Data, 5G Data, LTE Data, Remote Connectivity, Cellular Internet, Wireless Access',
  },
  '/connectivity/lte-5g/mtn-fixed': {
    title: 'MTN Fixed LTE & 5G | Business Wireless Internet | IPT One',
    description: 'MTN fixed wireless connectivity for reliable internet access with simple setup and flexible business packages.',
    keywords: 'MTN Fixed LTE, MTN 5G, Wireless business internet, Fixed LTE South Africa',
  },
  '/connectivity/lte-5g/mtn-mobile': {
    title: 'MTN Mobile Data | LTE & 5G Connectivity | IPT One SA',
    description: 'Flexible MTN mobile data solutions for business continuity, remote work, and connectivity across multiple locations.',
    keywords: 'MTN Mobile Data, MTN LTE, MTN 5G, Mobile Business Internet',
  },
  '/connectivity/data-sim/mtn': {
    title: 'MTN Data SIM | Business Mobile Connectivity | IPT One',
    description: 'MTN data SIM packages for hybrid work, travel, backup internet and dependable mobile connectivity across South Africa.',
    keywords: 'MTN Data SIM, Mobile Data, MTN LTE, MTN 5G',
  },
  '/connectivity/lte-5g/telkom-data-sim': {
    title: 'Telkom Data SIM | Flexible LTE & 5G Access | IPT One',
    description: 'Telkom data SIM solutions for home, mobile and business connectivity with strong coverage and simple activation.',
    keywords: 'Telkom Data SIM, Telkom LTE, Telkom 5G, Business Mobile Data',
  },
  '/connectivity/lte-5g/telkom-one': {
    title: 'Telkom One | LTE & 5G Business Plans in South Africa',
    description: 'Telkom One packages designed for everyday connectivity, mobile internet, and reliable access without complex installation.',
    keywords: 'Telkom One, Telkom LTE, Telkom Data, Mobile Internet South Africa',
  },
  '/connectivity/lte-5g/vodacom': {
    title: 'Vodacom LTE & 5G | Business Internet Solutions | IPT One',
    description: 'Vodacom wireless connectivity for homes, offices and branches that need dependable internet with a strong national footprint.',
    keywords: 'Vodacom LTE, Vodacom 5G, Wireless Business Internet, Vodacom Data',
  },
  '/services/hosted-pbx': {
    title: 'Cloud Hosted PBX Systems for SA Businesses | IPT One',
    description: 'Scalable Cloud PBX solutions. Feature-rich VoIP phone systems designed for remote and hybrid teams in South Africa.',
    keywords: "Hosted PBX, Cloud Phone System, Virtual PBX, Business VoIP, Remote Work Phone, Unified Communications, Cloud Voice, Office Phone System, VoIP South Africa",
  },
  '/services/hosted-pbx/vitalpbx': {
    title: 'VitalPBX Unified Communications | Voice, Video & Chat | IPT One',
    description: 'Unified Communications made simple. VitalPBX integrates voice, video conferencing, chat, and file sharing into one powerful platform for modern teams.',
    keywords: "VitalPBX, Unified Communications, Video Conferencing, Business Chat, Collaboration Platform, UCaaS, VitalPBX South Africa, Omni-channel",
  },
  '/services/hosted-pbx/vodia': {
    title: 'Vodia PBX for MSPs | Multi-Tenant Cloud VoIP Solution | IPT One',
    description: 'Vodia PBX: The preferred multi-tenant VoIP solution for MSPs and Resellers. Robust, white-label ready, and seamless Microsoft Teams integration.',
    keywords: "Vodia PBX, Multi-Tenant PBX, MSP VoIP, Reseller PBX, Microsoft Teams Integration, White Label PBX, Teams Direct Routing, Vodia SA",
  },
  '/services/hosted-pbx/ucx': {
    title: 'UCX Hosted PBX | Unified Customer Experience | IPT One',
    description: 'UCX PBX: A powerful, all-in-one cloud communication platform designed for modern business interaction. Unified voice, video, and messaging.',
    keywords: "UCX PBX, Unified Communications, Customer Experience, Cloud PBX, Business VoIP, UCaaS, Hosted PBX",
  },
  '/services/hosted-pbx/yeastar': {
    title: 'Yeastar Hosted PBX | P-Series Cloud Edition | IPT One',
    description: 'Yeastar P-Series Cloud Edition. A converged system for voice, video, applications, and collaboration. Linkus UC clients included.',
    keywords: "Yeastar PBX, P-Series Cloud, Linkus, Cloud PBX, Business VoIP, Yeastar South Africa, Unified Communications",
  },
  '/services/hosted-pbx/bicom-pbx': {
    title: 'Bicom Systems PBXware | Professional Call Center & UC | IPT One',
    description: 'Bicom Systems PBXware: The gold standard for stability and features. Ideal for call centers, large enterprises, and government institutions in SA.',
    keywords: "Bicom Systems, PBXware, Enterprise UC, Call Center PBX, Professional VoIP, Bicom South Africa, GloCOM, Unified Comms",
  },
  '/services/hosted-pbx/ipt-hosted-extensions': {
    title: 'Hosted PBX Extension Plans for Business | IPT One SA',
    description: 'Flexible VoIP extension packages tailored to your team size. Pay per user with included features and competitive call rates. Instant setup.',
    keywords: "Hosted Extensions, Cloud Voice Packages, Scalable PBX, Business VoIP Extensions, Per User VoIP, Cloud Telephony Packages, VoIP Seats",
  },
  '/services/sip-trunks': {
    title: 'Business SIP Trunks | Wholesale VoIP Termination SA | IPT One',
    description: 'Connect your on-premise PBX to our carrier-grade network. Save up to 50% on calls with superior voice quality, reliability and redundancy.',
    keywords: "SIP Trunks, Business SIP, VoIP Trunking, IP Telephony, PBX Connectivity, Voice Over IP, Wholesale VoIP, Call Termination, SIP Provider SA",
  },
  '/services/voip-solutions': {
    title: 'Business VoIP Solutions | Modern Unified Communications | IPT One',
    description: 'Future-proof your business with advanced VoIP. Crystal-clear HD voice, seamless mobility, and unified tools for the modern hybrid workforce.',
    keywords: "Business VoIP, Enterprise Voice, Unified Communications, VoIP Solutions, Internet Calling, HD Voice, Corporate Telephony, Digital Voice",
  },
  '/services/landline-numbers': {
    title: 'Business Landline Numbers in South Africa | IPT One',
    description: 'Get a professional business number (011, 021, 087) instantly. Answer calls on your mobile or laptop anywhere in South Africa.',
    keywords: "Virtual Landline, Business Number, 087 Number, 011 Number, 021 Number, VoIP Number, Digital Landline, Geographic Numbers, SA Phone Number",
  },
  '/services/mobile-cli': {
    title: 'Mobile CLI Services for South African Teams | IPT One',
    description: 'Improve outbound contactability with South African mobile CLIs. Choose Vodacom 082/076, MTN 083 or network neutral 077 ranges at R89 per DID per month.',
    keywords: "Mobile CLI, Caller Line Identifier, Outbound CLI, SA Mobile Numbers, 083 Number, 082 Number, 077 Number, Outbound Caller ID, Contactability, Answer Rates",
  },
  '/services/number-rotation': {
    title: 'MobiCaller Number Rotation | CLI Rotation & Spam Checks | IPT One',
    description: 'Rotate outbound caller IDs at configurable intervals and check spam reputation against Truecaller. MobiCaller and MobiCaller+ keep your DID pool productive.',
    keywords: "MobiCaller, Number Rotation, CLI Rotation, Spam Checks, Truecaller, DID Management, Caller ID Reputation, Outbound Numbers, Preferred Caller Name, Geo DIDs, Mobile DIDs",
  },
  '/services/call-center': {
    title: 'Cloud Call Centre Solutions for South Africa | IPT One',
    description: 'Smart routing, live wallboards, analytics and CRM integrations. IPT One delivers cloud contact centre solutions for South African teams.',
    keywords: "Call Center Solutions, Contact Centre Software, Omnichannel Contact Center, Call Center South Africa, Smart Routing, Live Wallboards, Call Recording, CRM Integration, Cloud Contact Centre",
  },
  '/services/call-center/bpo': {
    title: 'BPO & Outsourced Contact Centre Solutions | IPT One',
    description: 'Contact centre platforms, mobile CLIs and CLI rotation for BPOs and outsourced contact centres operating in South Africa.',
    keywords: "BPO Solutions, Outsourced Contact Centre, Contact Centre South Africa, BPO Telecoms, Outbound Contact Centre, Mobile CLI, Number Rotation, Call Centre Platform",
  },
  '/landline-deal': {
    title: 'Get a Business Landline on Your Mobile | R49pm | IPT One',
    description: 'Limited Offer: Get a 011, 021 or 087 landline number on your mobile phone. No contracts. Instant setup. Sign up now.',
    keywords: "Landline on Mobile, Business Number Special, Cheap Landline, 087 Number Deal, VoIP Special",
  },
  '/services/number-porting': {
    title: 'Number Porting Services | Keep Your Business Number | IPT One',
    description: 'Port 1–2 business numbers for R200 each or 3+ for R150 each, with monthly R49 or yearly R199 line rental and one shared monthly minute bundle.',
    keywords: "Number Porting, Port Phone Number, GNP, LNP, Keep My Number, Switch Telecoms, Number Migration, Business Number Porting, Porting SA",
  },
  '/services/call-center-solutions': {
    title: 'MobiContact CCaaS & MobileUC | IPT One South Africa',
    description: 'MobiContact CCaaS contact centre seats from R275 per user/month, with inbound and progressive outbound campaigns. Explore MobileUC unified communications.',
    keywords: "MobiContact, CCaaS, Contact Centre South Africa, Call Center Software, Inbound Contact Centre, Outbound Progressive Campaigns, Omnichannel Contact Centre, MobileUC, Unified Communications, Business Cloud Phone System, Web Chat, WhatsApp Contact Centre",
  },
  '/partners': {
    title: 'Telecoms Partner Programs | Reseller, Agent & Wholesale | IPT One',
    description: 'Partner with IPT One to grow revenue. Join our Agent referral program, become a White-Label Reseller, or access Wholesale carrier rates.',
    keywords: "telecoms partner South Africa, affiliate telecoms program, agent program South Africa, reseller telecoms South Africa, wholesale VoIP South Africa, white label telecoms, business partner South Africa, ICT partner South Africa, telecoms affiliate program",
  },
  '/partners/agents': {
    title: 'Telecoms Agent Program | Earn Recurring Commissions | IPT One',
    description: 'Become an IPT One Agent and build passive income. Refer clients for VoIP, Fibre, and Hosting to earn recurring monthly commissions.',
    keywords: "Telecoms Agent, Referral Program, Commission Based, Sales Agent, Partner Program, Affiliate Program, Earn Passive Income",
  },
  '/partners/resellers': {
    title: 'White Label VoIP Reseller Programme in South Africa | IPT One',
    description: 'Launch your own VoIP brand with our turnkey Reseller Program. We provide platform, billing, and support; you own the customer relationship.',
    keywords: "VoIP Reseller, White Label Telecoms, Reseller Business, Telecoms Franchise, Start VoIP Business, White Label Solution, MSP Program",
  },
  '/partners/wholesale': {
    title: 'Wholesale VoIP & Connectivity | Carrier Services SA | IPT One',
    description: 'Carrier-grade wholesale Voice & Data for ISPs. Access premium voice termination, white-label platforms, and bulk data at wholesale rates.',
    keywords: "Wholesale VoIP, Carrier Services, Wholesale Data, Voice Termination, ISP Services, Wholesale Call Minutes, Voice Servers, Telecoms Wholesale",
  },
  '/partners/wholesale/billing-platform': {
    title: 'Wholesale VoIP Billing & Softswitch Platform | IPT One',
    description: 'Advanced VoIP Billing Platform and Softswitch. Real-time rating, multi-tenant management, and automated billing for service providers.',
    keywords: "VoIP Billing, Softswitch, Telecom Billing Software, Wholesale VoIP Platform, VoIP Management, Billing System, PortaOne, Class 5 Switch",
  },
  '/partners/wholesale/voice-rates': {
    title: 'Wholesale VoIP Rates in South Africa | IPT One Telecoms',
    description: 'Maximize margins with competitive Wholesale Voice Rates. Premium CLI routes, high ASR, and volume-based discounts for carriers.',
    keywords: "Wholesale Voice Rates, VoIP Termination, Bulk Voice, CLI Routes, Call Center Rates, Wholesale Call Minutes, ASR, Voice Termination",
  },
  '/partners/wholesale/vodia-multi-tenant': {
    title: 'Vodia Multi-Tenant PBX | Wholesale Cloud Voice Platform | IPT One',
    description: 'Vodia Multi-Tenant PBX for Service Providers. Scalable, cloud-native platform to offer robust hosted PBX services under your brand.',
    keywords: "Vodia Multi-Tenant, Wholesale PBX, Cloud Voice Platform, MSP PBX, Service Provider VoIP, Vodia PBX, White Label Hosted PBX",
  },
  '/partners/wholesale/vitalpbx-multi-tenant': {
    title: 'VitalPBX Multi-Tenant Platform for Carriers | IPT One',
    description: 'VitalPBX Multi-Tenant Carrier Edition. Powerful softswitch with integrated billing and routing for wholesale VoIP providers and carriers.',
    keywords: "VitalPBX Multi-Tenant, Carrier PBX, Wholesale UC, Multi-Tenant Switch, VoIP Carrier, VitalPBX, Sonata Switch, Unified Communications",
  },
  '/partners/wholesale/bicom-multi-tenant': {
    title: 'Bicom PBXware Multi-Tenant | White Label UC Platform | IPT One',
    description: 'Bicom PBXware Multi-Tenant: The industry standard for hosted VoIP. Complete white-label UC solution for Telecoms Service Providers.',
    keywords: "Bicom Multi-Tenant, PBXware, White Label UC, ITSP Platform, Hosted VoIP Platform, Bicom Systems, Softswitch, GloCOM Branding",
  },
  '/pbx-signup-confirmation': {
    title: 'PBX Sign-up Request Received | IPT One',
    description: 'Your IPT One Hosted PBX sign-up request has been received. Our team will review it and contact you shortly.',
    keywords: '',
  },
  '/contact': {
    title: 'Contact IPT One | Sales & Support for Business Telecoms',
    description: 'Contact IPT One for sales support, customer service and technical help on VoIP, hosted PBX, fibre, LTE/5G and business internet solutions across South Africa.',
    keywords: "contact IPT One, telecoms support South Africa, business VoIP sales South Africa, fibre support South Africa, sales inquiry South Africa, VoIP support South Africa, business internet support South Africa, telecoms customer service South Africa",
  },
  '/faq': {
    title: 'Telecoms FAQ | Support for VoIP, Fibre & Hosting | IPT One',
    description: 'IPT One FAQ: Answers to common questions about VoIP quality, Number Porting, Fibre installation, and Web Hosting. Expert advice.',
    keywords: "Telecoms FAQ, VoIP Questions, Internet Help, Hosting Support, Frequently Asked Questions, Knowledge Base, Support Center",
  },
  '/admin': {
    title: 'Admin Dashboard | IPT One',
    description: 'Manage IPT One submissions, email templates, affiliate profiles, commissions and email delivery settings.',
    keywords: 'IPT One admin dashboard, submissions, email templates, affiliate profiles, commissions',
  },
  '/admin/profiles': {
    title: 'Referral Profiles | IPT One Admin',
    description: 'Manage IPT One affiliate profiles, commission rates, passwords and payout details.',
    keywords: 'IPT One admin affiliate profiles',
  },
  '/admin/commissions': {
    title: 'Commissions | IPT One Admin',
    description: 'Record, review and update affiliate commission entries in the IPT One admin portal.',
    keywords: 'IPT One admin commissions',
  },
  '/admin/affiliate-emails': {
    title: 'Affiliate Email Templates | IPT One Admin',
    description: 'Manage reusable affiliate welcome and notification email templates.',
    keywords: 'IPT One affiliate email templates',
  },
  '/admin/order-emails': {
    title: 'Order Email Templates | IPT One Admin',
    description: 'Preview and edit sales and customer emails for IPT One order forms.',
    keywords: 'IPT One order email templates',
  },
  '/admin/website-emails': {
    title: 'Website Email Templates | IPT One Admin',
    description: 'Manage sales and customer email templates for IPT One coverage checks, contact forms, and service enquiries.',
    keywords: 'IPT One website email templates',
  },
  '/admin/submissions': {
    title: 'Form Submissions | IPT One Admin',
    description: 'Review submitted IPT One website enquiries, orders and affiliate sign-ups.',
    keywords: 'IPT One form submissions',
  },
  '/admin/smtp-settings': {
    title: 'SMTP Settings | IPT One Admin',
    description: 'Configure email delivery for IPT One affiliate and order notifications.',
    keywords: 'IPT One SMTP settings',
  },
  '/admin/keyword-explorer': {
    title: 'Keyword Explorer | IPT One Admin',
    description: 'Organise search terms by topic, intent and relevant public destination page.',
    keywords: 'IPT One keyword explorer',
  },
  '/admin/members': {
    title: 'Admin Members | IPT One Admin',
    description: 'Manage administrator access to the IPT One portal.',
    keywords: 'IPT One admin members, administrator access',
  },
  '/admin/customer-applications': {
    title: 'Customer Applications | IPT One Admin',
    description: 'Review private customer service applications and download their encrypted application documents.',
    keywords: 'IPT One customer applications admin',
  },
  '/referral/dashboard': {
    title: 'Affiliate Dashboard Sign In | IPT One Telecoms',
    description: 'Sign in to manage your IPT One affiliate profile, referral links and commission activity.',
    keywords: 'IPT One affiliate dashboard',
  },
  '/sign-in': {
    title: 'Affiliate Portal Sign In | IPT One Telecoms',
    description: 'Sign in to your IPT One affiliate account to manage referrals and commissions.',
    keywords: 'IPT One affiliate sign in',
  },
  '/sign-up': {
    title: 'Join the Affiliate Programme | IPT One Telecoms',
    description: 'Create an IPT One affiliate account to share referral links and track commission activity.',
    keywords: 'IPT One affiliate programme',
  },
  '/forgot-password': {
    title: 'Reset Your Affiliate Password | IPT One Telecoms',
    description: 'Request a password reset for your IPT One affiliate account.',
    keywords: 'IPT One affiliate password reset',
  },
  '/reset-password': {
    title: 'Set a New Affiliate Password | IPT One Telecoms',
    description: 'Choose a new password for your IPT One affiliate account.',
    keywords: 'IPT One affiliate password reset',
  },
  '/privacy-policy': {
    title: 'Privacy Policy | Data Protection & POPIA Compliance | IPT One',
    description: 'Read our Privacy Policy. We are committed to protecting your personal information and ensuring POPIA compliance.',
    keywords: "Privacy Policy, POPIA, Data Protection, Personal Information, Terms of Service, GDPR Compliance, Legal",
  },
  '/terms-and-conditions': {
    title: 'General Terms and Conditions | Service Agreement | IPT One',
    description: 'Review IPT One\'s Terms & Conditions. Understand your rights and obligations regarding the use of our services.',
    keywords: "Terms and Conditions, Service Agreement, Legal Terms, Customer Rights, Telecoms Contract, Acceptable Use Policy, SLA",
  },
  '/support-policy': {
    title: 'Support Policy | Response Times and SLAs | IPT One Telecoms',
    description: 'IPT One’s support policy sets a 24-hour standard response target, may provide 12 hours under an SLA, and keeps third-party provider responses at 24 hours.',
    keywords: 'IPT One support policy, 24-hour telecoms support response, 12-hour SLA response target, third-party provider support time, South Africa business telecoms support',
  },
  '/customer-application': {
    title: 'Secure Customer Application | IPT One Telecoms',
    description: 'Complete your private IPT One service application using your one-time order link and order reference.',
    keywords: '',
  },
  '404': {
    title: '404 - Page Not Found | IPT One Telecoms',
    description: '404 - Page Not Found. Return to IPT One to explore reliable Business VoIP, Hosted PBX & Connectivity solutions.',
    keywords: "404 Error, Page Not Found, Broken Link, IPT One Telecoms, Error Page",
  },
};

export const routeComponents: { [key: string]: React.LazyExoticComponent<React.ComponentType<any>> } = {
  '/': HomePage,
  '/pbx-signup-confirmation': PBXSignupConfirmationPage,
  '/services': ServicesPage,
  '/locations': LocationsPage,
  ...Object.fromEntries(provinceRoutes.map((province) => [province.path, ProvinceLocationsPage])),
  '/connectivity': ConnectivityPage,
  '/coverage-check': CoverageCheckPage,
  '/connectivity/fiber-internet': FiberInternetPage,
  '/connectivity/fiber-internet/home': FTTHPage,
  '/connectivity/fiber-internet/business': FTTBPage,
  '/connectivity/fiber-internet/corporate': CorporateFiberPage,
  '/connectivity/lte-5g': LTE5GPage,
  '/connectivity/tarana-wireless': WirelessConnectivityProductPage,
  '/connectivity/lte-5g/fixed': MTNFixedLTEPage,
  '/connectivity/lte-5g/mobile': MTNMobileLTEPage,
  '/connectivity/data-sim': DataSimPage,
  '/connectivity/data-sim/mtn': MTNDataSimPage,
  '/connectivity/lte-5g/mtn-fixed': MTNFixedLTEPage,
  '/connectivity/lte-5g/mtn-mobile': MTNMobileLTEPage,
  '/connectivity/lte-5g/telkom-data-sim': TelkomDataSimPage,
  '/connectivity/lte-5g/telkom-one': TelkomOnePage,
  '/connectivity/lte-5g/vodacom': VodacomLTEPage,
  '/services/hosted-pbx': HostedPBXPage,
  '/services/sip-trunks': SIPTrunksPage,
  '/services/voip-solutions': VoIPSolutionsPage,
  '/services/landline-numbers': LandlineNumbersPage,
  '/services/landline-numbers/locations': LandlineLocationsPage,
  '/services/mobile-cli': MobileCLIPage,
  '/services/number-rotation': NumberRotationPage,
  '/services/call-center': CallCenterSolutionsPage,
  '/services/call-center/bpo': BpoContactCentresPage,
  '/landline-deal': LandlineLandingPage,
  '/services/number-porting': NumberPortingPage,
  '/partners/wholesale/billing-platform': VoIPBillingPlatformPage,
  '/partners/wholesale/voice-rates': WholesaleVoiceRatesPage,
  '/partners/wholesale/vodia-multi-tenant': VodiaMultiTenantPage,
  '/partners/wholesale/vitalpbx-multi-tenant': VitalPBXMultiTenantPage,
  '/partners/wholesale/bicom-multi-tenant': BicomMultiTenantPage,
  '/services/call-center-solutions': CallCenterPage,
  '/about': AboutPage,
  '/contact': ContactPage,
  '/privacy-policy': PrivacyPolicyPage,
  '/terms-and-conditions': TermsAndConditionsPage,
  '/support-policy': SupportPolicyPage,
  '/services/hosted-pbx/vitalpbx': VitalPBXPage,
  '/services/hosted-pbx/vodia': VodiaPage,
  '/services/hosted-pbx/ucx': UCXPage,
  '/services/hosted-pbx/yeastar': YeastarPBXPage,
  '/services/hosted-pbx/bicom-pbx': BicomPBXPage,
  '/services/hosted-pbx/ipt-hosted-extensions': IPTHostedExtensionsPage,
  '/faq': FAQPage,
  '/partners': PartnersPage,
  '/partners/agents': AgentsPage,
  '/partners/resellers': ResellersPage,
  '/partners/wholesale': WholesalePage,
  '/admin': ReferralAdminDashboardPage,
  '/admin/profiles': ReferralAdminDashboardPage,
  '/admin/commissions': ReferralAdminDashboardPage,
  '/admin/affiliate-emails': ReferralAdminDashboardPage,
  '/admin/order-emails': ReferralAdminDashboardPage,
  '/admin/website-emails': ReferralAdminDashboardPage,
  '/admin/submissions': ReferralAdminDashboardPage,
  '/admin/smtp-settings': ReferralAdminDashboardPage,
  '/admin/keyword-explorer': ReferralAdminDashboardPage,
  '/admin/members': ReferralAdminDashboardPage,
  '/admin/customer-applications': ReferralAdminDashboardPage,
  '/admin/affiliate-dashboard': () => <Navigate to="/admin" replace />,
  '/admin/affiliate-dashboard/profiles': () => <Navigate to="/admin/profiles" replace />,
  '/admin/affiliate-dashboard/commissions': () => <Navigate to="/admin/commissions" replace />,
  '/admin/affiliate-dashboard/affiliate-emails': () => <Navigate to="/admin/affiliate-emails" replace />,
  '/admin/affiliate-dashboard/order-emails': () => <Navigate to="/admin/order-emails" replace />,
  '/admin/affiliate-dashboard/submissions': () => <Navigate to="/admin/submissions" replace />,
  '/admin/affiliate-dashboard/smtp-settings': () => <Navigate to="/admin/smtp-settings" replace />,
  '/referral/dashboard': ReferralDashboardPage,
  '/sign-in': ReferralSignInPage,
  '/sign-up': ReferralSignUpPage,
  '/forgot-password': ReferralForgotPasswordPage,
  '/reset-password': ReferralResetPasswordPage,
  '/customer-application': CustomerApplicationPage,
  '/login': () => <Navigate to="/sign-in" replace />,
  '/register': () => <Navigate to="/sign-up" replace />,
};

const updateSeoTags = (metadata: { title: string; description: string; keywords: string; }, path: string, indexable: boolean) => {
    document.title = metadata.title;
    const origin = 'https://iptone.co.za';
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const fullUrl = origin + normalizedPath;
    const socialImageUrl = 'https://iptone.co.za/ipt-one-og-image.jpg';
    const socialImageAlt = 'IPT One Telecoms - Business VoIP, Hosted PBX and Fibre in South Africa';

    const setAttr = (selector: string, attr: string, value: string) => {
        const element = document.querySelector(selector);
        if (element) {
            element.setAttribute(attr, value);
            return;
        }

        const created = document.createElement('meta');
        if (selector.startsWith('meta[property="')) {
            const prop = selector.match(/meta\[property="([^"]+)"\]/)?.[1];
            if (prop) created.setAttribute('property', prop);
        } else if (selector.startsWith('meta[name="')) {
            const name = selector.match(/meta\[name="([^"]+)"\]/)?.[1];
            if (name) created.setAttribute('name', name);
        }
        created.setAttribute(attr, value);
        document.head.appendChild(created);
    };

    setAttr('meta[name="description"]', 'content', metadata.description);
    setAttr('meta[name="keywords"]', 'content', metadata.keywords);
    setAttr('#canonical-link', 'href', fullUrl);
    setAttr('link[rel="alternate"][hreflang="en-ZA"]', 'href', fullUrl);
    setAttr('link[rel="alternate"][hreflang="x-default"]', 'href', fullUrl);
    setAttr('#og-title', 'content', metadata.title);
    setAttr('#og-description', 'content', metadata.description);
    setAttr('#og-url', 'content', fullUrl);
    setAttr('meta[property="og:image"]', 'content', socialImageUrl);
    setAttr('meta[property="og:image:secure_url"]', 'content', socialImageUrl);
    setAttr('meta[property="og:image:alt"]', 'content', socialImageAlt);
    setAttr('meta[property="og:image:type"]', 'content', 'image/jpeg');
    setAttr('meta[property="og:image:width"]', 'content', '1200');
    setAttr('meta[property="og:image:height"]', 'content', '630');
    setAttr('#twitter-title', 'content', metadata.title);
    setAttr('#twitter-description', 'content', metadata.description);
    setAttr('#twitter-url', 'content', fullUrl);
    setAttr('meta[name="twitter:title"]', 'content', metadata.title);
    setAttr('meta[name="twitter:description"]', 'content', metadata.description);
    setAttr('meta[name="twitter:url"]', 'content', fullUrl);
    setAttr('meta[name="twitter:image"]', 'content', socialImageUrl);
    setAttr('meta[name="twitter:image:alt"]', 'content', socialImageAlt);
    setAttr('meta[property="twitter:image"]', 'content', socialImageUrl);
    setAttr('meta[property="twitter:image:alt"]', 'content', socialImageAlt);
    
    let robotsTag = document.querySelector('meta[name="robots"]');
    if (!robotsTag) {
        robotsTag = document.createElement('meta');
        robotsTag.setAttribute('name', 'robots');
        document.head.appendChild(robotsTag);
    }
    robotsTag.setAttribute('content', indexable ? 'index, follow' : 'noindex, nofollow');
};

const getActivePageMetadata = (path: string) => {
    const defaults = pageMetadata[path] || pageMetadata['/'];
    const metadataScript = document.getElementById('ipt-active-seo-metadata');
    if (!metadataScript?.textContent) return defaults;
    try {
        const activeMetadata = JSON.parse(metadataScript.textContent) as Record<string, { title?: string; description?: string; keywords?: string }>;
        const active = activeMetadata[path];
        return active?.title && active.description
            ? { title: active.title, description: active.description, keywords: active.keywords || '' }
            : defaults;
    } catch {
        return defaults;
    }
};

const SERVICE_AREA_SERVED = [
    { "@type": "Country", "name": "South Africa" },
    { "@type": "City", "name": "Pretoria" },
    { "@type": "City", "name": "Johannesburg" },
    { "@type": "City", "name": "Cape Town" },
    { "@type": "City", "name": "Durban" },
    { "@type": "City", "name": "Gqeberha" },
    { "@type": "City", "name": "East London" },
    { "@type": "City", "name": "George" },
    { "@type": "City", "name": "Bloemfontein" },
    { "@type": "City", "name": "Nelspruit" },
    { "@type": "City", "name": "Polokwane" }
];

const updateStructuredData = (path: string, trail: { name: string; path: string }[]) => {
    const scriptId = 'page-specific-schema';
    document.getElementById(scriptId)?.remove();
    document.querySelectorAll('script[id^="server-page-schema"]').forEach((script) => script.remove());
    
    const metadata = getActivePageMetadata(path);
    if (!metadata) return;

    const origin = 'https://iptone.co.za';
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const fullUrl = origin + normalizedPath;
    const serviceName = metadata.title.split('|')[0].trim();
    const provincePage = provinceRoutes.find((province) => province.path === path);
    const schemas = [];

    if (trail && trail.length > 0) {
        schemas.push({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "@id": `${fullUrl}#breadcrumb`,
            "itemListElement": trail.map((crumb, index) => ({
                "@type": "ListItem",
                "position": index + 1,
                "name": crumb.name,
                "item": origin + crumb.path
            }))
        });
    }

    if (path === '/faq') {
        schemas.push({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": faqData.flatMap(category => 
                category.questions.map(item => ({
                    "@type": "Question",
                    "name": item.q,
                    "acceptedAnswer": {
                        "@type": "Answer",
                        "text": item.a
                    }
                }))
            )
        });
    } else if (path === '/locations' || provincePage) {
        const collection: Record<string, unknown> = {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            "@id": `${fullUrl}#collection`,
            "url": fullUrl,
            "name": metadata.title,
            "description": metadata.description,
            "inLanguage": "en-ZA",
            "about": provincePage
              ? { "@type": "AdministrativeArea", "name": provincePage.name, "containedInPlace": { "@type": "Country", "name": "South Africa" } }
              : { "@type": "Country", "name": "South Africa" },
            "isPartOf": { "@id": "https://iptone.co.za/#website" },
            "publisher": { "@id": "https://iptone.co.za/#organization" },
            ...(provincePage?.cityGuides.length ? { "mainEntity": { "@id": `${fullUrl}#city-guides` } } : {}),
        };
        schemas.push(collection);
        if (provincePage?.cityGuides.length) {
          schemas.push({
            "@context": "https://schema.org",
            "@type": "ItemList",
            "@id": `${fullUrl}#city-guides`,
            "name": `Business landline guides in ${provincePage.name}`,
            "itemListElement": provincePage.cityGuides.map((city, index) => ({
              "@type": "ListItem",
              "position": index + 1,
              "name": `${city.name} (${city.areaCode})`,
              "url": `${origin}${city.path}`,
            })),
          });
        }
    } else if (path.startsWith('/services/') || path.startsWith('/partners/')) {
        schemas.push({
            "@context": "https://schema.org",
            "@type": "Service",
            "@id": `${fullUrl}#service`,
            "name": serviceName,
            "serviceType": serviceName,
            "description": metadata.description,
            "url": fullUrl,
            "provider": {
                "@type": "Organization",
                "@id": "https://iptone.co.za/#organization",
                "name": "IPT One Telecoms",
                "url": "https://iptone.co.za"
            },
            "areaServed": SERVICE_AREA_SERVED,
            "audience": { "@type": "BusinessAudience", "audienceType": "Businesses in South Africa" },
            "availableChannel": {
                "@type": "ServiceChannel",
                "serviceUrl": fullUrl,
                "servicePhone": {
                    "@type": "ContactPoint",
                    "telephone": "+27-12-004-8444",
                    "contactType": "sales"
                }
            },
            "termsOfService": "https://iptone.co.za/terms-and-conditions"
        });
    } else {
        schemas.push({
            "@context": "https://schema.org",
            "@type": "WebPage",
            "@id": `${fullUrl}#webpage`,
            "url": fullUrl,
            "name": metadata.title,
            "description": metadata.description,
            "inLanguage": "en-ZA",
            "isPartOf": { "@id": "https://iptone.co.za/#website" },
            "publisher": { "@id": "https://iptone.co.za/#organization" }
        });
    }

    const serviceFaq = serviceFaqData[path];
    if (serviceFaq) {
        schemas.push({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "@id": `${fullUrl}#faq`,
            "mainEntity": serviceFaq.questions.map(item => ({
                "@type": "Question",
                "name": item.q,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": item.a
                }
            }))
        });
    }
    
    if(schemas.length > 0) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify({
          "@context": "https://schema.org",
          "@graph": schemas
      });
      document.head.appendChild(script);
    }
}

export default function App() {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const currentPath = location.pathname || '/';

  const pathMap = useMemo(() => {
      const map = new Map<string, string>();
      const traverse = (items: NavItem[], basePath = '', baseName = '') => {
          items.forEach(item => {
              map.set(item.path, item.name);
              if (item.subServices) traverse(item.subServices, item.path, item.name);
          });
      };
      traverse(navStructure);
      map.set('/about', 'About');
      map.set('/locations', 'Locations');
      provinceRoutes.forEach((province) => map.set(province.path, province.name));
      map.set('/services/landline-numbers/locations', 'Landline Number Locations');
      map.set('/coverage-check', 'Coverage Check');
      map.set('/contact', 'Contact');
      map.set('/admin', 'Admin Dashboard');
      map.set('/admin/profiles', 'Referral Profiles');
      map.set('/admin/commissions', 'Commissions');
      map.set('/admin/affiliate-emails', 'Affiliate Emails');
      map.set('/admin/order-emails', 'Order Emails');
      map.set('/admin/website-emails', 'Website Emails');
      map.set('/admin/submissions', 'Form Submissions');
      map.set('/admin/smtp-settings', 'SMTP Settings');
      map.set('/admin/members', 'Admin Members');
      map.set('/admin/customer-applications', 'Customer Applications');
      map.set('/privacy-policy', 'Privacy Policy');
      map.set('/terms-and-conditions', 'Terms and Conditions');
      map.set('/faq', 'FAQ');
      return map;
  }, []);

  const generateBreadcrumbTrail = useCallback((path: string) => {
      if (path === '/') return [];
      const homeCrumb = { name: 'Home', path: '/' };
      const trail = [homeCrumb];
      const segments = path.split('/').filter(Boolean);
      let currentPath = '';

      for (const segment of segments) {
          currentPath += `/${segment}`;
          const name = pathMap.get(currentPath);
          if (name) {
              trail.push({ name, path: currentPath });
          }
      }
      return trail;
  }, [pathMap]);

  const navigate = useCallback((path: string) => {
    routerNavigate(path);
    window.scrollTo(0, 0);
  }, [routerNavigate]);

  useEffect(() => {
    const referralParams = new URLSearchParams(location.search);
    const referralCode = referralParams.get('ref')
      || referralParams.get('affiliate_id')
      || referralParams.get('agent_id')
      || referralParams.get('partner_id')
      || referralParams.get('affiliate')
      || referralParams.get('agent')
      || referralParams.get('partner');
    const affiliate = initializeAffiliateTracking(location.search);
    if (referralCode) {
      const sessionKey = `iptone_referral_click_${referralCode.toUpperCase()}`;
      try {
        if (!sessionStorage.getItem(sessionKey)) {
          sessionStorage.setItem(sessionKey, '1');
          void fetch('/api/referrals/track', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code: referralCode,
              eventType: 'click',
              landingPath: location.pathname,
              source: referralParams.get('source') || referralParams.get('utm_source') || 'referral',
              campaign: referralParams.get('campaign') || referralParams.get('utm_campaign') || '',
            }),
          }).catch(() => undefined);
        }
      } catch {
        // Tracking remains optional when browser storage is unavailable.
      }
    }
    if (affiliate) {
      analytics.event({
        action: 'affiliate_visit',
        category: 'Affiliate',
        label: affiliate.source,
      });
      saveAffiliateLead({
        type: 'visit',
        source: affiliate.source,
        ref: affiliate.ref,
        affiliate: affiliate.affiliate,
        agent: affiliate.agent,
        partner: affiliate.partner,
        campaign: affiliate.campaign,
        page: location.pathname,
        timestamp: Date.now(),
      });
    }

    const isAuthRoute = ['/sign-in', '/sign-up', '/forgot-password', '/reset-password'].includes(currentPath);
    const isNotFound = !routeComponents[currentPath] && !isAuthRoute;
    const metadataKey = isNotFound && !isAuthRoute ? '404' : currentPath;
    const metadata = getActivePageMetadata(metadataKey);
    const breadcrumbTrail = generateBreadcrumbTrail(currentPath);
    
    const privatePaths = ['/referral/dashboard', '/sign-in', '/sign-up', '/forgot-password', '/reset-password', '/pbx-signup-confirmation', '/customer-application'];
    const isPrivatePath = privatePaths.includes(currentPath) || currentPath.startsWith('/admin');
    const isIndexable = Boolean(routeComponents[currentPath] && pageMetadata[currentPath] && !isPrivatePath);
    updateSeoTags(metadata, currentPath, isIndexable);
    updateStructuredData(currentPath, breadcrumbTrail);
    analytics.pageview(currentPath);

    return () => {
      document.getElementById('page-specific-schema')?.remove();
    }
  }, [currentPath, generateBreadcrumbTrail, location.search]);

  const isAuthRoute = ['/sign-in', '/sign-up', '/forgot-password', '/reset-password'].includes(currentPath);
  const isAdminRoute = currentPath.startsWith('/admin');
  const isCustomerApplicationRoute = currentPath === '/customer-application';
  const isPortalRoute = isAuthRoute || currentPath === '/referral/dashboard' || isAdminRoute;
  const crawlablePage = useContext(CrawlablePageContext);
  const PageComponent = isAuthRoute
    ? routeComponents[currentPath]
    : crawlablePage || routeComponents[currentPath] || NotFoundPage;
  const breadcrumbTrail = generateBreadcrumbTrail(currentPath);
  const isLandingPage = currentPath === '/landline-deal';
  const relatedServiceLinks: Record<string, { label: string; path: string }[]> = {
    '/': [
      { label: 'Hosted PBX', path: '/services/hosted-pbx' },
      { label: 'Fibre Internet', path: '/connectivity/fiber-internet' },
      { label: 'Tarana Wireless', path: '/connectivity/tarana-wireless' },
      { label: 'Contact IPT One', path: '/contact' },
    ],
    '/services/hosted-pbx': [
      { label: 'SIP Trunks', path: '/services/sip-trunks' },
      { label: 'VoIP Solutions', path: '/services/voip-solutions' },
      { label: 'Fibre Internet', path: '/connectivity/fiber-internet' },
      { label: 'Contact IPT One', path: '/contact' },
    ],
    '/connectivity/fiber-internet': [
      { label: 'Home Fibre', path: '/connectivity/fiber-internet/home' },
      { label: 'Business Fibre', path: '/connectivity/fiber-internet/business' },
      { label: 'Corporate Fibre', path: '/connectivity/fiber-internet/corporate' },
      { label: 'LTE & 5G Internet', path: '/connectivity/lte-5g' },
      { label: 'Contact IPT One', path: '/contact' },
    ],
    '/connectivity/tarana-wireless': [
      { label: 'Fibre Internet', path: '/connectivity/fiber-internet' },
      { label: 'LTE & 5G Internet', path: '/connectivity/lte-5g' },
      { label: 'Contact IPT One', path: '/contact' },
    ],
    '/connectivity/data-sim': [
      { label: 'MTN Data SIM', path: '/connectivity/data-sim/mtn' },
      { label: 'LTE & 5G Internet', path: '/connectivity/lte-5g' },
    ],
    '/connectivity/data-sim/mtn': [
      { label: 'Data SIMs', path: '/connectivity/data-sim' },
      { label: 'LTE & 5G Internet', path: '/connectivity/lte-5g' },
    ],
  };

  return (
    <NavigationProvider value={navigate}>
      <SiteWideDropdownLayer />
      <CustomerApplicationLinkNotice />
      {isCustomerApplicationRoute ? (
        <div className="min-h-screen bg-slate-50">
          <Suspense fallback={<div className="min-h-screen bg-slate-50" role="status" aria-label="Loading private application" />}>
            <PageComponent key={currentPath} />
          </Suspense>
        </div>
      ) : isPortalRoute ? (
        <div className={isAdminRoute ? 'min-h-screen bg-slate-50' : 'min-h-screen bg-slate-50 px-4 py-8'}>
          <PageComponent />
        </div>
      ) : (
      <div className={`bg-gray-50 min-h-screen font-sans text-gray-800 ${isLandingPage ? '' : 'pt-24'}`}>
          {!isLandingPage && <Header currentPath={currentPath} />}
          <main>
              {currentPath !== '/' && !isLandingPage && breadcrumbTrail.length > 0 && (
                <div className="bg-white border-b border-gray-200">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                        <Breadcrumbs trail={breadcrumbTrail} />
                    </div>
                </div>
              )}
              <Suspense fallback={<div className="min-h-[50vh]" role="status" aria-label="Loading page" />}>
                <PageComponent key={currentPath} />
              </Suspense>
              {relatedServiceLinks[currentPath] && (
                <nav aria-label="Related services" className="border-t border-gray-200 bg-white py-10">
                  <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                    <h2 className="mb-4 text-lg font-bold text-gray-900">Explore related services</h2>
                    <ul className="flex flex-wrap gap-x-6 gap-y-3">
                      {relatedServiceLinks[currentPath].map((link) => (
                        <li key={link.path}>
                          <a
                            href={link.path}
                            onClick={(event) => {
                              event.preventDefault();
                              navigate(link.path);
                            }}
                            className="font-medium text-brand-blue underline-offset-4 hover:underline"
                          >
                            {link.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                </nav>
              )}
          </main>
          {!isLandingPage && <Footer />}
          <FloatingWhatsAppButton />
          <FloatingSocialShare />
          <CookieConsentBanner />
      </div>
      )}
    </NavigationProvider>
  );
}
