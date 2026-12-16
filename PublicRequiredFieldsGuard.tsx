import { useEffect } from 'react';

const PUBLIC_FORM_SELECTOR = [
  'form[action="/api/order-emails/no-script"]',
  'form[data-require-all-fields]',
].join(', ');

const visibleFormControl = (control: HTMLElement) => {
  if (control.closest('[hidden]')) return false;
  if (control instanceof HTMLInputElement && control.type === 'hidden') return false;
  if (control instanceof HTMLButtonElement) return false;
  if (control instanceof HTMLInputElement && ['button', 'submit', 'reset', 'image'].includes(control.type)) return false;
  if (control instanceof HTMLInputElement && control.disabled) return false;
  if (control instanceof HTMLSelectElement && control.disabled) return false;
  if (control instanceof HTMLTextAreaElement && control.disabled) return false;
  const style = window.getComputedStyle(control);
  return style.display !== 'none' && style.visibility !== 'hidden' && control.getClientRects().length > 0;
};

const markVisibleFieldsRequired = (event: Event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.matches(PUBLIC_FORM_SELECTOR)) return;

  markFormFieldsRequired(form);
};

const markFormFieldsRequired = (form: HTMLFormElement) => {
  const controls = Array.from(form.querySelectorAll<HTMLElement>('input, select, textarea'))
    .filter(visibleFormControl);
  controls.forEach((control) => {
    if ('required' in control) (control as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).required = true;
  });
};

const PublicRequiredFieldsGuard = () => {
  useEffect(() => {
    const markAllPublicForms = () => {
      document.querySelectorAll<HTMLFormElement>(PUBLIC_FORM_SELECTOR).forEach(markFormFieldsRequired);
    };
    markAllPublicForms();

    const observer = new MutationObserver(() => markAllPublicForms());
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'style', 'type'],
    });
    document.addEventListener('submit', markVisibleFieldsRequired, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('submit', markVisibleFieldsRequired, true);
    };
  }, []);

  return null;
};

export default PublicRequiredFieldsGuard;
