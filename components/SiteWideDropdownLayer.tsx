import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface DropdownOption {
  value: string;
  label: string;
  disabled: boolean;
}

interface DropdownMenuState {
  select: HTMLSelectElement;
  options: DropdownOption[];
  activeIndex: number;
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  listboxId: string;
  label: string;
}

const clampActiveIndex = (options: DropdownOption[], preferredIndex: number) => {
  if (!options.length) return 0;
  const startIndex = Math.max(0, Math.min(preferredIndex, options.length - 1));
  if (!options[startIndex].disabled) return startIndex;
  const nextEnabled = options.findIndex((option, index) => index >= startIndex && !option.disabled);
  if (nextEnabled >= 0) return nextEnabled;
  return options.findIndex((option) => !option.disabled);
};

const getSelectOptions = (select: HTMLSelectElement): DropdownOption[] => (
  Array.from(select.options)
    .filter((option) => !option.hidden)
    .map((option) => ({
      value: option.value,
      label: option.label || option.textContent?.trim() || option.value,
      disabled: option.disabled || (option.parentElement instanceof HTMLOptGroupElement && option.parentElement.disabled),
    }))
);

const SiteWideDropdownLayer: React.FC = () => {
  const instanceId = useId().replace(/:/g, '');
  const [menu, setMenu] = useState<DropdownMenuState | null>(null);
  const menuRef = useRef(menu);
  const listboxRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef(0);
  menuRef.current = menu;

  const restoreAriaAttributes = useCallback((select: HTMLSelectElement) => {
    const original = select.dataset.dropdownOriginalAria;
    if (!original) return;
    const attributes = JSON.parse(original) as Record<string, string | null>;
    Object.entries(attributes).forEach(([name, value]) => {
      if (value === null) select.removeAttribute(name);
      else select.setAttribute(name, value);
    });
    delete select.dataset.dropdownOriginalAria;
  }, []);

  const closeMenu = useCallback(() => {
    const current = menuRef.current;
    if (current) restoreAriaAttributes(current.select);
    menuRef.current = null;
    setMenu(null);
  }, [restoreAriaAttributes]);

  const openMenu = useCallback((select: HTMLSelectElement) => {
    if (select.disabled || select.multiple || select.size > 1 || select.getClientRects().length === 0) return;
    const options = getSelectOptions(select);
    if (!options.length) return;
    const rect = select.getBoundingClientRect();
    const desiredHeight = Math.min(280, options.length * 40 + 8);
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openAbove = spaceBelow < desiredHeight && spaceAbove > spaceBelow;
    const availableSpace = openAbove ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(80, Math.min(desiredHeight, availableSpace));
    const listboxId = `${instanceId}-listbox-${++counterRef.current}`;
    const label = select.getAttribute('aria-label')
      || select.labels?.[0]?.textContent?.trim()
      || select.id
      || 'Options';
    const activeIndex = clampActiveIndex(options, select.selectedIndex);
    const previous = select.dataset.dropdownOriginalAria
      ? JSON.parse(select.dataset.dropdownOriginalAria) as Record<string, string | null>
      : {
        'aria-haspopup': select.getAttribute('aria-haspopup'),
        'aria-expanded': select.getAttribute('aria-expanded'),
        'aria-controls': select.getAttribute('aria-controls'),
        'aria-activedescendant': select.getAttribute('aria-activedescendant'),
      };

    select.dataset.dropdownOriginalAria = JSON.stringify(previous);
    select.setAttribute('aria-haspopup', 'listbox');
    select.setAttribute('aria-expanded', 'true');
    select.setAttribute('aria-controls', listboxId);
    select.setAttribute('aria-activedescendant', `${listboxId}-option-${activeIndex}`);
    select.focus({ preventScroll: true });

    const nextMenu = {
      select,
      options,
      activeIndex,
      top: openAbove ? rect.top - maxHeight - 4 : rect.bottom + 4,
      left: Math.max(4, Math.min(rect.left, window.innerWidth - rect.width - 4)),
      width: Math.min(rect.width, window.innerWidth - 8),
      maxHeight,
      listboxId,
      label,
    };
    menuRef.current = nextMenu;
    setMenu(nextMenu);
  }, [instanceId]);

  const setActiveIndex = useCallback((activeIndex: number) => {
    const current = menuRef.current;
    if (!current) return;
    const next = { ...current, activeIndex };
    menuRef.current = next;
    next.select.setAttribute('aria-activedescendant', `${next.listboxId}-option-${activeIndex}`);
    setMenu(next);
  }, []);

  const chooseOption = useCallback((index: number) => {
    const current = menuRef.current;
    const option = current?.options[index];
    if (!current || !option || option.disabled) return;

    const select = current.select;
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    if (valueSetter) valueSetter.call(select, option.value);
    else select.value = option.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    restoreAriaAttributes(select);
    menuRef.current = null;
    setMenu(null);
    select.focus({ preventScroll: true });
  }, [restoreAriaAttributes]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (listboxRef.current?.contains(target)) return;
      if (target instanceof HTMLSelectElement) {
        if (target.disabled || target.multiple || target.size > 1) return;
        event.preventDefault();
        if (menuRef.current?.select === target) closeMenu();
        else {
          closeMenu();
          openMenu(target);
        }
        return;
      }
      closeMenu();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLSelectElement) || target.disabled || target.multiple || target.size > 1) return;
      let current = menuRef.current;
      if (current?.select !== target) {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key) || (event.altKey && event.key === 'ArrowDown')) {
          event.preventDefault();
          openMenu(target);
        }
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        let nextIndex = current.activeIndex;
        for (let step = 0; step < current.options.length; step += 1) {
          nextIndex = (nextIndex + direction + current.options.length) % current.options.length;
          if (!current.options[nextIndex].disabled) break;
        }
        setActiveIndex(nextIndex);
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        let nextIndex = -1;
        if (event.key === 'Home') {
          nextIndex = current.options.findIndex((option) => !option.disabled);
        } else {
          for (let index = current.options.length - 1; index >= 0; index -= 1) {
            if (!current.options[index].disabled) {
              nextIndex = index;
              break;
            }
          }
        }
        if (nextIndex >= 0) setActiveIndex(nextIndex);
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        chooseOption(current.activeIndex);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
      } else if (event.key === 'Tab') {
        closeMenu();
      } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const prefix = event.key.toLowerCase();
        const nextIndex = current.options.findIndex((option) => !option.disabled && option.label.toLowerCase().startsWith(prefix));
        if (nextIndex >= 0) {
          event.preventDefault();
          setActiveIndex(nextIndex);
        }
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [chooseOption, closeMenu, openMenu, setActiveIndex]);

  useEffect(() => {
    if (!menu) return;
    const reposition = () => {
      const rect = menu.select.getBoundingClientRect();
      const desiredHeight = Math.min(280, menu.options.length * 40 + 8);
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      const openAbove = spaceBelow < desiredHeight && spaceAbove > spaceBelow;
      const availableSpace = openAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(80, Math.min(desiredHeight, availableSpace));
      setMenu((current) => current ? {
        ...current,
        top: openAbove ? rect.top - maxHeight - 4 : rect.bottom + 4,
        left: Math.max(4, Math.min(rect.left, window.innerWidth - rect.width - 4)),
        width: Math.min(rect.width, window.innerWidth - 8),
        maxHeight,
      } : current);
    };
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [menu?.select, menu?.options.length]);

  useEffect(() => {
    if (!menu) return;
    listboxRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[menu.activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [menu]);

  useEffect(() => () => {
    if (menuRef.current) restoreAriaAttributes(menuRef.current.select);
  }, [restoreAriaAttributes]);

  if (!menu) return null;

  return createPortal(
    <div
      ref={listboxRef}
      id={menu.listboxId}
      role="listbox"
      aria-label={menu.label}
      className="fixed z-[10000] overflow-y-auto rounded-md border border-gray-200 bg-white py-1 text-left shadow-xl"
      style={{ top: menu.top, left: menu.left, width: menu.width, maxHeight: menu.maxHeight }}
    >
      {menu.options.map((option, index) => (
        <button
          key={`${option.value}-${index}`}
          id={`${menu.listboxId}-option-${index}`}
          type="button"
          role="option"
          aria-selected={menu.select.value === option.value}
          disabled={option.disabled}
          tabIndex={-1}
          onMouseEnter={() => !option.disabled && setActiveIndex(index)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => chooseOption(index)}
          className={`block w-full px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:text-slate-400 ${
            index === menu.activeIndex ? 'bg-blue-50 text-blue-800' : 'text-slate-900 hover:bg-slate-50'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>,
    document.body,
  );
};

export default SiteWideDropdownLayer;
