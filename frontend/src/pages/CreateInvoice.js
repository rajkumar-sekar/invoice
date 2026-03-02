import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Trash2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card } from '@/components/ui/card';
import { toast } from 'sonner';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const CreateInvoice = () => {
  const navigate = useNavigate();
  const { id: invoiceId } = useParams();
  const [companies, setCompanies] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  
  const [formData, setFormData] = useState({
    invoice_number: '',
    invoice_date: new Date().toISOString().split('T')[0],
    due_date: '',
    place_of_supply: '',
    discount_type: 'percentage',
    discount_percent: 0,
    discount_amount: 0,
    payment_status: 'Unpaid',
    notes: '',
    terms_conditions: '',
  });

  const [items, setItems] = useState([
    {
      product_id: '',
      product_name: '',
      description: '',
      custom_label: '',
      hsn_code: '',
      sac_code: '',
      quantity: 1,
      unit: 'PCS',
      rate: 0,
      discount_percent: 0,
      gst_rate: 0,
      amount: 0,
    },
  ]);

  useEffect(() => {
    fetchData();
  }, []);

  // generate number only for new invoices
  useEffect(() => {
    if (!invoiceId) {
      generateInvoiceNumber();
    }
  }, [invoiceId]);

  // once data is loaded and if we are editing, populate form
  const loadInvoice = useCallback(async (id) => {
    try {
      const res = await axios.get(`${API}/invoices/${id}`);
      const inv = res.data.data;
      // populate form fields
      setFormData({
        invoice_number: inv.invoice_number,
        invoice_date: inv.invoice_date,
        due_date: inv.due_date,
        place_of_supply: inv.place_of_supply,
        discount_type: inv.discount_type,
        discount_percent: inv.discount_percent,
        discount_amount: inv.discount_amount,
        payment_status: inv.payment_status,
        notes: inv.notes || '',
        terms_conditions: inv.terms_conditions || '',
      });
      setSelectedCompany(companies.find((c) => c.id === inv.company_id) || null);
      setSelectedCustomer(customers.find((c) => c.id === inv.customer_id) || null);
      setItems(inv.items.map((item) => ({ ...item })));
    } catch (error) {
      toast.error('Failed to load invoice');
    }
  }, [companies, customers]);

  useEffect(() => {
    if (invoiceId && companies.length && customers.length && products.length) {
      loadInvoice(invoiceId);
    }
  }, [invoiceId, companies, customers, products, loadInvoice]);

  const fetchData = async () => {
    try {
      const [companiesRes, customersRes, productsRes] = await Promise.all([
        axios.get(`${API}/companies`),
        axios.get(`${API}/customers`),
        axios.get(`${API}/products`),
      ]);
      setCompanies(companiesRes.data.data);
      setCustomers(customersRes.data.data);
      setProducts(productsRes.data.data);
    } catch (error) {
      toast.error('Failed to fetch data');
    }
  };


  const generateInvoiceNumber = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const seq = Math.floor(Math.random() * 999) + 1;
    setFormData((prev) => ({
      ...prev,
      invoice_number: `INV-${year}${month}-${String(seq).padStart(3, '0')}`,
    }));
  };

  const handleCompanyChange = (companyId) => {
    const company = companies.find((c) => c.id === companyId);
    setSelectedCompany(company);
  };

  const handleCustomerChange = (customerId) => {
    const customer = customers.find((c) => c.id === customerId);
    setSelectedCustomer(customer);
    if (customer) {
      setFormData((prev) => ({
        ...prev,
        place_of_supply: customer.state,
      }));
    }
  };

  const handleProductSelect = (index, productId) => {
    const product = products.find((p) => p.id === productId);
    if (product) {
      const newItems = [...items];
      const discountedRate = product.price * (1 - newItems[index].discount_percent / 100);
      newItems[index] = {
        ...newItems[index],
        product_id: product.id,
        product_name: product.name,
        description: product.description || '',
        hsn_code: product.hsn_code || '',
        sac_code: product.sac_code || '',
        unit: product.unit,
        rate: product.price,
        gst_rate: product.gst_rate,
        amount: newItems[index].quantity * discountedRate,
      };
      setItems(newItems);
    }
  };

  const handleItemChange = (index, field, value) => {
    const newItems = [...items];
    newItems[index][field] = value;
    
    if (field === 'quantity' || field === 'rate' || field === 'discount_percent') {
      const rate = newItems[index].rate;
      const quantity = newItems[index].quantity;
      const discountPercent = newItems[index].discount_percent || 0;
      const discountedRate = rate * (1 - discountPercent / 100);
      newItems[index].amount = quantity * discountedRate;
    }
    
    setItems(newItems);
  };

  const addItem = () => {
    setItems([
      ...items,
      {
        product_id: '',
        product_name: '',
        description: '',
        custom_label: '',
        hsn_code: '',
        sac_code: '',
        quantity: 1,
        unit: 'PCS',
        rate: 0,
        discount_percent: 0,
        gst_rate: 0,
        amount: 0,
      },
    ]);
  };

  const removeItem = (index) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index));
    }
  };

  const calculateTotals = () => {
    const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
    
    let discountAmount = 0;
    if (formData.discount_type === 'percentage') {
      discountAmount = (subtotal * formData.discount_percent) / 100;
    } else {
      discountAmount = parseFloat(formData.discount_amount) || 0;
    }
    
    const taxableAmount = subtotal - discountAmount;
    
    const isIntraState = selectedCompany && selectedCustomer && 
                         selectedCompany.state === selectedCustomer.state;
    
    let cgst = 0, sgst = 0, igst = 0;
    
    if (isIntraState) {
      items.forEach((item) => {
        const itemTaxable = (item.amount / subtotal) * taxableAmount;
        cgst += (itemTaxable * item.gst_rate) / 200;
        sgst += (itemTaxable * item.gst_rate) / 200;
      });
    } else {
      items.forEach((item) => {
        const itemTaxable = (item.amount / subtotal) * taxableAmount;
        igst += (itemTaxable * item.gst_rate) / 100;
      });
    }
    
    const totalTax = cgst + sgst + igst;
    const grandTotal = taxableAmount + totalTax;
    
    return {
      subtotal: subtotal.toFixed(2),
      discountAmount: discountAmount.toFixed(2),
      taxableAmount: taxableAmount.toFixed(2),
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: igst.toFixed(2),
      totalTax: totalTax.toFixed(2),
      grandTotal: grandTotal.toFixed(2),
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!selectedCompany || !selectedCustomer) {
      toast.error('Please select company and customer');
      return;
    }
    
    if (items.length === 0 || items.every((item) => !item.product_id)) {
      toast.error('Please add at least one item');
      return;
    }
    
    const totals = calculateTotals();
    
    const invoiceData = {
      ...formData,
      company_id: selectedCompany.id,
      customer_id: selectedCustomer.id,
      items: items.filter((item) => item.product_id),
      subtotal: parseFloat(totals.subtotal),
      discount_amount: parseFloat(totals.discountAmount),
      taxable_amount: parseFloat(totals.taxableAmount),
      cgst_amount: parseFloat(totals.cgst),
      sgst_amount: parseFloat(totals.sgst),
      igst_amount: parseFloat(totals.igst),
      total_tax: parseFloat(totals.totalTax),
      grand_total: parseFloat(totals.grandTotal),
    };
    
    try {
      let response;
      if (invoiceId) {
        // Update existing invoice
        response = await axios.put(`${API}/invoices/${invoiceId}`, invoiceData);
        toast.success('Invoice updated successfully');
        navigate(`/invoices/${invoiceId}`);
      } else {
        // Create new invoice
        response = await axios.post(`${API}/invoices`, invoiceData);
        toast.success('Invoice created successfully');
        navigate(`/invoices/${response.data.data.id}`);
      }
    } catch (error) {
      const errorMsg = error.response?.data?.detail;
      if (Array.isArray(errorMsg)) {
        toast.error(errorMsg.map(e => e.msg).join(', '));
      } else if (typeof errorMsg === 'string') {
        toast.error(errorMsg);
      } else {
        toast.error('Failed to create invoice. Please check your inputs.');
      }
    }
  };

  const totals = calculateTotals();
  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
    }).format(amount || 0);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6" data-testid="create-invoice-page">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">{invoiceId ? 'Edit Invoice' : 'Create Invoice'}</h2>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate('/invoices')}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} className="btn-hover" data-testid="save-invoice-btn">
            <Save className="h-4 w-4 mr-2" />
            {invoiceId ? 'Update' : 'Save'} Invoice
          </Button>
        </div>
      </div>

      <Card className="p-6">
        <form className="space-y-6">
          {/* Invoice Details */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="invoice_number">Invoice Number *</Label>
              <Input
                id="invoice_number"
                value={formData.invoice_number}
                onChange={(e) => setFormData({ ...formData, invoice_number: e.target.value })}
                className="font-mono"
                required
                data-testid="invoice-number-input"
              />
            </div>
            <div>
              <Label htmlFor="invoice_date">Invoice Date *</Label>
              <Input
                id="invoice_date"
                type="date"
                value={formData.invoice_date}
                onChange={(e) => setFormData({ ...formData, invoice_date: e.target.value })}
                required
                data-testid="invoice-date-input"
              />
            </div>
            <div>
              <Label htmlFor="due_date">Due Date *</Label>
              <Input
                id="due_date"
                type="date"
                value={formData.due_date}
                onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                required
                data-testid="due-date-input"
              />
            </div>
          </div>

          {/* Company and Customer */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="company">Select Company *</Label>
              <Select value={selectedCompany?.id || ''} onValueChange={handleCompanyChange}>
                <SelectTrigger data-testid="company-select">
                  <SelectValue placeholder="Select company" />
                </SelectTrigger>
                <SelectContent>
                  {companies.map((company) => (
                    <SelectItem key={company.id} value={company.id}>
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="customer">Select Customer *</Label>
              <Select value={selectedCustomer?.id || ''} onValueChange={handleCustomerChange}>
                <SelectTrigger data-testid="customer-select">
                  <SelectValue placeholder="Select customer" />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((customer) => (
                    <SelectItem key={customer.id} value={customer.id}>
                      {customer.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Items Table */}
          <div>
            <div className="flex justify-between items-center mb-4">
              <Label>Invoice Items</Label>
              <Button type="button" onClick={addItem} size="sm" data-testid="add-item-btn">
                <Plus className="h-4 w-4 mr-2" />
                Add Item
              </Button>
            </div>
            
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full" data-testid="items-table">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left py-2 px-3 text-xs font-medium">Product</th>
                    <th className="text-left py-2 px-3 text-xs font-medium">HSN/SAC</th>
                    <th className="text-left py-2 px-3 text-xs font-medium">Qty</th>
                    <th className="text-left py-2 px-3 text-xs font-medium">Unit</th>
                    <th className="text-left py-2 px-3 text-xs font-medium">Rate</th>
                    <th className="text-left py-2 px-3 text-xs font-medium">Disc %</th>
                    <th className="text-left py-2 px-3 text-xs font-medium">GST %</th>
                    <th className="text-left py-2 px-3 text-xs font-medium">Amount</th>
                    <th className="text-left py-2 px-3 text-xs font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <React.Fragment key={index}>
                      <tr className="border-b" data-testid="item-row">
                        <td className="py-2 px-3">
                          <Select
                            value={item.product_id}
                            onValueChange={(value) => handleProductSelect(index, value)}
                          >
                            <SelectTrigger className="w-40" data-testid={`product-select-${index}`}>
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              {products.map((product) => (
                                <SelectItem key={product.id} value={product.id}>
                                  {product.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Input
                            type="text"
                            placeholder="Add label/note..."
                            value={item.custom_label || ''}
                            onChange={(e) => handleItemChange(index, 'custom_label', e.target.value)}
                            className="w-40 mt-1 text-xs"
                            data-testid={`custom-label-input-${index}`}
                          />
                        </td>
                      <td className="py-2 px-3">
                        <span className="text-sm font-mono">
                          {item.hsn_code || item.sac_code || '-'}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <Input
                          type="number"
                          step="0.01"
                          value={item.quantity}
                          onChange={(e) => handleItemChange(index, 'quantity', parseFloat(e.target.value))}
                          className="w-20"
                          data-testid={`quantity-input-${index}`}
                        />
                      </td>
                      <td className="py-2 px-3">
                        <span className="text-sm">{item.unit}</span>
                      </td>
                      <td className="py-2 px-3">
                        <Input
                          type="number"
                          step="0.01"
                          value={item.rate}
                          onChange={(e) => handleItemChange(index, 'rate', parseFloat(e.target.value))}
                          className="w-24"
                          data-testid={`rate-input-${index}`}
                        />
                      </td>
                      <td className="py-2 px-3">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={item.discount_percent}
                          onChange={(e) => handleItemChange(index, 'discount_percent', parseFloat(e.target.value) || 0)}
                          className="w-16"
                          data-testid={`item-discount-input-${index}`}
                        />
                      </td>
                      <td className="py-2 px-3">
                        <span className="text-sm">{item.gst_rate}%</span>
                      </td>
                      <td className="py-2 px-3">
                        <span className="text-sm font-medium">{formatCurrency(item.amount)}</span>
                      </td>
                      <td className="py-2 px-3">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeItem(index)}
                          disabled={items.length === 1}
                          data-testid={`remove-item-btn-${index}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </td>
                    </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals */}
          <div className="flex justify-end">
            <div className="w-full md:w-1/2 space-y-3 bg-muted/30 p-6 rounded-lg" data-testid="totals-section">
              <div className="flex justify-between text-sm">
                <span>Subtotal:</span>
                <span className="font-medium">{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="border-t pt-3">
                <div className="flex items-center gap-2 mb-2">
                  <Label className="text-sm">Discount on Sales:</Label>
                  <Select
                    value={formData.discount_type}
                    onValueChange={(value) => setFormData({ ...formData, discount_type: value })}
                  >
                    <SelectTrigger className="w-32 h-8" data-testid="discount-type-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percentage</SelectItem>
                      <SelectItem value="amount">Amount</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span>Discount:</span>
                  <div className="flex items-center gap-2">
                    {formData.discount_type === 'percentage' ? (
                      <>
                        <Input
                          type="number"
                          step="0.01"
                          value={formData.discount_percent}
                          onChange={(e) => setFormData({ ...formData, discount_percent: parseFloat(e.target.value) || 0 })}
                          className="w-20 h-8"
                          data-testid="discount-input"
                        />
                        <span>%</span>
                      </>
                    ) : (
                      <>
                        <span className="text-xs">₹</span>
                        <Input
                          type="number"
                          step="0.01"
                          value={formData.discount_amount}
                          onChange={(e) => setFormData({ ...formData, discount_amount: parseFloat(e.target.value) || 0 })}
                          className="w-24 h-8"
                          data-testid="discount-amount-input"
                        />
                      </>
                    )}
                    <span className="font-medium w-24 text-right">{formatCurrency(totals.discountAmount)}</span>
                  </div>
                </div>
              </div>
              <div className="flex justify-between text-sm">
                <span>Taxable Amount:</span>
                <span className="font-medium">{formatCurrency(totals.taxableAmount)}</span>
              </div>
              {parseFloat(totals.cgst) > 0 && (
                <>
                  <div className="flex justify-between text-sm">
                    <span>CGST:</span>
                    <span className="font-medium">{formatCurrency(totals.cgst)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>SGST:</span>
                    <span className="font-medium">{formatCurrency(totals.sgst)}</span>
                  </div>
                </>
              )}
              {parseFloat(totals.igst) > 0 && (
                <div className="flex justify-between text-sm">
                  <span>IGST:</span>
                  <span className="font-medium">{formatCurrency(totals.igst)}</span>
                </div>
              )}
              <div className="flex justify-between text-lg font-bold pt-3 border-t">
                <span>Grand Total:</span>
                <span data-testid="grand-total">{formatCurrency(totals.grandTotal)}</span>
              </div>
            </div>
          </div>

          {/* Additional Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="payment_status">Payment Status</Label>
              <Select
                value={formData.payment_status}
                onValueChange={(value) => setFormData({ ...formData, payment_status: value })}
              >
                <SelectTrigger data-testid="payment-status-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Paid">Paid</SelectItem>
                  <SelectItem value="Unpaid">Unpaid</SelectItem>
                  <SelectItem value="Partial">Partial</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="place_of_supply">Place of Supply</Label>
              <Input
                id="place_of_supply"
                value={formData.place_of_supply}
                onChange={(e) => setFormData({ ...formData, place_of_supply: e.target.value })}
                data-testid="place-of-supply-input"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="notes">Notes</Label>
            <Input
              id="notes"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Any additional notes..."
              data-testid="notes-input"
            />
          </div>
        </form>
      </Card>
    </div>
  );
};

export default CreateInvoice;
