import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { TrendingUp, DollarSign, AlertCircle, FileText } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const Dashboard = () => {
  const [stats, setStats] = useState({
    total_invoices: 0,
    total_revenue: 0,
    total_paid: 0,
    total_outstanding: 0,
    total_gst_collected: 0,
  });
  const [monthlySalesData, setMonthlySalesData] = useState([]);
  const [monthlyStatusData, setMonthlyStatusData] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Date range state
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async (start = startDate, end = endDate, status = paymentStatus) => {
    try {
      setLoading(true);
      const params = {};
      if (start) params.start_date = start;
      if (end) params.end_date = end;
      if (status && status !== 'all') params.payment_status = status;
      
      const [statsRes, invoicesRes] = await Promise.all([
        axios.get(`${API}/invoices/stats/summary`, { params }),
        axios.get(`${API}/invoices`),
      ]);
      setStats(statsRes.data.data);
      
      // Process invoices for monthly charts
      let invoices = invoicesRes.data.data || [];
      if (start || end) {
        invoices = invoices.filter((inv) => {
          const invDate = inv.invoice_date;
          if (start && end) return invDate >= start && invDate <= end;
          if (start) return invDate >= start;
          if (end) return invDate <= end;
          return true;
        });
      }
      if (status && status !== 'all') {
        invoices = invoices.filter((inv) => inv.payment_status === status);
      }
      
      // Group by month for sales chart
      const monthlyMap = {};
      const statusMap = {};
      
      invoices.forEach((inv) => {
        const date = new Date(inv.invoice_date);
        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const monthLabel = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        
        // Monthly sales data
        if (!monthlyMap[monthKey]) {
          monthlyMap[monthKey] = { month: monthLabel, sales: 0, count: 0, sortKey: monthKey };
        }
        monthlyMap[monthKey].sales += inv.grand_total || 0;
        monthlyMap[monthKey].count += 1;
        
        // Monthly status data
        if (!statusMap[monthKey]) {
          statusMap[monthKey] = { month: monthLabel, Paid: 0, Unpaid: 0, Partial: 0, sortKey: monthKey };
        }
        if (inv.payment_status === 'Paid') statusMap[monthKey].Paid += 1;
        else if (inv.payment_status === 'Unpaid') statusMap[monthKey].Unpaid += 1;
        else if (inv.payment_status === 'Partial') statusMap[monthKey].Partial += 1;
      });
      
      // Sort by month and get last 12 months
      const sortedSales = Object.values(monthlyMap)
        .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
        .slice(-12)
        .map(({ sortKey, ...rest }) => rest);
      
      const sortedStatus = Object.values(statusMap)
        .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
        .slice(-12)
        .map(({ sortKey, ...rest }) => rest);
      
      setMonthlySalesData(sortedSales);
      setMonthlyStatusData(sortedStatus);
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleFilter = () => {
    fetchData(startDate, endDate, paymentStatus);
  };

  const handleClearFilter = () => {
    setStartDate('');
    setEndDate('');
    setPaymentStatus('');
    fetchData('', '', '');
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
    }).format(amount || 0);
  };

  const statCards = [
    {
      title: 'Total Revenue',
      value: formatCurrency(stats.total_revenue),
      icon: DollarSign,
      color: 'text-emerald-600',
      bgColor: 'bg-emerald-50',
      testId: 'stat-total-revenue',
    },
    {
      title: 'Total Invoices',
      value: stats.total_invoices,
      icon: FileText,
      color: 'text-blue-600',
      bgColor: 'bg-blue-50',
      testId: 'stat-total-invoices',
    },
    {
      title: 'Outstanding Amount',
      value: formatCurrency(stats.total_outstanding),
      icon: AlertCircle,
      color: 'text-amber-600',
      bgColor: 'bg-amber-50',
      testId: 'stat-outstanding',
    },
    {
      title: 'GST Collected',
      value: formatCurrency(stats.total_gst_collected),
      icon: TrendingUp,
      color: 'text-purple-600',
      bgColor: 'bg-purple-50',
      testId: 'stat-gst-collected',
    },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64" data-testid="dashboard-loading">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8" data-testid="dashboard">
      {/* Date Range Filter */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-4 items-end">
          <div className="flex-1 w-full sm:w-auto">
            <Label htmlFor="start_date">Start Date</Label>
            <Input
              id="start_date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              data-testid="start-date-input"
            />
          </div>
          <div className="flex-1 w-full sm:w-auto">
            <Label htmlFor="end_date">End Date</Label>
            <Input
              id="end_date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              data-testid="end-date-input"
            />
          </div>
          <div className="flex-1 w-full sm:w-auto">
            <Label htmlFor="payment_status">Payment Status</Label>
            <Select value={paymentStatus} onValueChange={setPaymentStatus}>
              <SelectTrigger data-testid="payment-status-filter">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="Paid">Paid</SelectItem>
                <SelectItem value="Unpaid">Unpaid</SelectItem>
                <SelectItem value="Partial">Partial</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2 w-full sm:w-auto">
            <Button onClick={handleFilter} data-testid="filter-btn">
              Apply Filter
            </Button>
            <Button variant="outline" onClick={handleClearFilter} data-testid="clear-filter-btn">
              Clear
            </Button>
          </div>
        </div>
      </Card>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card
              key={stat.title}
              className="card-hover border-border/50 w-full"
              data-testid={stat.testId}
            >
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {stat.title}
                </CardTitle>
                <div className={`p-2 rounded-lg ${stat.bgColor}`}>
                  <Icon className={`h-5 w-5 ${stat.color}`} />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold tracking-tight">{stat.value}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Sales Chart */}
        <Card className="card-hover" data-testid="monthly-sales-card">
          <CardHeader>
            <CardTitle>Monthly Sales & Invoice Count</CardTitle>
          </CardHeader>
          <CardContent>
            {monthlySalesData.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                No data available
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={monthlySalesData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis yAxisId="left" orientation="left" stroke="#10b981" tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                  <YAxis yAxisId="right" orientation="right" stroke="#3b82f6" />
                  <Tooltip
                    formatter={(value, name) => {
                      if (name === 'sales') return [`₹${value.toLocaleString('en-IN')}`, 'Sales'];
                      return [value, 'Invoices'];
                    }}
                  />
                  <Legend />
                  <Bar yAxisId="left" dataKey="sales" fill="#10b981" name="Sales (₹)" radius={[4, 4, 0, 0]} />
                  <Bar yAxisId="right" dataKey="count" fill="#3b82f6" name="Invoice Count" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Payment Status Chart */}
        <Card className="card-hover" data-testid="payment-status-card">
          <CardHeader>
            <CardTitle>Monthly Payment Status</CardTitle>
          </CardHeader>
          <CardContent>
            {monthlyStatusData.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                No data available
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={monthlyStatusData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Paid" stackId="status" fill="#10b981" name="Paid" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Partial" stackId="status" fill="#f59e0b" name="Partial" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Unpaid" stackId="status" fill="#ef4444" name="Unpaid" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Dashboard;