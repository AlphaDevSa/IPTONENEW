import React from 'react';
import { createRoot } from 'react-dom/client';
import UXCSignUpForm from '../UXCSignUpForm';
import VPBXSignUpForm from '../VPBXSignUpForm';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing hosted PBX test root.');

const root = createRoot(rootElement);
const form = new URLSearchParams(window.location.search).get('form');

if (form === 'uxc') {
  root.render(<UXCSignUpForm plan={{ name: 'UXC Enterprise', price: '89' }} />);
} else if (form === 'vpbx') {
  root.render(<VPBXSignUpForm plan={{ name: 'Starter', price: '199' }} />);
} else {
  throw new Error(`Unknown hosted PBX test form: ${form}`);
}
