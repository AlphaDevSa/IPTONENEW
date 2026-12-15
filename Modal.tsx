import React, { useEffect, useId, useRef } from 'react';
import { X } from './components/icons';

interface ModalProps {
    title: string;
    onClose: () => void;
    children: React.ReactNode;
    maxWidth?: string;
    isOpen?: boolean;
    noScriptAnchorId?: string;
    noScriptPath?: string;
    overlayZIndex?: number;
}

const openModalStack: HTMLDivElement[] = [];

const Modal: React.FC<ModalProps> = ({
    title,
    onClose,
    children,
    maxWidth = 'max-w-2xl',
    isOpen = true,
    noScriptAnchorId,
    noScriptPath,
    overlayZIndex = 60,
}) => {
    const modalRef = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const triggerRef = useRef<HTMLElement | null>(null);
    const wasOpenRef = useRef(false);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const noScriptFormHref = noScriptAnchorId
        ? `${noScriptPath || ''}#${noScriptAnchorId}`
        : undefined;
    
    // Move keyboard focus into the dialog and keep it there while open.
    useEffect(() => {
        if (!isOpen) {
            if (wasOpenRef.current) {
                wasOpenRef.current = false;
                triggerRef.current?.focus();
                triggerRef.current = null;
            }
            return;
        }

        wasOpenRef.current = true;
        const activeDialog = modalRef.current;
        if (activeDialog) openModalStack.push(activeDialog);
        const activeElement = document.activeElement;
        triggerRef.current = activeElement instanceof HTMLElement && !modalRef.current?.contains(activeElement)
            ? activeElement
            : null;

        const getFocusableElements = () => Array.from(
            modalRef.current?.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ) ?? [],
        ).filter((element) => element.getClientRects().length > 0);

        const focusableElements = getFocusableElements();
        (focusableElements[0] ?? modalRef.current)?.focus();

        const handleKeyDown = (e: KeyboardEvent) => {
            if (openModalStack[openModalStack.length - 1] !== activeDialog) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                onCloseRef.current();
                return;
            }

            if (e.key !== 'Tab') return;
            const focusable = getFocusableElements();
            if (focusable.length === 0) {
                e.preventDefault();
                modalRef.current?.focus();
                return;
            }

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const focusIsOutside = !modalRef.current?.contains(document.activeElement);
            if (e.shiftKey && (document.activeElement === first || focusIsOutside)) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (document.activeElement === last || focusIsOutside)) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            const stackIndex = openModalStack.lastIndexOf(activeDialog as HTMLDivElement);
            if (stackIndex >= 0) openModalStack.splice(stackIndex, 1);
        };
    }, [isOpen]);

    // Close modal on backdrop click
    const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
            onClose();
        }
    };

    return (
        <>
        {noScriptAnchorId && (
            <noscript>
                <style>{`#${noScriptAnchorId}:target { display: flex !important; }`}</style>
                <p className="mx-auto my-6 max-w-3xl rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
                    JavaScript is disabled. <a className="font-semibold underline" href={noScriptFormHref}>Open the sign-up form</a>.
                </p>
            </noscript>
        )}
        <div
            id={noScriptAnchorId}
            className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 animate-fade-in"
            onClick={handleBackdropClick}
            aria-hidden={noScriptAnchorId ? undefined : !isOpen}
            style={{ display: isOpen ? undefined : 'none', zIndex: overlayZIndex }}
        >
            <div 
                ref={modalRef}
                className={`bg-white rounded-2xl shadow-2xl w-full ${maxWidth} max-h-[90vh] overflow-y-auto animate-slide-in-up`}
                onClick={e => e.stopPropagation()} // Prevent closing when clicking inside the modal content
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
            >
                <div className="sticky top-0 bg-white border-b border-gray-200 p-6 flex justify-between items-center z-10">
                    <h2 id={titleId} className="text-xl font-bold text-gray-900">{title}</h2>
                    <div className="flex items-center gap-2">
                        {noScriptAnchorId && (
                            <noscript>
                                <a href={noScriptPath || '/'} className="text-sm font-medium text-brand-blue underline">Return to page</a>
                            </noscript>
                        )}
                        <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100 text-gray-500 hover:text-gray-800 transition-colors" aria-label="Close modal">
                            <X className="w-6 h-6" />
                        </button>
                    </div>
                </div>
                <div className="p-6 sm:p-8">
                    {children}
                </div>
            </div>
            <style>{`
                @keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }
                .animate-fade-in { animation: fade-in 0.3s ease-out forwards; }
                
                @keyframes slide-in-up { 
                    from { opacity: 0; transform: translateY(20px); } 
                    to { opacity: 1; transform: translateY(0); } 
                }
                .animate-slide-in-up { animation: slide-in-up 0.4s ease-out forwards; }
            `}</style>
        </div>
        </>
    );
};

export default Modal;