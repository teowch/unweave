import React from 'react';
import { useNavigate } from 'react-router-dom';
import './NotFound.css';

const NotFound = () => {
    const navigate = useNavigate();

    return (
        <div className="not-found-container">
            <h1>404</h1>
            <p>This link no longer leads to an available page or song.</p>
            <button className="primary-btn" onClick={() => navigate('/library')}>
                Go to Songs
            </button>
        </div>
    );
};

export default NotFound;
