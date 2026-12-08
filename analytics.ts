export const GA_MEASUREMENT_ID = 'G-V5H8K6E9JZ';

declare global {
  interface Window {
    gtag: (...args: any[]) => void;
    dataLayer: any[];
    umami?: {
      track: (name: string, data?: Record<string, string | number | boolean>) => void;
    };
  }
}

export const trackEvent = (
  name: string,
  data?: Record<string, string | number | boolean>,
): void => {
  if (typeof window === 'undefined') return;

  try {
    window.umami?.track(name, data);
  } catch {
    // Analytics must never break the app.
  }
};

// Log the page view with a specific URL
export const pageview = (url: string) => {
  if (typeof window !== 'undefined' && typeof window.gtag !== 'undefined') {
    const safePath = url.split(/[?#]/, 1)[0] || '/';
    window.gtag('config', GA_MEASUREMENT_ID, {
      page_path: safePath,
      page_location: `${window.location.origin}${safePath}`,
    });
  }
};

// Log specific events happening.
interface EventProps {
  action: string;
  category: string;
  label?: string;
  value?: number;
}

export const event = ({ action, category, label, value }: EventProps) => {
  if (typeof window !== 'undefined' && typeof window.gtag !== 'undefined') {
    window.gtag('event', action, {
      event_category: category,
      event_label: label,
      value: value,
    });
  }
};