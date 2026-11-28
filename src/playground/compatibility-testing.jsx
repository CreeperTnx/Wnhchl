import React from 'react';
import ReactDOM from 'react-dom';

import GUI from '../containers/gui.jsx';
import HashParserHOC from '../lib/hash-parser-hoc.jsx';
import AppStateHOC from '../lib/app-state-hoc.jsx';

const WrappedGui = AppStateHOC(HashParserHOC(GUI));
const appTarget = document.createElement('div');
document.body.appendChild(appTarget);

ReactDOM.render(
    <WrappedGui
        isPlayerOnly
        isFullScreen={false}
    />,
    appTarget
);
