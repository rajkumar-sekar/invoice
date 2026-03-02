import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import '@/App.css';
import axios from 'axios';
import { Toaster } from '@/components/ui/sonner';

// Layout
import Layout from './components/Layout';

// Pages
import Dashboard from './pages/Dashboard';
import Companies from './pages/Companies';
import Customers from './pages/Customers';
import Products from './pages/Products';
import Invoices from './pages/Invoices';
import CreateInvoice from './pages/CreateInvoice';
import ViewInvoice from './pages/ViewInvoice';
import Login from './pages/Login';

// ============= AXIOS SETUP (runs synchronously before any component renders) =============
// Set initial token if present
const initialToken = localStorage.getItem('token');
if (initialToken) {
  axios.defaults.headers.common['Authorization'] = `Bearer ${initialToken}`;
}

// Request interceptor: always attach latest token before each request
axios.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: handle 401/session timeout and redirect to login
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    // Check if response exists and status is 401 (Unauthorized) or token expired
    if (error.response && error.response.status === 401) {
      const detail = error.response.data?.detail || '';
      // Only redirect if not already on login page to avoid loop
      if (window.location.pathname !== '/login') {
        console.warn('Session expired or unauthorized - redirecting to login');
        localStorage.removeItem('token');
        delete axios.defaults.headers.common['Authorization'];
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);
// ============= END AXIOS SETUP =============

function App() {

  return (
    <BrowserRouter>
      <Toaster position="top-right" richColors />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="companies" element={<Companies />} />
          <Route path="customers" element={<Customers />} />
          <Route path="products" element={<Products />} />
          <Route path="invoices" element={<Invoices />} />
          <Route path="invoices/create" element={<CreateInvoice />} />
          <Route path="invoices/:id" element={<ViewInvoice />} />
          <Route path="invoices/:id/edit" element={<CreateInvoice />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;