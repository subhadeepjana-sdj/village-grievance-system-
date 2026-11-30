import React, { createContext, useState, useEffect, useContext } from 'react';
import api from '../api/client';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem('token') || '');
  const [user, setUser] = useState(() => {
    try {
      const storedToken = localStorage.getItem('token');
      const savedUser = localStorage.getItem('gis_user');
      if (storedToken && savedUser) return JSON.parse(savedUser);
    } catch {
      // ignore invalid stored user
    }
    return null;
  });

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const initAuth = async () => {
      const storedToken = localStorage.getItem('token');
      if (!storedToken) {
        localStorage.removeItem('gis_user');
        setUser(null);
        return;
      }
      try {
        const res = await api.get('/users/me');
        setUser(res.data);
        localStorage.setItem('gis_user', JSON.stringify(res.data));
      } catch {
        // Session expired or invalid — return cleanly to Login Page
        localStorage.removeItem('token');
        localStorage.removeItem('gis_user');
        setToken('');
        setUser(null);
      }
    };

    initAuth();
  }, []);

  const login = async (emailOrPhone, password, remember = true) => {
    const res = await api.post('/auth/login', { email: emailOrPhone, password });
    const { access_token, role, user_id, name, email } = res.data;
    const resolvedEmail = email || emailOrPhone;
    const userData = { id: user_id, email: resolvedEmail, name: name || 'Portal User', role };

    if (remember) {
      localStorage.setItem('token', access_token);
      localStorage.setItem('gis_user', JSON.stringify(userData));
    } else {
      localStorage.setItem('token', access_token);
      localStorage.removeItem('gis_user');
    }

    setToken(access_token);
    setUser(userData);
    return res.data;
  };

  const register = async (userData) => {
    const res = await api.post('/auth/register', userData);
    return res.data;
  };

  const switchRole = async (targetRole) => {
    const isAdmin = targetRole === 'ADMIN';
    const email = isAdmin ? 'admin@village.gov.in' : 'citizen@village.gov.in';

    setLoading(true);
    try {
      const data = await login(email, 'Password123!');
      return data;
    } catch (err) {
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('gis_user');
    setToken('');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, role: user?.role, login, register, switchRole, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
