import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { StandaloneListReportPage } from './components/OpenNotesListPanel';
import './styles.css';

const isStandaloneListView =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('view') === 'list';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isStandaloneListView ? <StandaloneListReportPage /> : <App />}
  </React.StrictMode>
);
