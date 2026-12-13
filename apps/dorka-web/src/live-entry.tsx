import React from 'react';
import {createRoot} from 'react-dom/client';
import '@mantine/core/styles.css';
import './style.css';
import './fonts.css';
import './ui-font.css';
import './layout.css';
import './agent-rail.css';
import {LiveApp} from './LiveApp';

createRoot(document.getElementById('root')!).render(<React.StrictMode><LiveApp/></React.StrictMode>);
