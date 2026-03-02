import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Plus, Eye, Download, Trash2, Search, Edit } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const Invoices = () => {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [sortBy, setSortBy] = useState('invoice_date');
  const [sortDir, setSortDir] = useState('desc');
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    fetchInvoices();
  }, []);

  const fetchInvoices = async () => {
    try {
      const [invoicesRes, customersRes, companiesRes] = await Promise.all([
        axios.get(`${API}/invoices`),
        axios.get(`${API}/customers`),
        axios.get(`${API}/companies`),
      ]);

      const invs = invoicesRes.data.data || [];
      setInvoices(invs);
      setCustomers(customersRes.data.data || []);
      setCompanies(companiesRes.data.data || []);
    } catch (error) {
      if (error?.response?.status === 401) {
        localStorage.removeItem('token');
        delete axios.defaults.headers.common['Authorization'];
        navigate('/login');
        return;
      }
      toast.error('Failed to fetch invoices');
    } finally {
      setLoading(false);
    }
  };

  const getCustomerName = (invoice) => {
    const c = customers.find((x) => x.id === invoice.customer_id);
    return c ? c.name : invoice.customer_id || '—';
  };

  const getCompanyName = (invoice) => {
    const c = companies.find((x) => x.id === invoice.company_id);
    return c ? c.name : invoice.company_id || '—';
  };

  const invoiceMatches = (invoice, term) => {
    if (!term) return true;
    const t = term.toLowerCase();
    const fields = [];
    fields.push(invoice.invoice_number || '');
    fields.push(invoice.invoice_date || '');
    fields.push(invoice.due_date || '');
    fields.push(String(invoice.grand_total || ''));
    fields.push(invoice.payment_status || '');
    fields.push(getCustomerName(invoice));
    fields.push(getCompanyName(invoice));
    if (Array.isArray(invoice.items)) {
      invoice.items.forEach((it) => {
        fields.push(it.product_name || '');
        fields.push(it.description || '');
      });
    }
    return fields.join(' ').toLowerCase().includes(t);
  };

  const invoiceMatchesFilters = (invoice) => {
    const statusOk = statusFilter === 'all' || invoice.payment_status === statusFilter;
    const dateOk =
      (!fromDate || invoice.invoice_date >= fromDate) &&
      (!toDate || invoice.invoice_date <= toDate);
    return statusOk && dateOk;
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this invoice?')) return;
    try {
      await axios.delete(`${API}/invoices/${id}`);
      toast.success('Invoice deleted successfully');
      fetchInvoices();
    } catch (error) {
      if (error?.response?.status === 401) {
        localStorage.removeItem('token');
        delete axios.defaults.headers.common['Authorization'];
        navigate('/login');
        return;
      }
      toast.error('Failed to delete invoice');
    }
  };

  const handleDownload = async (invoiceId, invoiceNumber) => {
    try {
      const response = await axios.get(`${API}/invoices/${invoiceId}/generate-pdf`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `invoice_${invoiceNumber}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success('Invoice downloaded successfully');
    } catch (error) {
      if (error?.response?.status === 401) {
        localStorage.removeItem('token');
        delete axios.defaults.headers.common['Authorization'];
        navigate('/login');
        return;
      }
      toast.error('Failed to download invoice');
    }
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
    }).format(amount || 0);
  };

  const filteredInvoices = invoices.filter(
    (invoice) => invoiceMatches(invoice, searchTerm) && invoiceMatchesFilters(invoice)
  );

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(column);
      setSortDir('asc');
    }
  };

  const getSortValue = (invoice, column) => {
    switch (column) {
      case 'invoice_number':
        return invoice.invoice_number || '';
      case 'invoice_date':
        return invoice.invoice_date ? Date.parse(invoice.invoice_date) || 0 : 0;
      case 'due_date':
        return invoice.due_date ? Date.parse(invoice.due_date) || 0 : 0;
      case 'grand_total':
        return Number(invoice.grand_total || 0);
      case 'payment_status':
        return invoice.payment_status || '';
      case 'customer':
        return getCustomerName(invoice) || '';
      case 'company':
        return getCompanyName(invoice) || '';
      default:
        return '';
    }
  };

  const sortedInvoices = filteredInvoices.slice().sort((a, b) => {
    const va = getSortValue(a, sortBy);
    const vb = getSortValue(b, sortBy);
    if (typeof va === 'number' && typeof vb === 'number') {
      return sortDir === 'asc' ? va - vb : vb - va;
    }
    return sortDir === 'asc'
      ? String(va).localeCompare(String(vb))
      : String(vb).localeCompare(String(va));
  });

  const totalPages = Math.max(1, Math.ceil(sortedInvoices.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedInvoices = sortedInvoices.slice(startIndex, startIndex + pageSize);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, fromDate, toDate, sortBy, sortDir]);

  const clearFilters = () => {
    setStatusFilter('all');
    setFromDate('');
    setToDate('');
    setSearchTerm('');
    setCurrentPage(1);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64" data-testid="invoices-loading">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="invoices-page">
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
        <div className="flex-1 w-full md:max-w-md min-w-[20rem]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search invoices..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
              data-testid="invoice-search-input"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <Button
            onClick={() => navigate('/invoices/create')}
            className="btn-hover"
            data-testid="create-invoice-btn"
          >
            <Plus className="h-4 w-4 mr-2" />
            Create Invoice
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger data-testid="invoice-status-filter">
              <SelectValue placeholder="Payment Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="Paid">Paid</SelectItem>
              <SelectItem value="Unpaid">Unpaid</SelectItem>
              <SelectItem value="Partial">Partial</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            data-testid="invoice-from-date-filter"
          />
        </div>
        <div>
          <Input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            data-testid="invoice-to-date-filter"
          />
        </div>
        <div className="flex">
          <Button variant="outline" className="w-full" onClick={clearFilters} data-testid="clear-invoice-filters-btn">
            Clear Filters
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        {/* mobile stacked cards */}
        <div className="sm:hidden">
          {paginatedInvoices.map((invoice) => (
            <div
              key={invoice.id}
              className="border-b last:border-b-0 p-4 space-y-1"
            >
              <div>
                <strong>Invoice #:</strong> {invoice.invoice_number}
              </div>
              <div>
                <strong>Date:</strong> {invoice.invoice_date}
              </div>
              <div>
                <strong>Customer:</strong> {getCustomerName(invoice)}
              </div>
              <div>
                <strong>Due:</strong> {invoice.due_date}
              </div>
              <div>
                <strong>Amount:</strong> {formatCurrency(invoice.grand_total)}
              </div>
              <div>
                <strong>Status:</strong>{' '}
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wide ${
                    invoice.payment_status === 'Paid'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : invoice.payment_status === 'Unpaid'
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {invoice.payment_status}
                </span>
              </div>
              <div className="flex justify-end gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => navigate(`/invoices/${invoice.id}`)}
                  data-testid="invoice-view-btn"
                >
                  <Eye className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => navigate(`/invoices/${invoice.id}/edit`)}
                  data-testid="invoice-edit-btn"
                >
                  <Edit className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDownload(invoice.id, invoice.invoice_number)}
                  data-testid="invoice-download-btn"
                >
                  <Download className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDelete(invoice.id)}
                  data-testid="invoice-delete-btn"
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
        </div>
        {/* table for larger screens */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full min-w-[600px]" data-testid="invoices-table">
            <thead className="bg-muted/50">
              <tr>
                <th
                  onClick={() => handleSort('invoice_number')}
                  className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer select-none"
                >
                  Invoice No. {sortBy === 'invoice_number' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th
                  onClick={() => handleSort('invoice_date')}
                  className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer select-none"
                >
                  Date {sortBy === 'invoice_date' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th
                  onClick={() => handleSort('customer')}
                  className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer select-none"
                >
                  Customer {sortBy === 'customer' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th
                  onClick={() => handleSort('due_date')}
                  className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer select-none"
                >
                  Due Date {sortBy === 'due_date' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th
                  onClick={() => handleSort('grand_total')}
                  className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer select-none"
                >
                  Amount {sortBy === 'grand_total' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th
                  onClick={() => handleSort('payment_status')}
                  className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer select-none"
                >
                  Status {sortBy === 'payment_status' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th className="text-right py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedInvoices.map((invoice) => (
                <tr
                  key={invoice.id}
                  className="border-b hover:bg-muted/50 transition-colors"
                  data-testid="invoice-row"
                >
                  <td className="py-3 px-4 font-mono text-sm">{invoice.invoice_number}</td>
                  <td className="py-3 px-4 text-sm">{invoice.invoice_date}</td>
                  <td className="py-3 px-4 text-sm">{getCustomerName(invoice)}</td>
                  <td className="py-3 px-4 text-sm">{invoice.due_date}</td>
                  <td className="py-3 px-4 text-sm font-medium">
                    {formatCurrency(invoice.grand_total)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wide ${
                        invoice.payment_status === 'Paid'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : invoice.payment_status === 'Unpaid'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                      data-testid="invoice-status-badge"
                    >
                      {invoice.payment_status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => navigate(`/invoices/${invoice.id}`)}
                        data-testid="invoice-view-btn"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => navigate(`/invoices/${invoice.id}/edit`)}
                        data-testid="invoice-edit-btn"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDownload(invoice.id, invoice.invoice_number)}
                        data-testid="invoice-download-btn"
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(invoice.id)}
                        data-testid="invoice-delete-btn"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {sortedInvoices.length > 0 && (
        <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground" data-testid="invoice-pagination-summary">
            Showing {startIndex + 1}-{Math.min(startIndex + pageSize, sortedInvoices.length)} of {sortedInvoices.length}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
              disabled={safePage === 1}
              data-testid="invoice-prev-page-btn"
            >
              Previous
            </Button>
            <span className="text-sm" data-testid="invoice-page-indicator">
              Page {safePage} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage(Math.min(totalPages, safePage + 1))}
              disabled={safePage === totalPages}
              data-testid="invoice-next-page-btn"
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {sortedInvoices.length === 0 && (
        <div className="text-center py-12" data-testid="no-invoices-message">
          <p className="text-muted-foreground">
            {searchTerm || statusFilter !== 'all' || fromDate || toDate
              ? 'No invoices found matching your search.'
              : 'No invoices created yet. Click "Create Invoice" to get started.'}
          </p>
        </div>
      )}
    </div>
  );
};

export default Invoices;
