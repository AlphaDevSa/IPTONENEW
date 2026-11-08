import React from 'react';

export const Logo = (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
    <img
        src="/images/ipt-one-logo.webp"
        alt="IPT One Logo"
        width={480}
        height={174}
        loading="eager"
        decoding="async"
        fetchPriority="high"
        onError={(e) => {
            const target = e.currentTarget as HTMLImageElement & { dataset: { fallback?: string } };
            if (!target.dataset.fallback) {
                target.dataset.fallback = '1';
                target.src = '/images/Logo2.png';
                return;
            }
            target.onerror = null;
        }}
        {...props}
    />
);
