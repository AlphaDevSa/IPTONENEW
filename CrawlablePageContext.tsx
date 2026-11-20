import React, { createContext } from 'react';

const CrawlablePageContext = createContext<React.ComponentType<any> | null>(null);

export default CrawlablePageContext;
